import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { zipSync, strToU8, unzipSync } from "fflate";
import { parseDocument, uploadDocument } from "../lib/server/uploads";
const fixture = readFileSync("tests/fixtures/upload-guide.docx");
function replaceXml(xml: string, extra: Record<string, Uint8Array> = {}) {
  const files = unzipSync(fixture);
  files["word/document.xml"] = strToU8(xml);
  return zipSync({ ...files, ...extra });
}
test("DOCX extracts Japanese paragraphs and tables; upload includes original bytes and searchable text", async () => {
  const result = await parseDocument("手順.DOCX", fixture);
  assert.equal(result.kind, "docx");
  assert.equal(result.pages.length, 1);
  assert.match(result.pages[0].text, /翌月5日/);
  assert.match(result.pages[0].text, /添付書類/);
  assert.match(result.pages[0].text, /領収書と利用日/);
  assert.doesNotMatch(result.pages[0].text, /削除済み/);
  const checked: string[] = [];
  const upload = await uploadDocument(
    new File([fixture], "手順.docx"),
    "folder",
    {
      actor: {} as any,
      call: async (op) => {
        checked.push(op);
        return {} as any;
      },
    },
  );
  assert.deepEqual(checked, ["file.authorize"]);
  assert.equal(upload.content, fixture.toString("base64"));
  assert.equal(upload.kind, "docx");
  assert.match(upload.chunks.map((c) => c.body).join(""), /翌月5日/);
});
test("DOCX rejects malformed, encrypted, empty, DTD, excessive expanded data and excessive text", async () => {
  const namespace =
    "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const document = (text: string) =>
    `<w:document xmlns:w="${namespace}"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`;
  for (const bytes of [
    Buffer.from("not docx"),
    Buffer.from([0xd0, 0xcf, 0x11, 0xe0]),
    zipSync({ "word/document.xml": strToU8(document("text")) }),
    replaceXml(document("")),
    replaceXml('<!DOCTYPE x [<!ENTITY x "unsafe">]>' + document("&x;")),
    replaceXml(document("x".repeat(120001))),
    replaceXml(document("text"), {
      "word/media/bomb.bin": new Uint8Array(17 * 1024 * 1024),
    }),
  ])
    await assert.rejects(parseDocument("invalid.docx", bytes));
  await assert.rejects(parseDocument("old.doc", fixture));
});
