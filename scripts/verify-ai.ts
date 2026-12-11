// Explicitly billable: local verification only, two requests, conservative $0.04 reservation per call.
import assert from "node:assert/strict";
import { generateAnswer, AI_MODEL } from "../lib/server/ai";
import { AppError } from "../lib/server/config";
const BUDGET = 0.1;
const RESERVE_PER_CALL = 0.04;
let reserved = 0;
let requests = 0;
let actual = 0;
const results: {
  question: string;
  answer: string;
  inputTokens: number;
  outputTokens: number;
}[] = [];
const source = {
  id: "local-ai-verification",
  folder: "検証用",
  name: "【動作確認専用】申請手順",
  body: "これは架空の動作確認用資料です。備品の購入申請は毎週金曜日の16時までに提出してください。申請時には品名、金額、購入理由を記載します。承認者の氏名はこの資料に記載されていません。",
};
const guardedFetch: typeof fetch = async (url, options) => {
  assert.equal(String(url), "https://api.openai.com/v1/responses");
  const request = JSON.parse(String(options?.body));
  assert.equal(request.model, AI_MODEL);
  assert.equal(request.max_output_tokens, 2000);
  assert.equal(request.store, false);
  assert.ok(Buffer.byteLength(String(options?.body), "utf8") <= 8000);
  assert.ok(
    requests < 2 && reserved + RESERVE_PER_CALL <= BUDGET,
    "検証予算を超えるため停止",
  );
  reserved += RESERVE_PER_CALL;
  requests++;
  // No retry, no provider error body or credentials printed.
  const response = await fetch(url, options);
  if (response.ok) {
    const data = await response.clone().json();
    if (
      Number.isInteger(data.usage?.input_tokens) &&
      Number.isInteger(data.usage?.output_tokens)
    )
      actual +=
        (data.usage.input_tokens * 0.75 + data.usage.output_tokens * 4.5) /
        1_000_000;
  }
  return response;
};
async function main() {
  assert.equal(
    process.env.UPMO_AI_VERIFY_BILLABLE,
    "approved-010",
    "明示的な検証許可が必要です",
  );
  process.env.UPMO_AI_ENABLED = "1";
  try {
    for (const question of [
      "備品の購入申請はいつまでに、何を書いて提出しますか？",
      "承認者の氏名を教えてください。",
    ]) {
      const result = await generateAnswer(question, [source], [], guardedFetch);
      results.push({
        question,
        answer: result.answer,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      });
      if (results.length === 1) {
        assert.match(result.answer, /金曜/);
        assert.match(result.answer, /16/);
        assert.match(result.answer, /\[1\]/);
      } else
        assert.match(result.answer, /記載|確認できません|不明|わかりません/);
    }
    console.log(
      JSON.stringify(
        {
          status: "verified",
          model: AI_MODEL,
          requests,
          estimatedUsd: actual,
          reservedCeilingUsd: reserved,
          results,
        },
        null,
        2,
      ),
    );
  } finally {
    process.env.UPMO_AI_ENABLED = "0";
  }
}
main().catch((error) => {
  console.error(
    JSON.stringify({
      status: "failed",
      code: error instanceof AppError ? error.code : "verification_failed",
      message:
        error instanceof AppError
          ? error.message
          : "検証を完了できませんでした。追加リクエストは行っていません。",
      requests,
      estimatedUsd: actual,
      reservedCeilingUsd: reserved,
    }),
  );
  process.exitCode = 1;
});
