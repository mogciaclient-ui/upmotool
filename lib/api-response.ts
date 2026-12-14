/** Never expose HTML gateway errors or JSON parser exceptions to the interface. */
export async function readApiResponse(response: Response) {
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw Object.assign(
      new Error(
        response.status === 401
          ? "ログインの期限が切れました。ログインし直してください。"
          : response.status === 504
            ? "処理が時間切れになりました。保存や回答の結果を確認してから再試行してください。"
            : "サーバーの応答を確認できませんでした。画面を再読み込みしてください。",
      ),
      { status: response.status },
    );
  }
  if (!response.ok) {
    const error =
      data && typeof data === "object" && "error" in data
        ? data.error
        : undefined;
    throw Object.assign(
      new Error(typeof error === "string" ? error : "通信に失敗しました。"),
      { status: response.status },
    );
  }
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new Error(
      "サーバーの応答形式を確認できませんでした。画面を再読み込みしてください。",
    );
  return data as Record<string, any>;
}
