import { test } from "node:test";
import assert from "node:assert/strict";
import { checkUploadResponse, uploadFailure } from "../lib/upload-response";
test("upload errors retain actionable reasons and stop on session/rate/network failures", async () => {
  for (const [status, body, reason, stop] of [
    [
      422,
      JSON.stringify({ error: "スキャンPDFはOCRしてからお試しください" }),
      "スキャンPDF",
      false,
    ],
    [
      401,
      JSON.stringify({ error: "kagimo.でログインしてください" }),
      "ログインの期限",
      true,
    ],
    [429, JSON.stringify({ error: "1分間の追加上限です" }), "1分間", true],
    [413, "not JSON", "2MB", false],
    [504, "gateway timeout", "時間切れ", true],
  ] as const) {
    let error: unknown;
    try {
      await checkUploadResponse(new Response(body, { status }));
    } catch (e) {
      error = e;
    }
    assert.match(uploadFailure(error).message, new RegExp(reason));
    assert.equal(uploadFailure(error).stop, stop);
  }
  assert.equal(uploadFailure(new TypeError("Failed to fetch")).stop, true);
  await checkUploadResponse(new Response(null, { status: 201 }));
});
