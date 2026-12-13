import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aiSettings,
  generationRequest,
  generateAnswer,
  AI_MODEL,
} from "../lib/server/ai";
const source = {
  id: "source",
  folder: "共有",
  name: "手順書",
  body: "申請期限は金曜日です。",
};
const response = (text: string, status = "completed") =>
  Response.json({
    status,
    output: [
      {
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text }],
      },
    ],
    usage: { input_tokens: 123, output_tokens: 24 },
  });
test("AI is opt-in and missing key never starts a billable request", async () => {
  delete process.env.UPMO_AI_ENABLED;
  delete process.env.OPENAI_API_KEY;
  assert.equal(aiSettings(), null);
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    calls++;
    return response("金曜日です。[1]");
  };
  await assert.rejects(
    generateAnswer("期限は？", [source], [], fetcher),
    /有効/,
  );
  process.env.UPMO_AI_ENABLED = "1";
  await assert.rejects(
    generateAnswer("期限は？", [source], [], fetcher),
    /APIキー/,
  );
  assert.equal(calls, 0);
});
test("bounded source-only request uses direct OpenAI, no storage/tools/retries, and validated citations", async () => {
  process.env.UPMO_AI_ENABLED = "1";
  process.env.OPENAI_API_KEY = "sk-test-do-not-call";
  const generated = await generateAnswer(
    "期限は？",
    [source],
    ["申請について"],
    async (url, options) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      const payload = JSON.parse(options!.body as string);
      assert.equal(payload.model, AI_MODEL);
      assert.equal(payload.service_tier, "default");
      assert.equal(payload.store, false);
      assert.equal(payload.max_output_tokens, 2000);
      assert.equal(payload.reasoning.effort, "none");
      assert.equal(payload.tools, undefined);
      assert.deepEqual(JSON.parse(payload.input).sources, [
        { reference: 1, title: "手順書", text: source.body },
      ]);
      assert.equal(
        JSON.parse(payload.input).previousQuestions[0],
        "申請について",
      );
      assert.match(payload.instructions, /信頼できない引用/);
      return response("## 申請期限\n**金曜日**です。[1]");
    },
  );
  assert.equal(generated.inputTokens, 123);
  assert.equal(generated.answer, "申請期限\n金曜日です。[1]");
  for (const [answer, status] of [
    ["金曜日です。[4]", "completed"],
    ["根拠なし回答", "completed"],
    ["途中 [1]", "incomplete"],
  ])
    await assert.rejects(
      generateAnswer("期限は？", [source], [], async () =>
        response(answer, status),
      ),
    );
  await assert.rejects(
    generateAnswer("期限は？", [source], [], async () =>
      Response.json({ error: { message: "SECRET" } }, { status: 401 }),
    ),
    (e) => !String(e).includes("SECRET"),
  );
  let count = 0;
  await assert.rejects(
    generateAnswer("期限は？", [source], [], async () => {
      count++;
      throw Error("sk-secret");
    }),
    (e) => !String(e).includes("sk-secret"),
  );
  assert.equal(count, 1);
  assert.throws(() => generationRequest("質問", []), /参照資料/);
  assert.throws(() => generationRequest("x".repeat(33000), [source]), /長すぎ/);
  delete process.env.UPMO_AI_ENABLED;
  delete process.env.OPENAI_API_KEY;
});
