import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { findDocumentMatches } from "../lib/document-search";
import { loadFilePreview } from "../lib/server/file-preview";
import type { ActorContext } from "../lib/server/auth";

test("document find handles literal punctuation, phrases across lines and a bounded result set", () => {
  const pages = [
    { page: 1, text: "a+b [1] 申請の\n締め切りは金曜日。a+b" },
    { page: 2, text: "申請の 締め切り" },
  ];
  assert.equal(findDocumentMatches(pages, "a+b").length, 2);
  assert.equal(findDocumentMatches(pages, "[1]").length, 1);
  assert.equal(findDocumentMatches(pages, "申請の 締め切り").length, 2);
  assert.equal(findDocumentMatches(pages, "不存在").length, 0);
  assert.equal(findDocumentMatches(pages, " ").length, 0);
  assert.equal(
    findDocumentMatches([{ page: 1, text: "x".repeat(2000) }], "x").length,
    1000,
  );
});
test("preview checks ownership before file download and retains original PDF page numbers", async () => {
  let downloaded = 0;
  const pdf = await readFile("tests/fixtures/upload-guide.pdf");
  function context(
    role: "owner" | "member",
    folderOwner: string,
    kind = "personal",
  ): ActorContext {
    return {
      actor: {
        id: "self",
        company_id: "co",
        name: "Test",
        email: "test@example.invalid",
        role,
      },
      call: async (operation: string) => {
        if (operation === "workspace")
          return {
            files: [{ id: "file", folder_id: "folder" }],
            folders: [{ id: "folder", kind, owner_id: folderOwner }],
          } as any;
        if (operation === "file.download") {
          downloaded++;
          return { name: "guide.pdf", content: pdf.toString("base64") } as any;
        }
        throw Error("unexpected operation");
      },
    };
  }
  await assert.rejects(loadFilePreview("file", context("member", "other")));
  assert.equal(downloaded, 0);
  await assert.rejects(
    loadFilePreview("file", context("member", "self", "shared")),
  );
  assert.equal(downloaded, 0);
  await assert.rejects(loadFilePreview("missing", context("owner", "other")));
  assert.equal(downloaded, 0);
  const own = await loadFilePreview("file", context("member", "self"));
  assert.match(own.pages[1].text, /BudgetPenguin/);
  assert.equal(own.pages[1].page, 2);
  await loadFilePreview("file", context("owner", "other"));
  assert.equal(downloaded, 2);
});

test("local PDF parser refuses production and cross-origin access", async () => {
  const { POST } = await import("../app/api/local/document-preview/route");
  const before = {
    NODE_ENV: process.env.NODE_ENV,
    UPMO_MODE: process.env.UPMO_MODE,
  };
  try {
    Object.assign(process.env, { NODE_ENV: "production", UPMO_MODE: "demo" });
    assert.equal(
      (
        await POST(
          new Request("http://localhost:3212/api/local/document-preview", {
            method: "POST",
          }),
        )
      ).status,
      404,
    );
    Object.assign(process.env, { NODE_ENV: "development", UPMO_MODE: "demo" });
    assert.equal(
      (
        await POST(
          new Request("http://localhost:3212/api/local/document-preview", {
            method: "POST",
            headers: {
              origin: "https://attacker.example",
              host: "127.0.0.1:3212",
            },
          }),
        )
      ).status,
      403,
    );
    const form = new FormData();
    form.set(
      "file",
      new File(
        [await readFile("tests/fixtures/upload-guide.pdf")],
        "guide.pdf",
      ),
    );
    const response = await POST(
      new Request("http://localhost:3212/api/local/document-preview", {
        method: "POST",
        headers: { origin: "http://127.0.0.1:3212", host: "127.0.0.1:3212" },
        body: form,
      }),
    );
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.pages[1].page, 2);
    assert.match(result.pages[1].text, /BudgetPenguin/);
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
