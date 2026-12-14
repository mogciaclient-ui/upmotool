import { test } from "node:test";
import assert from "node:assert/strict";
import { readApiResponse } from "../lib/api-response";
test("non-JSON API failures become actionable messages and preserve the authentication status", async () => {
  await assert.rejects(
    readApiResponse(
      new Response("<html>gateway failed</html>", { status: 504 }),
    ),
    /時間切れ/,
  );
  await assert.rejects(
    readApiResponse(new Response("", { status: 401 })),
    (error: any) => error.status === 401 && /ログイン/.test(error.message),
  );
  await assert.rejects(
    readApiResponse(
      Response.json({ error: "他の人が更新しています" }, { status: 409 }),
    ),
    /他の人が更新/,
  );
  await assert.rejects(readApiResponse(Response.json(null)), /応答形式/);
  assert.deepEqual(await readApiResponse(Response.json({ ok: true })), {
    ok: true,
  });
});
