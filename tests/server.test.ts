import { test } from "node:test";
import assert from "node:assert/strict";
import { settings, oidcSettings, PROJECT } from "../lib/server/config";
import { seal, unseal, sameOrigin, boundedJson } from "../lib/server/security";
import { optionalUpmoClient, upmoClaims } from "../integrations/kagimo/client";
function env() {
  process.env.UPMO_APP_ORIGIN = "http://127.0.0.1:3210";
  process.env.UPMO_SUPABASE_URL = `https://${PROJECT}.supabase.co`;
  process.env.UPMO_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_only";
  process.env.UPMO_SESSION_KEY = "ab".repeat(32);
}
test("only the upmo database is accepted; provider is disabled unless explicitly enabled", () => {
  env();
  assert.equal(settings().secure, false);
  process.env.UPMO_SUPABASE_URL = "https://tiyjymnyopdpojyrzyly.supabase.co";
  assert.throws(() => settings(), /upmo専用/);
  env();
  assert.throws(() => oidcSettings(), /専用クライアント/);
  process.env.UPMO_KAGIMO_ENABLED = "1";
  process.env.UPMO_KAGIMO_CLIENT_ID = "signal";
  assert.throws(() => oidcSettings(), /専用/);
  delete process.env.UPMO_KAGIMO_ENABLED;
  delete process.env.UPMO_KAGIMO_CLIENT_ID;
});
test("tokens are encrypted with integrity protection", () => {
  env();
  const value = seal("private-access-token");
  assert.ok(!value.includes("private-access-token"));
  assert.equal(unseal(value), "private-access-token");
  const data = Buffer.from(value, "base64url");
  data[data.length - 1] ^= 1;
  assert.throws(() => unseal(data.toString("base64url")));
});
test("mutations require the exact configured origin and a bounded JSON body", async () => {
  env();
  assert.throws(
    () =>
      sameOrigin(
        new Request("http://127.0.0.1:3210/api/actions", {
          headers: { origin: "https://evil.invalid" },
        }),
      ),
    /画面/,
  );
  sameOrigin(
    new Request("http://127.0.0.1:3210/api/actions", {
      headers: { origin: "http://127.0.0.1:3210" },
    }),
  );
  await assert.rejects(
    boundedJson(
      new Request("http://example.invalid", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "x".repeat(256001) }),
      }),
    ),
    /256KB/,
  );
});
test("provider-side addition is disabled by default and uses an independent client", () => {
  assert.equal(optionalUpmoClient({}), null);
  const c = optionalUpmoClient({
    UPMO_OIDC_ENABLED: "1",
    UPMO_REDIRECT_URI: "https://tool.example.invalid/api/auth/callback",
  });
  assert.equal(c?.client_id, "upmo");
  assert.deepEqual(c?.grant_types, ["authorization_code"]);
  assert.throws(() =>
    optionalUpmoClient({
      UPMO_OIDC_ENABLED: "1",
      UPMO_REDIRECT_URI:
        "https://tool.example.invalid/api/auth/callback?other=1",
    }),
  );
  assert.throws(() =>
    upmoClaims({
      subject: "x",
      email: "a@example.invalid",
      emailVerified: true,
      enabled: false,
    }),
  );
  assert.ok(
    !(
      "platform_role" in
      upmoClaims({
        subject: "x",
        email: "a@example.invalid",
        emailVerified: true,
        enabled: true,
      })
    ),
  );
});

test("API endpoint cannot use HTTP or alter the project endpoint", () => {
  env();
  process.env.UPMO_SUPABASE_URL = "http://" + PROJECT + ".supabase.co";
  assert.throws(() => settings(), /upmo専用/);
});

test("production defaults to the confirmed upmo URL while kagimo login remains gated", () => {
  env();
  const previousNodeEnv = process.env.NODE_ENV;
  const previousOrigin = process.env.UPMO_APP_ORIGIN;
  try {
    Object.assign(process.env, {
      NODE_ENV: "production",
      UPMO_KAGIMO_ENABLED: "0",
      UPMO_KAGIMO_CLIENT_ID: "upmo",
    });
    delete process.env.UPMO_APP_ORIGIN;
    assert.equal(settings().origin, "https://www.upmotool.me");
    assert.equal(settings().secure, true);
    assert.throws(() => oidcSettings(), /専用クライアント/);
    process.env.UPMO_KAGIMO_ENABLED = "1";
    assert.equal(
      oidcSettings().callback,
      "https://www.upmotool.me/api/auth/callback",
    );
  } finally {
    if (previousNodeEnv === undefined)
      Reflect.deleteProperty(process.env, "NODE_ENV");
    else Object.assign(process.env, { NODE_ENV: previousNodeEnv });
    if (previousOrigin === undefined) delete process.env.UPMO_APP_ORIGIN;
    else process.env.UPMO_APP_ORIGIN = previousOrigin;
    delete process.env.UPMO_KAGIMO_ENABLED;
    delete process.env.UPMO_KAGIMO_CLIENT_ID;
  }
});
