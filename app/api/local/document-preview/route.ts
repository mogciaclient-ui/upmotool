import { AppError } from "../../../../lib/server/config";
import { responseError } from "../../../../lib/server/security";
import {
  MAX_UPLOAD_BYTES,
  parseDocument,
} from "../../../../lib/server/uploads";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const url = new URL(request.url);
  if (
    process.env.NODE_ENV === "production" ||
    process.env.UPMO_MODE !== "demo" ||
    !["127.0.0.1", "localhost"].includes(url.hostname)
  )
    return new Response(null, { status: 404 });
  try {
    const browserOrigin = new URL(
      "http://" + (request.headers.get("host") ?? url.host),
    );
    if (
      !["127.0.0.1", "localhost"].includes(browserOrigin.hostname) ||
      request.headers.get("origin") !== browserOrigin.origin
    )
      throw new AppError(403, "origin", "送信元を確認してください");
    const type = request.headers.get("content-type");
    if (!type?.startsWith("multipart/form-data"))
      throw new AppError(415, "multipart", "ファイルを選んでください");
    const reader = request.body?.getReader();
    if (!reader) throw new AppError(400, "file_required", "ファイルが必要です");
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.length;
        if (size > MAX_UPLOAD_BYTES + 16384)
          throw new AppError(413, "file_size", "1ファイル2MBまでです");
        chunks.push(chunk.value);
      }
    } finally {
      reader.releaseLock();
    }
    const form = await new Response(Buffer.concat(chunks), {
      headers: { "Content-Type": type },
    }).formData();
    const file = form.get("file");
    if (!(file instanceof File))
      throw new AppError(400, "file_required", "ファイルが必要です");
    const parsed = await parseDocument(
      file.name,
      new Uint8Array(await file.arrayBuffer()),
    );
    return Response.json(parsed, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return responseError(error);
  }
}
