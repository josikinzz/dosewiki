const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: " ",
  quot: '"',
};

const ENTITY_PATTERN = /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z]+));/g;

function codePointText(codePoint: number, original: string): string {
  if (
    !Number.isInteger(codePoint) ||
    codePoint <= 0 ||
    codePoint > 0x10ffff ||
    (codePoint >= 0xd800 && codePoint <= 0xdfff)
  ) {
    return original;
  }
  return String.fromCodePoint(codePoint);
}

/**
 * Imported titles sometimes carry HTML-escaped punctuation. Decode each entity
 * once so `&amp;lt;` becomes the text `&lt;`, never markup.
 */
export function decodeWorkTitle(title: string): string {
  if (!title.includes("&")) return title;
  return title.replace(
    ENTITY_PATTERN,
    (match, decimal: string | undefined, hex: string | undefined, name: string | undefined) => {
      if (decimal !== undefined) return codePointText(Number.parseInt(decimal, 10), match);
      if (hex !== undefined) return codePointText(Number.parseInt(hex, 16), match);
      return NAMED_ENTITIES[name!.toLowerCase()] ?? match;
    },
  );
}
