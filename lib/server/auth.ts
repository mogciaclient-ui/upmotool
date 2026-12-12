import "server-only";
import { personalVisibilityCall } from "./visibility";
import * as oidc from "openid-client";
import { cookies } from "next/headers";
import { exchangeIdentity } from "./oidc-exchange";
import { AppError, oidcSettings, settings } from "./config";
import { rpc } from "./db";
import { hash, random, seal, unseal } from "./security";
const SESSION = "upmo-session",
  FLOW = "upmo-login-flow";
export type Actor = {
  id: string;
  company_id: string;
  name: string;
  email: string;
  role: "owner" | "member";
};
export type ActorContext = {
  actor: Actor;
  call: <T = Record<string, unknown>>(
    operation: string,
    payload?: Record<string, unknown>,
  ) => Promise<T>;
};
let configuration: Promise<oidc.Configuration> | undefined;
export async function provider() {
  const s = oidcSettings();
  configuration ??= oidc
    .discovery(
      new URL(s.issuer),
      s.clientId,
      { token_endpoint_auth_method: "none" },
      oidc.None(),
      { execute: [oidc.enableNonRepudiationChecks], timeout: 10 },
    )
    .catch((e) => {
      configuration = undefined;
      throw e;
    });
  return configuration;
}
function cookieOptions() {
  return {
    httpOnly: true,
    secure: settings().secure,
    sameSite: "lax" as const,
    path: "/",
  };
}
export async function startLogin() {
  const config = await provider();
  const s = oidcSettings();
  const jar = await cookies();
  const browser = random(),
    state = oidc.randomState(),
    nonce = oidc.randomNonce(),
    verifier = oidc.randomPKCECodeVerifier();
  await rpc("flow.create", {
    previousBrowserHash: jar.get(FLOW)?.value
      ? hash(jar.get(FLOW)!.value)
      : null,
    browserHash: hash(browser),
    stateHash: hash(state),
    verifier: seal(verifier),
    nonce,
  });
  jar.set(FLOW, browser, { ...cookieOptions(), maxAge: 600 });
  return oidc.buildAuthorizationUrl(config, {
    redirect_uri: s.callback,
    scope: "openid profile email",
    state,
    nonce,
    max_age: "600",
    prompt: "consent",
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: "S256",
  }).href;
}
export async function finishLogin(request: Request) {
  const jar = await cookies();
  const browser = jar.get(FLOW)?.value;
  jar.delete(FLOW);
  try {
    const s = oidcSettings();
    const callback = new URL(s.callback);
    callback.search = new URL(request.url).search;
    const state = callback.searchParams.get("state");
    if (!browser || !state)
      throw new AppError(400, "invalid_flow", "ログイン要求が見つかりません");
    const flow = await rpc<{ verifier: string; nonce: string }>(
      "flow.consume",
      { browserHash: hash(browser), stateHash: hash(state) },
    );
    const { tokens, claims, info } = await exchangeIdentity(
      await provider(),
      callback,
      { verifier: unseal(flow.verifier), state, nonce: flow.nonce },
    );
    const session = random();
    const expires = Math.min((tokens.expires_in ?? 600) * 1000, 600000);
    await rpc("session.create", {
      issuer: s.issuer,
      subject: claims.sub,
      email: info.email,
      tokenHash: hash(session),
      previousHash: jar.get(SESSION)?.value
        ? hash(jar.get(SESSION)!.value)
        : null,
      accessToken: seal(tokens.access_token!),
      expiresMs: expires,
    });
    jar.set(SESSION, session, {
      ...cookieOptions(),
      maxAge: Math.floor(expires / 1000),
    });
    return s.origin;
  } catch (e) {
    await rpc("auth.failure", {
      code: e instanceof AppError ? e.code : "oidc_verification_failed",
    }).catch(() => {});
    throw e;
  }
}
export async function withActor<T>(
  work: (context: ActorContext) => Promise<T>,
) {
  const token = (await cookies()).get(SESSION)?.value;
  if (!token)
    throw new AppError(401, "login_required", "kagimo.でログインしてください");
  const tokenHash = hash(token);
  const session = await rpc<{
    actor: Actor;
    subject: string;
    email: string;
    accessToken: string;
  }>("session.inspect", { tokenHash });
  // Provider revocation is checked before every request. No user data reaches the browser first.
  const info = await oidc.fetchUserInfo(
    await provider(),
    unseal(session.accessToken),
    session.subject,
  );
  if (
    info.email_verified !== true ||
    typeof info.email !== "string" ||
    info.email.toLowerCase() !== session.email.toLowerCase()
  )
    throw new AppError(
      401,
      "identity_changed",
      "本人情報が変更されました。再ログインしてください",
    );
  return work({
    actor: session.actor,
    call: personalVisibilityCall(
      session.actor,
      <R = Record<string, unknown>>(
        operation: string,
        payload: Record<string, unknown> = {},
      ) => rpc<R>(operation, { ...payload, tokenHash }),
    ),
  });
}
export async function logout() {
  const jar = await cookies();
  const token = jar.get(SESSION)?.value;
  if (token) await rpc("session.logout", { tokenHash: hash(token) });
  jar.delete(SESSION);
  jar.delete(FLOW);
}
