/** Plain text for generated answers and previously stored Markdown. Citations stay intact. */
export function plainAnswer(value: string): string {
  return value
    .replace(/^\s*(`{3,}|~{3,})[^\n]*$/gm, "")
    .replace(/!\[([^\]\n]*)\]\([^\n)]*\)/g, "$1")
    .replace(/\[([^\]\n]+)\]\([^\n)]*\)/g, (_, label: string) =>
      /^\d+$/.test(label) ? `[${label}]` : label,
    )
    .replace(/^\s{0,3}#{1,6}\s+(.+?)(?:\s+#+)?$/gm, "$1")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^\s*[-+*]\s+(?:\[[ xX]\]\s*)?/gm, "")
    .replace(/^\s*(?:[-*_]\s*){3,}$/gm, "")
    .replace(/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/gm, "")
    .replace(/^\s*\|(.+)\|\s*$/gm, (_, row: string) =>
      row
        .split("|")
        .map((cell) => cell.trim())
        .join(" ／ "),
    )
    .replace(/(\*\*|__|~~)([^\n]+?)\1/g, "$2")
    .replace(
      /(^|[\s（(])([*_])([^\n*_]+?)\2(?=$|[\s、。，．！!？?）)])/gm,
      "$1$3",
    )
    .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "$1")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\\([\\`*{}\[\]()#+\-.!_>~|])/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
/** Named fixtures from the earlier release checks; keep stored records and audit trails. */
export function isVerificationQuestion(question: string): boolean {
  return /^(?:ReleasePanda|BudgetPenguin)(?:\s|$)/.test(question.trim());
}
