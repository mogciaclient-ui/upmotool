import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import * as oidc from "openid-client";
import { exchangeIdentity } from "../lib/server/oidc-exchange";
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const issuer = "https://www.kagimo.app";
async function attempt(
  change: Record<string, unknown> = {},
  invalidSignature = false,
  verified = true,
  state = "state",
) {
  const config = new oidc.Configuration(
    {
      issuer,
      authorization_endpoint: issuer + "/oidc/auth",
      token_endpoint: issuer + "/oidc/token",
      userinfo_endpoint: issuer + "/oidc/me",
      jwks_uri: issuer + "/oidc/jwks",
      id_token_signing_alg_values_supported: ["RS256"],
    },
    "upmo",
    { token_endpoint_auth_method: "none" },
    oidc.None(),
  );
  oidc.enableNonRepudiationChecks(config);
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: issuer,
    sub: "subject",
    aud: "upmo",
    iat: now,
    exp: now + 600,
    auth_time: now,
    nonce: "nonce",
    ...change,
  };
  const encode = (v: unknown) =>
    Buffer.from(JSON.stringify(v)).toString("base64url");
  const payload = encode({ alg: "RS256", kid: "test" }) + "." + encode(claims);
  const signature = sign("RSA-SHA256", Buffer.from(payload), privateKey);
  if (invalidSignature) signature[0] ^= 1;
  let pkce = false;
  config[oidc.customFetch] = async (url, options) => {
    const path = new URL(String(url)).pathname;
    if (path === "/oidc/token") {
      const form = new URLSearchParams(String(options?.body));
      pkce = form.get("code_verifier") === "verifier";
      return Response.json({
        token_type: "Bearer",
        access_token: "test-access-token",
        expires_in: 600,
        id_token: payload + "." + signature.toString("base64url"),
      });
    }
    if (path === "/oidc/jwks")
      return Response.json({
        keys: [
          {
            ...publicKey.export({ format: "jwk" }),
            kid: "test",
            alg: "RS256",
            use: "sig",
          },
        ],
      });
    if (path === "/oidc/me")
      return Response.json({
        sub: "subject",
        email: "user@example.invalid",
        email_verified: verified,
      });
    throw new Error("Unexpected OIDC request");
  };
  const result = await exchangeIdentity(
    config,
    new URL(
      "https://upmo.example.invalid/api/auth/callback?code=test&state=" + state,
    ),
    { verifier: "verifier", state: "state", nonce: "nonce" },
  );
  assert.ok(pkce);
  return result;
}
test("OIDC validates signature, audience, issuer, state, nonce, freshness and verified email", async () => {
  const result = await attempt();
  assert.equal(result.claims.sub, "subject");
  assert.equal(result.info.email_verified, true);
  await assert.rejects(attempt({}, false, true, "wrong-state"));
  await assert.rejects(attempt({ nonce: "wrong-nonce" }));
  await assert.rejects(attempt({ aud: "signal" }));
  await assert.rejects(attempt({ iss: "https://evil.invalid" }));
  await assert.rejects(attempt({}, true));
  await assert.rejects(attempt({ exp: Math.floor(Date.now() / 1000) - 1000 }));
  await assert.rejects(
    attempt({ auth_time: Math.floor(Date.now() / 1000) - 2000 }),
  );
  await assert.rejects(attempt({}, false, false), /確認済み/);
});
