/** Local demo retrieval, never presented as model-generated output. */
export function rankDocuments<T extends { body: string; folder: string }>(
  documents: T[],
  question: string,
  role: string,
  scope: string,
  kind?: string,
): T[] {
  const stop = new Set([
    "の",
    "は",
    "を",
    "に",
    "で",
    "が",
    "と",
    "へ",
    "から",
    "まで",
    "です",
    "ます",
    "何",
    "どう",
    "どこ",
    "いつ",
    "方法",
    "場合",
    "について",
    "教え",
    "ください",
    "申請",
  ]);
  const terms = [
    ...new Intl.Segmenter("ja", { granularity: "word" }).segment(question),
  ]
    .filter((s) => s.isWordLike && !stop.has(s.segment) && s.segment.length > 1)
    .map((s) => s.segment.toLowerCase());
  if (!terms.length) return [];
  const ranked = documents
    .filter(
      (d) =>
        (role === "owner" || d.folder !== "社長フォルダ") &&
        (scope === "すべてのフォルダ" || d.folder === scope) &&
        (!kind || kind === "すべて" || ("kind" in d && d.kind === kind)),
    )
    .map((d) => ({
      document: d,
      score: terms.reduce(
        (n, t) => n + (d.body.toLowerCase().includes(t) ? 1 : 0),
        0,
      ),
    }))
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score);
  const best = ranked[0]?.score ?? 0;
  return ranked
    .filter((d) => d.score >= Math.max(1, best * 0.6))
    .slice(0, 3)
    .map((d) => d.document);
}
