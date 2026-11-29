import { mentionsTerm, termFinder } from "./term-match.mjs";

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

const NO_USES = Object.freeze({});
const matchers = new WeakMap();

export function glossaryMatcher(glossary, uses) {
  const terms = glossary ?? NO_USES;
  const useMap = uses ?? NO_USES;
  let byUses = matchers.get(terms);
  if (!byUses) matchers.set(terms, (byUses = new WeakMap()));
  let matcher = byUses.get(useMap);
  if (matcher) return matcher;
  const order = new Map();
  const exact = new Map();
  const mentioned = [];
  for (const term of Object.keys(terms)) {
    order.set(term, order.size);
    if (useMap[term]?.labelOnly) {
      const key = fold(term);
      exact.set(key, [...(exact.get(key) ?? []), term]);
    } else {
      mentioned.push(term);
    }
  }
  const find = termFinder(mentioned);
  matcher = (source) => {
    const text = String(source ?? "");
    const found = [...find(text), ...(exact.get(fold(text)) ?? [])];
    return found.length > 1 ? found.sort((a, b) => order.get(a) - order.get(b)) : found;
  };
  byUses.set(useMap, matcher);
  return matcher;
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
