import "server-only";
import * as oidc from "openid-client";
import { AppError } from "./config";
export async function exchangeIdentity(
  config: oidc.Configuration,
  callback: URL,
  expected: { verifier: string; state: string; nonce: string },
) {
  const tokens = await oidc.authorizationCodeGrant(config, callback, {
    pkceCodeVerifier: expected.verifier,
    expectedState: expected.state,
    expectedNonce: expected.nonce,
    maxAge: 600,
    idTokenExpected: true,
  });
  const claims = tokens.claims();
  if (
    !claims ||
    !tokens.access_token ||
    typeof claims.auth_time !== "number" ||
    !Number.isFinite(claims.auth_time) ||
    claims.auth_time > Date.now() / 1000 + 5
  )
    throw new AppError(403, "invalid_identity", "本人確認結果を検証できません");
  const info = await oidc.fetchUserInfo(
    config,
    tokens.access_token,
    claims.sub,
  );
  if (info.email_verified !== true || typeof info.email !== "string")
    throw new AppError(
      403,
      "unverified_email",
      "確認済みメールアドレスが必要です",
    );
  if (
    tokens.expires_in !== undefined &&
    (!Number.isFinite(tokens.expires_in) || tokens.expires_in <= 0)
  )
    throw new AppError(403, "invalid_expiry", "認証結果の期限を確認できません");
  return { tokens, claims, info };
}
