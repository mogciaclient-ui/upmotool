import "server-only";
import { Worker } from "node:worker_threads";
import { join } from "node:path";
import { AppError } from "./config";
import type { ActorContext } from "./auth";
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
export type ExtractedPage = { page: number; text: string };
export async function parseDocument(
  name: string,
  data: Uint8Array,
): Promise<{ kind: string; pages: ExtractedPage[] }> {
  const kind = name.split(".").pop()?.toLowerCase();
  if (!kind || !["pdf", "docx", "txt", "md", "csv"].includes(kind))
    throw new AppError(
      415,
      "unsupported_file",
      "PDF・DOCX・TXT・Markdown・CSVに対応しています",
    );
  if (!data.length || data.length > MAX_UPLOAD_BYTES)
    throw new AppError(413, "file_size", "1ファイル2MBまでです");
  if (kind === "docx") {
    const pages = await new Promise<ExtractedPage[]>((resolve, reject) => {
      const worker = new Worker(
        join(process.cwd(), "lib/server/docx-worker.mjs"),
        {
          workerData: { data },
          execArgv: [],
          resourceLimits: { maxOldGenerationSizeMb: 192 },
        },
      );
      let done = false;
      const timer = setTimeout(() => finish("timeout"), 15000);
      function finish(error?: string, pages?: ExtractedPage[]) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        void worker.terminate();
        const messages: Record<string, string> = {
          size: "DOCXの展開サイズが上限を超えています。画像や埋め込みを減らしてください",
          text: "抽出本文は12万文字までです",
          empty:
            "DOCXから本文を読み取れませんでした。画像だけの文書には対応していません",
          timeout:
            "DOCXの解析に時間がかかりすぎました。小さい文書をお試しください",
          invalid:
            "DOCXを解析できません。パスワード保護や破損、ファイル形式を確認してください",
        };
        if (error)
          reject(
            new AppError(
              422,
              "docx_parse_failed",
              messages[error] ?? messages.invalid,
            ),
          );
        else resolve(pages!);
      }
      worker.once("message", (result) => finish(result.error, result.pages));
      worker.once("error", () => finish("invalid"));
      worker.once("exit", () => {
        if (!done) finish("invalid");
      });
    });
    return { kind, pages };
  }
  if (kind === "pdf") {
    if (Buffer.from(data.subarray(0, 5)).toString() !== "%PDF-")
      throw new AppError(400, "invalid_pdf", "PDF形式を確認してください");
    const pages = await new Promise<ExtractedPage[]>((resolve, reject) => {
      const worker = new Worker(
        join(process.cwd(), "lib/server/pdf-worker.mjs"),
        {
          workerData: { data },
          execArgv: [],
          resourceLimits: { maxOldGenerationSizeMb: 192 },
        },
      );
      const timer = setTimeout(
        () =>
          finish(
            new AppError(
              422,
              "pdf_timeout",
              "PDFの解析に時間がかかりすぎました。小さいPDFをお試しください",
            ),
          ),
        15000,
      );
      let done = false;
      function finish(error?: Error, pages?: ExtractedPage[]) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        void worker.terminate();
        if (error) reject(error);
        else resolve(pages!);
      }
      worker.once("message", (result) => {
        if (result.error) {
          const messages: Record<string, string> = {
            pages: "PDFは100ページまでです",
            text: "抽出本文は12万文字までです",
            empty:
              "文字を読み取れませんでした。スキャンPDFはOCRしてからお試しください",
            invalid:
              "PDFを解析できません。パスワード保護や破損を確認してください",
          };
          finish(
            new AppError(
              422,
              "pdf_parse_failed",
              messages[result.error] ?? messages.invalid,
            ),
          );
        } else finish(undefined, result.pages);
      });
      worker.once("error", () =>
        finish(
          new AppError(422, "pdf_parse_failed", "PDFを解析できませんでした"),
        ),
      );
      worker.once("exit", () => {
        if (!done)
          finish(
            new AppError(
              422,
              "pdf_parse_failed",
              "PDFの解析を完了できませんでした",
            ),
          );
      });
    });
    return { kind, pages };
  }
  let content: string;
  try {
    content = new TextDecoder("utf-8", { fatal: true })
      .decode(data)
      .replace(/^\uFEFF/, "");
  } catch {
    throw new AppError(
      422,
      "text_encoding",
      "テキストはUTF-8で保存してください",
    );
  }
  if (!content.trim() || content.includes("\u0000") || content.length > 120000)
    throw new AppError(
      422,
      "invalid_text",
      "本文が空、または12万文字を超えています",
    );
  return { kind, pages: [{ page: 1, text: content.trim() }] };
}
export async function uploadDocument(
  file: File,
  folderId: string,
  context: ActorContext,
) {
  // Verify folder write access before parsing; DB verifies it again before atomic persistence.
  await context.call("file.authorize", { folderId });
  if (file.name.length > 200 || /[\x00-\x1f/\\]/.test(file.name))
    throw new AppError(400, "filename", "ファイル名を確認してください");
  const data = new Uint8Array(await file.arrayBuffer());
  const { kind, pages } = await parseDocument(file.name, data);
  const chunks = pages.flatMap((p) => {
    const result = [];
    for (let i = 0; i < p.text.length; ) {
      let end = Math.min(i + 1200, p.text.length);
      // PostgreSQL JSON rejects an emoji split into unmatched UTF-16 surrogates.
      if (
        end < p.text.length &&
        /[\uD800-\uDBFF]/.test(p.text[end - 1]) &&
        /[\uDC00-\uDFFF]/.test(p.text[end])
      )
        end--;
      const body = p.text.slice(i, end);
      if (body.trim()) result.push({ page: p.page, body });
      i = end;
    }
    return result;
  });
  return {
    name: file.name,
    kind,
    content: Buffer.from(data).toString("base64"),
    chunks,
    folderId,
  };
}
