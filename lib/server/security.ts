import "server-only";
import {
  createHash,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { AppError, settings } from "./config";
export const random = () => randomBytes(32).toString("base64url");
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export function seal(text: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", settings().key, iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
}
export function unseal(value: string) {
  const data = Buffer.from(value, "base64url");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    settings().key,
    data.subarray(0, 12),
  );
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([
    cipher.update(data.subarray(28)),
    cipher.final(),
  ]).toString("utf8");
}
export function sameOrigin(request: Request) {
  if (request.headers.get("origin") !== settings().origin)
    throw new AppError(403, "csrf", "この画面から操作し直してください");
}
export async function boundedJson(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    throw new AppError(415, "json_required", "JSON形式が必要です");
  const reader = request.body?.getReader();
  if (!reader) throw new AppError(400, "body_required", "入力が必要です");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 256000) {
      await reader.cancel();
      throw new AppError(413, "too_large", "入力は256KBまでです");
    }
    chunks.push(value);
  }
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error("Object required");
    return value as Record<string, unknown>;
  } catch {
    throw new AppError(400, "invalid_json", "入力形式を確認してください");
  }
}
export function text(value: unknown, max = 200) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw new AppError(400, "invalid_input", "入力内容を確認してください");
  return value.trim();
}
export function uuid(value: unknown) {
  const s = text(value, 36);
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      s,
    )
  )
    throw new AppError(400, "invalid_id", "対象IDを確認してください");
  return s;
}
export function responseError(e: unknown) {
  if (e instanceof AppError)
    return Response.json(
      { error: e.message, code: e.code },
      { status: e.status, headers: { "Cache-Control": "no-store" } },
    );
  const code = (e as { code?: string })?.code;
  if (code === "42501")
    return Response.json(
      { error: "この操作の権限がありません", code: "forbidden" },
      { status: 403 },
    );
  if (code === "23505")
    return Response.json(
      { error: "同じ名前のデータが存在します", code: "conflict" },
      { status: 409 },
    );
  console.error("upmo_request_failed", { code: code ?? "unknown" });
  return Response.json(
    { error: "処理を完了できませんでした", code: "server_error" },
    { status: 500 },
  );
}
