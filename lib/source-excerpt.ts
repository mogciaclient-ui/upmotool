/** Pick a query-relevant passage without changing the stored source or citation order. */
export function sourceExcerpt(body: string, question: string): string {
  const terms = [
    ...new Intl.Segmenter("ja", { granularity: "word" }).segment(question),
  ]
    .filter((part) => part.isWordLike && part.segment.length > 1)
    .map((part) => part.segment.toLocaleLowerCase());
  const passages = body
    .split(/\n+/)
    .map((text) => text.trim())
    .filter(Boolean);
  const best = passages
    .map((text) => ({
      text,
      score: terms.reduce(
        (score, term) =>
          score + (text.toLocaleLowerCase().includes(term) ? 1 : 0),
        0,
      ),
    }))
    .sort((a, b) => b.score - a.score)[0];
  const text = best?.text ?? body;
  const hit =
    terms
      .map((term) => text.toLocaleLowerCase().indexOf(term))
      .filter((index) => index >= 0)
      .sort((a, b) => a - b)[0] ?? 0;
  const start = Math.max(0, hit - 80);
  return (
    (start ? "…" : "") +
    text.slice(start, start + 280) +
    (text.length > start + 280 ? "…" : "")
  );
}
