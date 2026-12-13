import { test } from "node:test";
import assert from "node:assert/strict";
import { rpc, rpcRequest } from "../lib/server/db";
import { PROJECT } from "../lib/server/config";
function configure() {
  process.env.UPMO_APP_ORIGIN = "http://127.0.0.1:3210";
  process.env.UPMO_SUPABASE_URL = `https://${PROJECT}.supabase.co`;
  process.env.UPMO_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  process.env.UPMO_SESSION_KEY = "ab".repeat(32);
  process.env.UPMO_DATABASE_URL = "INVALID_OLD_PASSWORD_URL_MUST_NOT_BE_USED";
}
test("RPC uses HTTPS and public API key, never the old DB password", async () => {
  configure();
  const original = globalThis.fetch;
  let captured = "";
  globalThis.fetch = async (url, options) => {
    assert.equal(
      String(url),
      `https://${PROJECT}.supabase.co/rest/v1/rpc/upmo_rpc`,
    );
    const headers = new Headers(options?.headers);
    assert.equal(headers.get("apikey"), "sb_publishable_test");
    assert.equal(headers.get("Authorization"), null);
    captured = String(options?.body);
    return Response.json({ status: "connected" });
  };
  try {
    const result = await rpc("health");
    assert.equal(result.status, "connected");
    assert.ok(!captured.includes("INVALID_OLD_PASSWORD"));
    assert.ok(!captured.includes(process.env.UPMO_SESSION_KEY!));
    assert.equal(JSON.parse(captured).p_signature.length, 64);
  } finally {
    globalThis.fetch = original;
  }
});
test("signature binds operation, every payload byte, timestamp and nonce", () => {
  const key = Buffer.alloc(32, 1),
    nonce = "a0000000-0000-4000-8000-000000000001",
    now = 1796900000000;
  const good = rpcRequest("page.save", { body: "本文" }, key, now, nonce);
  assert.deepEqual(
    good,
    rpcRequest("page.save", { body: "本文" }, key, now, nonce),
  );
  for (const other of [
    rpcRequest("member.role", { body: "本文" }, key, now, nonce),
    rpcRequest("page.save", { body: "改ざん" }, key, now, nonce),
    rpcRequest("page.save", { body: "本文" }, key, now + 1000, nonce),
    rpcRequest(
      "page.save",
      { body: "本文" },
      key,
      now,
      "a0000000-0000-4000-8000-000000000002",
    ),
  ])
    assert.notEqual(good.p_signature, other.p_signature);
});
test("RPC permission and concurrency failures are mapped without leaking server details", async () => {
  configure();
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      Response.json(
        { code: "P0409", message: "private secret SQL query" },
        { status: 400 },
      );
    await assert.rejects(rpc("page.save"), (e) => {
      assert.equal((e as { status: number }).status, 409);
      assert.ok(!(e as Error).message.includes("secret"));
      return true;
    });
  } finally {
    globalThis.fetch = original;
  }
});

test("quota exhaustion is distinguished from a temporary rate limit without leaking unknown errors", async () => {
  configure();
  const original = globalThis.fetch;
  try {
    for (const [message, expected] of [
      ["ai_monthly_budget", "今月のAI利用上限"],
      ["ai_verification_limit", "待ち時間では解除されません"],
      ["ai_daily_limit", "1日あたり"],
      ["upload_quota", "保存容量"],
      ["rate_limit", "しばらく待って"],
      ["private secret SQL", "しばらく待って"],
    ]) {
      globalThis.fetch = async () =>
        Response.json({ code: "P0429", message }, { status: 400 });
      await assert.rejects(rpc("question.ai.reserve"), (e) => {
        assert.equal((e as any).status, 429);
        assert.match((e as Error).message, new RegExp(expected));
        assert.ok(!(e as Error).message.includes("secret"));
        return true;
      });
    }
  } finally {
    globalThis.fetch = original;
  }
});
