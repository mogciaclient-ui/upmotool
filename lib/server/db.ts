import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import { AppError, settings } from "./config";
export function rpcRequest(
  operation: string,
  payload: Record<string, unknown>,
  key: Buffer,
  now = Date.now(),
  nonce = randomUUID(),
) {
  const p_timestamp = Math.floor(now / 1000);
  const p_payload = JSON.stringify(payload);
  const signingKey = createHmac("sha256", key)
    .update("upmo.supabase.rpc.v1")
    .digest();
  const p_signature = createHmac("sha256", signingKey)
    .update(`${p_timestamp}\n${nonce}\n${operation}\n${p_payload}`)
    .digest("hex");
  return {
    p_operation: operation,
    p_payload,
    p_timestamp,
    p_nonce: nonce,
    p_signature,
  };
}
export async function rpc<T = Record<string, unknown>>(
  operation: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  const s = settings();
  let response: Response;
  try {
    response = await fetch(s.apiUrl + "/rest/v1/rpc/upmo_rpc", {
      method: "POST",
      headers: { apikey: s.publishableKey, "Content-Type": "application/json" },
      body: JSON.stringify(rpcRequest(operation, payload, s.key)),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new AppError(
      503,
      "api_unavailable",
      "Supabase APIに接続できません。通信状態を確認してください",
    );
  }
  if (!response.ok) {
    const result = (await response.json().catch(() => ({}))) as {
      code?: string;
      message?: string;
    };
    const errors: Record<string, [number, string]> = {
      P0400: [400, "ログイン要求の期限が切れました"],
      P0401: [401, "ログインの期限が切れたか、アクセスが停止されています"],
      P0403: [403, "upmoへの招待・本人IDの紐付けが必要です"],
      P0404: [404, "対象が見つかりません"],
      P0409: [
        409,
        "他の人が更新したか、参照元が変わりました。読み込み直してください",
      ],
      P0429: [429, "しばらく待ってからお試しください"],
      P0503: [503, "Supabase APIの接続設定が必要です"],
      "42501": [403, "この操作の権限がないか、API署名を確認できません"],
      "23505": [409, "同じデータが既に存在します"],
      "22023": [400, "入力内容を確認してください"],
      "22P02": [400, "入力形式を確認してください"],
      PGRST202: [503, "Supabase APIの追加設定が必要です"],
    };
    // Only map known server error identifiers; never display arbitrary SQL/provider text.
    const quotaMessages: Record<string, string> = {
      rate_limit:
        "短時間の操作上限に達しました。1分ほど待ってから再試行してください。",
      ai_monthly_budget:
        "今月のAI利用上限に達しました。翌月に再開するか、管理者に利用枠を確認してください。",
      ai_verification_limit:
        "AIの利用枠を使い切りました。管理者に利用枠の追加を依頼してください。待ち時間では解除されません。",
      ai_daily_limit:
        "AIの1日あたりの利用上限に達しました。時間をおいて再度お試しください。",
      upload_quota:
        "資料の保存容量の上限に達しました。管理者に保存容量を確認してください。",
    };
    if (
      result.code === "P0429" &&
      result.message &&
      Object.hasOwn(quotaMessages, result.message)
    )
      throw new AppError(429, result.message, quotaMessages[result.message]);
    if (
      result.code === "P0503" &&
      result.message === "ai_budget_not_configured"
    )
      throw new AppError(
        503,
        "ai_budget_not_configured",
        "AIの利用枠が設定されていません。管理者に確認してください。",
      );
    const mapped = errors[result.code ?? ""] ?? [
      response.status === 401 ? 503 : 500,
      response.status === 401
        ? "APIキーの設定を確認してください"
        : "処理を完了できませんでした",
    ];
    throw new AppError(mapped[0], result.code ?? "api_error", mapped[1]);
  }
  return response.json() as Promise<T>;
}
