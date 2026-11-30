import { MATCH_CASE_MODES, mentionsTerm, termFinder } from "./term-match.mjs";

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

export function matchCaseOf(value) {
  return MATCH_CASE_MODES.includes(value) ? value : "auto";
}

export function termApplies(source, term, use, kind) {
  return use?.labelOnly ? isExactTerm(source, term) : mentionsTerm(source, term, { matchCase: use?.matchCase, kind });
}

const NO_USES = Object.freeze({});
const NO_KINDS = Object.freeze({});
const matchers = new WeakMap();

export function glossaryMatcher(glossary, uses, kinds) {
  const terms = glossary ?? NO_USES;
  const useMap = uses ?? NO_USES;
  const kindMap = kinds ?? NO_KINDS;
  let byUses = matchers.get(terms);
  if (!byUses) matchers.set(terms, (byUses = new WeakMap()));
  let byKinds = byUses.get(useMap);
  if (!byKinds) byUses.set(useMap, (byKinds = new WeakMap()));
  let matcher = byKinds.get(kindMap);
  if (matcher) return matcher;
  const options = (term) => ({ labelOnly: useMap[term]?.labelOnly === true, matchCase: useMap[term]?.matchCase, kind: kindMap[term] });
  matcher = termFinder(Object.keys(terms), (term) => term, options);
  byKinds.set(kindMap, matcher);
  return matcher;
}

export function glossaryUseOf(row) {
  const variants = Array.isArray(row?.variants)
    ? row.variants.filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim())
    : [];
  const note = typeof row?.usage_note === "string" ? row.usage_note.trim() : "";
  const labelOnly = row?.label_only === true;
  const matchCase = matchCaseOf(row?.match_case);
  if (variants.length === 0 && !note && !labelOnly && matchCase === "auto") return undefined;
  return {
    ...(variants.length ? { variants } : {}),
    ...(labelOnly ? { labelOnly: true } : {}),
    ...(note ? { note } : {}),
    ...(matchCase !== "auto" ? { matchCase } : {}),
  };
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
