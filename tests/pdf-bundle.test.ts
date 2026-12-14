import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdir, copyFile, mkdtemp, rm } from "node:fs/promises";
import { resolve, dirname, relative, join } from "node:path";
import { tmpdir } from "node:os";
import { Worker } from "node:worker_threads";

test("production traces include resolvable PDF packages and can extract in isolation", async (t) => {
  const root = process.cwd();
  const routes = ["uploads", "files/[id]/preview", "local/document-preview"];
  const manifests: { path: string; files: string[] }[] = [];
  for (const route of routes) {
    const path = join(root, ".next/server/app/api", route, "route.js.nft.json");
    let data: string;
    try {
      data = await readFile(path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      t.skip("Run npm run build before testing production traces");
      return;
    }
    const { files } = JSON.parse(data) as { files: string[] };
    for (const pkg of ["pdf-parse", "pdfjs-dist"]) {
      assert.ok(
        files.some((file) =>
          file.endsWith(`/node_modules/${pkg}/package.json`),
        ),
        `${route}: missing ${pkg} manifest`,
      );
    }
    manifests.push({ path, files });
  }
  const target = await mkdtemp(join(tmpdir(), "upmo-pdf-bundle-"));
  try {
    const { path, files } = manifests[0];
    for (const file of files) {
      const source = resolve(dirname(path), file),
        rel = relative(root, source);
      if (!rel.startsWith("node_modules/") && !rel.startsWith("lib/server/"))
        continue;
      const destination = join(target, rel);
      await mkdir(dirname(destination), { recursive: true });
      await copyFile(source, destination);
    }
    const data = new Uint8Array(
      await readFile("tests/fixtures/upload-guide.pdf"),
    );
    const result = await new Promise<{
      error?: string;
      pages: { page: number; text: string }[];
    }>((resolve, reject) => {
      const worker = new Worker(join(target, "lib/server/pdf-worker.mjs"), {
        workerData: { data },
        execArgv: [],
      });
      const timer = setTimeout(() => {
        void worker.terminate();
        reject(new Error("Isolated PDF worker timed out"));
      }, 15000);
      worker.once("message", (value) => {
        clearTimeout(timer);
        void worker.terminate();
        resolve(value);
      });
      worker.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
      worker.once("exit", (code) => {
        clearTimeout(timer);
        if (code !== 0) reject(new Error(`Worker exit: ${code}`));
      });
    });
    assert.equal(result.error, undefined);
    assert.equal(result.pages.length, 2);
    assert.match(result.pages[1].text, /BudgetPenguin/);
    const docxData = new Uint8Array(
      await readFile("tests/fixtures/upload-guide.docx"),
    );
    const docx = await new Promise<{
      error?: string;
      pages: { text: string }[];
    }>((resolve, reject) => {
      const worker = new Worker(join(target, "lib/server/docx-worker.mjs"), {
        workerData: { data: docxData },
        execArgv: [],
      });
      const timer = setTimeout(() => {
        void worker.terminate();
        reject(new Error("Isolated DOCX worker timed out"));
      }, 15000);
      worker.once("message", (value) => {
        clearTimeout(timer);
        void worker.terminate();
        resolve(value);
      });
      worker.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    assert.equal(docx.error, undefined);
    assert.match(docx.pages[0].text, /領収書/);
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});
