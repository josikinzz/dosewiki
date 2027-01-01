/** Collapses whitespace and shortens text at a word boundary, with an ellipsis when anything was cut. */
export function trimAtWord(value: string, maxLength: number): string {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= maxLength) return text;
  const head = text.slice(0, maxLength + 1);
  const lastSpace = head.lastIndexOf(" ");
  // Chinese and Japanese have no spaces, so a distant one is not a useful boundary.
  const cut = lastSpace > maxLength / 2 ? lastSpace : maxLength;
  return `${text.slice(0, cut).replace(/[\s.,;:–-]+$/, "")}…`;
}
