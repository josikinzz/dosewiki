import { mentionsTerm } from "./term-match.mjs";

const fold = (text) => String(text ?? "").trim().toLowerCase().replace(/\s+/g, " ");

export function acceptedRenderings(target, use) {
  const renderings = [];
  for (const value of [target, ...(use?.variants ?? [])]) {
    const rendering = typeof value === "string" ? value.trim() : "";
    if (rendering && !renderings.includes(rendering)) renderings.push(rendering);
  }
  return renderings;
}

export function carriesRendering(text, target, use, { foldCase = false } = {}) {
  const renderings = acceptedRenderings(target, use);
  if (renderings.length === 0) return true;
  const folded = foldCase ? text.toLowerCase() : null;
  return renderings.some((rendering) => text.includes(rendering) || (folded !== null && folded.includes(rendering.toLowerCase())));
}

export function isExactTerm(source, term) {
  return fold(source) === fold(term);
}

export function termApplies(source, term, use) {
  return use?.labelOnly ? isExactTerm(source, term) : mentionsTerm(source, term);
}

export function glossaryUseOf(row) {
  const variants = Array.isArray(row?.variants)
    ? row.variants.filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim())
    : [];
  const note = typeof row?.usage_note === "string" ? row.usage_note.trim() : "";
  const labelOnly = row?.label_only === true;
  if (variants.length === 0 && !note && !labelOnly) return undefined;
  return { ...(variants.length ? { variants } : {}), ...(labelOnly ? { labelOnly: true } : {}), ...(note ? { note } : {}) };
}

export function glossaryUses(rows) {
  const uses = {};
  for (const row of rows) {
    const use = glossaryUseOf(row);
    if (use) uses[row.term] = use;
  }
  return uses;
}

export function glossaryUsesDigestInput(uses) {
  const entries = Object.entries(uses ?? {})
    .map(([term, use]) => [term, use?.variants ?? [], use?.labelOnly === true, use?.note ?? ""])
    .filter(([, variants, labelOnly, note]) => variants.length > 0 || labelOnly || note)
    .sort(([a], [b]) => a.localeCompare(b));
  return entries.length ? JSON.stringify(entries) : "";
}
