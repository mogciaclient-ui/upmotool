import { test } from "node:test";
import assert from "node:assert/strict";
import { plainAnswer, isVerificationQuestion } from "../lib/answer-text";
test("stored Markdown becomes readable text and preserves citations, numbers and code values", () => {
  const raw =
    "## 申請方法\n**金曜日**まで。[1]\n- [x] __領収書__を添付\n> `申請フォーム`で送信\n[手順](https://example.invalid)\n```text\nitem_name = 3 * 4\n```\n| 項目 | 内容 |\n| --- | --- |\n| 期限 | 16:00 |\n";
  const text = plainAnswer(raw);
  assert.match(text, /金曜日まで。\[1\]/);
  assert.match(text, /領収書を添付/);
  assert.match(text, /item_name = 3 \* 4/);
  assert.match(text, /期限 ／ 16:00/);
  assert.doesNotMatch(text, /##|\*\*|__|```|\[x\]|https:\/\/example/);
  assert.equal(
    plainAnswer("[1] 3営業日前・1.5時間、https://example.com/a_b"),
    "[1] 3営業日前・1.5時間、https://example.com/a_b",
  );
  assert.equal(plainAnswer(text), text);
  assert.equal(
    plainAnswer("*重要*です。[1](https://example.invalid)"),
    "重要です。[1]",
  );
});
test("only named release fixtures are excluded from recent questions", () => {
  assert.equal(isVerificationQuestion("ReleasePanda approver name"), true);
  assert.equal(isVerificationQuestion("BudgetPenguin"), true);
  assert.equal(isVerificationQuestion("How do I apply for leave?"), false);
  assert.equal(isVerificationQuestion("有給休暇の期限は？"), false);
});
