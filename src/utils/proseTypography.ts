import { unbrokenName } from "./factFormat";

/** Typographic quotes for English prose. HTML tags pass through untouched. */
export function curlyQuotes(text: string): string {
  let before = "";
  return text.replace(/<[^>]*>|[^<]/g, (part) => {
    if (part.length > 1) return part;
    const opens = before === "" || /[\s([“‘—*_]/.test(before);
    before = part;
    if (part === '"') return opens ? "“" : "”";
    if (part === "'") return opens ? "‘" : "’";
    return part;
  });
}

const COMPOUND_NAME = /<[^>]*>|\b(?:(?=[\w-]*\d)[A-Za-z0-9]+|[A-Z]{2,})(?:-[A-Za-z0-9]+)+\b/g;

/** Keeps names such as 5-MeO-MiPT and AL-LAD on one line inside prose. HTML tags pass through untouched. */
export function unbrokenCompounds(text: string): string {
  return text.replace(COMPOUND_NAME, (part) => (part.startsWith("<") ? part : unbrokenName(part)));
}
