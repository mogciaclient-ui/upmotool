export type PreviewPage = { page: number; text: string };
export function findDocumentMatches(pages: PreviewPage[], query: string) {
  const term = query.trim().slice(0, 200);
  if (!term) return [];
  const pattern = term
    .split(/\s+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s+");
  const matches: { page: number; start: number; end: number }[] = [];
  for (const page of pages) {
    for (const match of page.text.matchAll(new RegExp(pattern, "giu"))) {
      matches.push({
        page: page.page,
        start: match.index!,
        end: match.index! + match[0].length,
      });
      if (matches.length >= 1000) return matches;
    }
  }
  return matches;
}
