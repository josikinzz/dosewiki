export function unescapeLiteral(literal: string): string {
  return literal.replace(/\\(.)/g, (_, ch: string) => (ch === "n" ? "\n" : ch));
}

const CHOICE_CALL = /\b(?:t|msg)\(\s*(?!["'`])/g;
const CHOICE = /\?\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')\s*:\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')?/g;

// `t(one ? "1 edit" : "{{count}} edits")` names its messages in the branches.
export function conditionalKeys(text: string): string[] {
  const out: string[] = [];
  for (const call of text.matchAll(CHOICE_CALL)) {
    const start = call.index + call[0].length;
    let depth = 0;
    let quote = "";
    let end = start;
    for (; end < text.length; end += 1) {
      const ch = text[end];
      if (quote) {
        if (ch === "\\") end += 1;
        else if (ch === quote) quote = "";
      } else if (ch === '"' || ch === "'" || ch === "`") quote = ch;
      else if (ch === "(" || ch === "[" || ch === "{") depth += 1;
      else if (ch === ")" || ch === "]" || ch === "}") {
        if (depth === 0) break;
        depth -= 1;
      } else if (ch === "," && depth === 0) break;
    }
    for (const branch of text.slice(start, end).matchAll(CHOICE)) {
      for (const literal of [branch[1] ?? branch[2], branch[3] ?? branch[4]]) {
        if (literal?.trim()) out.push(unescapeLiteral(literal));
      }
    }
  }
  return out;
}
