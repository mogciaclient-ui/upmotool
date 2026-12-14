/** Preserve safe API messages and handle non-JSON responses from the hosting layer. */
export async function checkUploadResponse(response: Response): Promise<void> {
  if (response.ok) return;
  const result = await response.json().catch(() => null);
  const messages: Record<number, string> = {
    401: "ログインの期限が切れました。画面を再読み込みしてログインし直してください。",
    403: "保存先への権限がないか、ログイン状態を確認できません。画面を再読み込みしてください。",
    413: "ファイルが大きすぎます。1ファイル2MB以内にしてください。",
    429: "追加処理の上限に達しました。表示された制限を確認してから再試行してください。",
    502: "サーバーとの通信に失敗しました。時間をおいて再試行してください。",
    503: "サーバーに接続できません。時間をおいて再試行してください。",
    504: "処理が時間切れになりました。小さいファイルで再試行してください。",
  };
  const message =
    response.status === 401
      ? messages[401]
      : typeof result?.error === "string"
        ? result.error
        : (messages[response.status] ??
          "資料を追加できませんでした。時間をおいて再試行してください。");
  throw Object.assign(new Error(message), { status: response.status });
}
export function uploadFailure(error: unknown) {
  const status =
    error instanceof Error
      ? (error as Error & { status?: number }).status
      : undefined;
  const network =
    error instanceof Error &&
    (error.name === "TypeError" ||
      error.name === "TimeoutError" ||
      error.name === "AbortError");
  return {
    message: network
      ? "通信が中断されたか時間切れになりました。資料一覧で保存済みか確認してから再試行してください。"
      : error instanceof Error
        ? error.message
        : "資料を追加できませんでした。",
    stop:
      network ||
      status === 401 ||
      status === 403 ||
      status === 429 ||
      (status !== undefined && status >= 500),
  };
}
