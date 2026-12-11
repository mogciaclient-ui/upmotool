import "server-only";
import { PRODUCTION_ORIGIN } from "../site";
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export const PROJECT = "gbbybciyupgadxfndwyy";
export function mode() {
  return process.env.UPMO_MODE === "demo"
    ? "demo"
    : process.env.UPMO_MODE === "live" || process.env.NODE_ENV === "production"
      ? "live"
      : "demo";
}
export function settings() {
  const origin =
    process.env.UPMO_APP_ORIGIN ??
    (process.env.NODE_ENV === "production" ? PRODUCTION_ORIGIN : undefined);
  const apiUrl = process.env.UPMO_SUPABASE_URL;
  const publishableKey = process.env.UPMO_SUPABASE_PUBLISHABLE_KEY;
  const key = process.env.UPMO_SESSION_KEY;
  if (
    !origin ||
    !apiUrl ||
    !publishableKey ||
    !key ||
    !/^[a-f0-9]{64}$/i.test(key)
  )
    throw new AppError(
      503,
      "configuration_required",
      "upmo専用のAPI接続とセッション設定が必要です",
    );
  const app = new URL(origin);
  if (
    app.origin !== origin ||
    (!["localhost", "127.0.0.1"].includes(app.hostname) &&
      app.protocol !== "https:")
  )
    throw new AppError(
      503,
      "invalid_origin",
      "公開URLの設定を確認してください",
    );
  if (apiUrl !== `https://${PROJECT}.supabase.co`)
    throw new AppError(
      503,
      "wrong_database",
      "接続先がupmo専用APIではありません",
    );
  if (!publishableKey.startsWith("sb_publishable_"))
    throw new AppError(
      503,
      "invalid_api_key",
      "Supabaseの公開用APIキーを設定してください",
    );
  return {
    origin,
    apiUrl,
    publishableKey,
    key: Buffer.from(key, "hex"),
    secure: app.protocol === "https:",
  };
}
export function oidcSettings() {
  const s = settings();
  if (process.env.UPMO_KAGIMO_ENABLED !== "1")
    throw new AppError(
      503,
      "kagimo_pending",
      "kagimo.のupmo専用クライアント登録を待っています",
    );
  const issuer = process.env.UPMO_KAGIMO_ISSUER ?? "https://www.kagimo.app";
  const clientId = process.env.UPMO_KAGIMO_CLIENT_ID;
  if (issuer !== "https://www.kagimo.app" || clientId !== "upmo")
    throw new AppError(
      503,
      "wrong_identity_provider",
      "upmo専用のkagimo.設定が必要です",
    );
  return { ...s, issuer, clientId, callback: s.origin + "/api/auth/callback" };
}
