import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  parseDocument,
  uploadDocument,
  MAX_UPLOAD_BYTES,
} from "../lib/server/uploads";
test("PDF parser extracts page-specific text without a paid service", async () => {
  const result = await parseDocument(
    "guide.pdf",
    await readFile("tests/fixtures/upload-guide.pdf"),
  );
  assert.equal(result.kind, "pdf");
  assert.equal(result.pages.length, 2);
  assert.match(result.pages[1].text, /BudgetPenguin/);
  assert.equal(result.pages[1].page, 2);
});
test("unsupported, malformed, excessive and binary documents are refused", async () => {
  for (const [name, bytes] of [
    ["x.exe", new Uint8Array([1])],
    ["x.pdf", Buffer.from("not pdf")],
    ["x.txt", new Uint8Array(MAX_UPLOAD_BYTES + 1)],
    ["x.txt", new Uint8Array([255])],
    ["x.md", Buffer.from("")],
  ] as [string, Uint8Array][])
    await assert.rejects(parseDocument(name, bytes));
  await assert.rejects(parseDocument("x.pdf", Buffer.from("%PDF-1.4 garbage")));
  const text = await parseDocument(
    "rule.csv",
    Buffer.from("item,price\npen,100"),
  );
  assert.equal(text.pages[0].page, 1);
});
test("folder permission is checked before parsing or persisting a document", async () => {
  let calls = 0;
  await assert.rejects(
    uploadDocument(new File(["text"], "rule.txt"), "folder", {
      actor: {} as any,
      call: async () => {
        calls++;
        throw Error("denied");
      },
    }),
    /denied/,
  );
  assert.equal(calls, 1);
});

test("emoji on a chunk boundary remains valid Unicode for PostgreSQL JSON", async () => {
  const original = "あ".repeat(1199) + "😀" + "続き";
  const result = await uploadDocument(
    new File([original], "emoji.txt"),
    "folder",
    { actor: {} as any, call: async () => ({}) as any },
  );
  assert.equal(result.chunks.map((chunk) => chunk.body).join(""), original);
  for (const chunk of result.chunks) {
    assert.equal(chunk.body, Buffer.from(chunk.body).toString("utf8"));
    assert.ok(chunk.body.length <= 1200);
  }
});
