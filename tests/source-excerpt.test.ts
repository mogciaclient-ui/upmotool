import { test } from "node:test";
import assert from "node:assert/strict";
import { sourceExcerpt } from "../lib/source-excerpt";
test("引用の表示は文書の管理番号より質問に近い本文を選ぶ", () => {
  const body =
    "文書番号：SCS-1 版数1\n教育を実施する。\n事故やその疑いは担当者へ報告し、復旧に努める。";
  assert.equal(
    sourceExcerpt(body, "事故対応"),
    "事故やその疑いは担当者へ報告し、復旧に努める。",
  );
  assert.equal(sourceExcerpt("", "事故"), "");
  assert.ok(
    sourceExcerpt("備考".repeat(300) + "事故報告", "事故").includes("事故報告"),
  );
});
