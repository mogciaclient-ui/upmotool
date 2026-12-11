import { rpcRequest, rpc } from "../lib/server/db";
import { settings } from "../lib/server/config";
async function main() {
  const s = settings();
  const headers = {
    apikey: s.publishableKey,
    "Content-Type": "application/json",
  };
  const post = (payload: ReturnType<typeof rpcRequest>) =>
    fetch(s.apiUrl + "/rest/v1/rpc/upmo_rpc", {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
  const body = rpcRequest("health", {}, s.key);
  const first = await post(body);
  const replay = await post(body);
  const replayError = (await replay.json()) as {
    code?: string;
    message?: string;
  };
  const tampered = await post({
    ...rpcRequest("health", {}, s.key),
    p_payload: '{"changed":true}',
  });
  const tamperedError = (await tampered.json()) as {
    code?: string;
    message?: string;
  };
  const table = await fetch(s.apiUrl + "/rest/v1/pages?select=id&limit=0", {
    headers: { apikey: s.publishableKey },
    signal: AbortSignal.timeout(15000),
  });
  let invalidSession = false;
  try {
    await rpc("session.inspect", { tokenHash: "00".repeat(32) });
  } catch (e) {
    invalidSession = (e as { status?: number }).status === 401;
  }
  const checks = {
    signedHealth: first.status === 200,
    replayDenied:
      [401, 403].includes(replay.status) &&
      replayError.code === "42501" &&
      replayError.message === "rpc_replay",
    tamperDenied:
      [401, 403].includes(tampered.status) &&
      tamperedError.code === "42501" &&
      tamperedError.message === "invalid_rpc_signature",
    anonymousTableReadDenied: [401, 403].includes(table.status),
    invalidSessionDenied: invalidSession,
  };
  console.log(
    JSON.stringify({
      status: Object.values(checks).every(Boolean) ? "PASS" : "FAIL",
      checks,
    }),
  );
  if (!Object.values(checks).every(Boolean)) process.exitCode = 1;
}
main().catch(() => {
  console.error("API検証を実行できませんでした。接続設定を確認してください。");
  process.exitCode = 1;
});
