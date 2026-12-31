import { MATCH_CASE_MODES, mentionsTerm, proseOf, termFinder, termIsExactCase } from "./term-match.mjs";

const fold = (text) => String(text ?? "").trim().toLowerCase().replace(/\s+/g, " ");

export function acceptedRenderings(target, use) {
  const renderings = [];
  for (const value of [target, ...(use?.variants ?? [])]) {
    const rendering = typeof value === "string" ? value.trim() : "";
    if (rendering && !renderings.includes(rendering)) renderings.push(rendering);
  }
  return renderings;
}

const RUSSIAN_ENDINGS = ["ый", "ий", "ой", "ая", "яя", "ое", "ее", "ые", "ие", "а", "я", "о", "е", "ы", "и", "ь", "й"];
const RUSSIAN_CASE_ENDINGS = [
  "ами", "ями", "ого", "его", "ому", "ему", "ыми", "ими",
  "ой", "ей", "ом", "ем", "ам", "ям", "ах", "ях", "ов", "ев", "ью", "ая", "яя", "ое", "ее", "ые", "ие", "ый", "ий", "ую", "юю", "ых", "их", "ым", "им",
  "а", "я", "о", "е", "ы", "и", "у", "ю", "ь", "й",
];
const RUSSIAN_IE_NOUN_ENDINGS = ["иями", "иям", "иях", "ием", "ия", "ию", "ии", "ий"];
const RUSSIAN_MIN_STEM = 3;
const CYRILLIC_TAIL = /\p{Script=Cyrillic}+$/u;
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const withoutYo = (value) => value.replace(/ё/g, "е").replace(/Ё/g, "Е");

function caseClass(character, foldCase) {
  if (!foldCase || !/\p{Script=Cyrillic}/u.test(character)) return escapeRegExp(character);
  const lower = character.toLowerCase();
  const upper = character.toUpperCase();
  return lower === upper ? character : `[${lower}${upper}]`;
}

const literal = (text, foldCase, foldFirst = foldCase) => Array.from(text, (character, index) => caseClass(character, index === 0 ? foldFirst : foldCase)).join("");

function russianWordPattern(word, foldCase, foldFirst) {
  const tail = CYRILLIC_TAIL.exec(word)?.[0] ?? "";
  if (tail.length < RUSSIAN_MIN_STEM + 1) return literal(word, foldCase, foldFirst);
  const ending = RUSSIAN_ENDINGS.find((candidate) => tail.endsWith(candidate) && tail.length - candidate.length >= RUSSIAN_MIN_STEM) ?? "";
  const forms = ending === "ие" ? [...RUSSIAN_IE_NOUN_ENDINGS, ...RUSSIAN_CASE_ENDINGS] : RUSSIAN_CASE_ENDINGS;
  const endings = forms.map((candidate) => literal(candidate, foldCase)).join("|");
  return `${literal(word.slice(0, word.length - ending.length), foldCase, foldFirst)}(?:${endings})?`;
}

const russianPatterns = new Map();

function russianRendering(rendering, foldCase) {
  const key = `${foldCase ? 1 : 0}\u0000${rendering}`;
  let pattern = russianPatterns.get(key);
  if (!pattern) {
    const words = withoutYo(rendering).split(/\s+/).filter(Boolean);
    const body = words.map((word, index) => russianWordPattern(word, foldCase, foldCase || index === 0)).join("[\\s\\u00a0]+");
    pattern = new RegExp(`(?<![\\p{L}\\p{N}])${body}(?!\\p{L})`, "u");
    russianPatterns.set(key, pattern);
  }
  return pattern;
}

function declined(base, endings) {
  return (rendering, foldCase) => {
    const body = rendering.split(/\s+/).map((word) => {
      if (!/^\p{Script=Latin}+$/u.test(word) || termIsExactCase(word)) return escapeRegExp(word);
      const stem = word.replace(base, "");
      if (stem.length < 3) return escapeRegExp(word);
      return escapeRegExp(stem) + "(?:" + endings + ")" + (stem === word ? "?" : "");
    }).join("\\s+");
    return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, foldCase ? "iu" : "u");
  };
}

function arabicRendering(rendering) {
  const body = rendering.split(/\s+/).map((word) => {
    if (!/^\p{Script=Arabic}+$/u.test(word)) return escapeRegExp(word);
    return "(?:[وف]?(?:[بكل]?ال|لل|[بكل]?))" + word.replace(/^ال/, "");
  }).join("\\s+");
  return new RegExp(`(?<!\\p{L})${body}(?!\\p{L})`, "u");
}

const INFLECTED_RENDERINGS = Object.freeze({
  ru: russianRendering,
  ar: arabicRendering,
  cs: declined(/(?:ení|ání|ý|á|é|a|e|í|y|o)$/iu, "ení|ání|ením|áním|eních|áních|ého|ému|ými|ých|ým|ém|ou|ami|ách|ům|em|ů|a|e|ě|i|í|o|u|y|ý|á|é"),
  pl: declined(/(?:ie|ia|a|y|i|e|o)$/iu, "iego|ego|emu|ymi|imi|ych|ich|ami|ach|ów|om|em|ie|ia|iu|iem|iów|ii|ią|ię|ym|im|ej|a|ą|ę|e|i|o|u|y"),
  de: declined(/e$/iu, "e|en|em|er|es|s|n"),
  es: declined(/[ao]$/iu, "a|o|as|os|es|s"),
  fr: declined(/e$/iu, "e|es|s|x"),
  pt: declined(/[ao]$/iu, "a|o|as|os|es|s"),
  nl: declined(/e$/iu, "e|en|s"),
});

export function inflectsRenderings(locale) {
  return Object.hasOwn(INFLECTED_RENDERINGS, locale ?? "");
}

export function carriesRendering(text, target, use, { foldCase = !termIsExactCase(target ?? "", use?.matchCase), locale = null } = {}) {
  const renderings = acceptedRenderings(target, use);
  if (renderings.length === 0) return true;
  if (inflectsRenderings(locale) && locale !== "ru") {
    return renderings.some((rendering) => INFLECTED_RENDERINGS[locale](rendering, foldCase).test(text));
  }
  const folded = foldCase ? text.toLowerCase() : null;
  if (renderings.some((rendering) => text.includes(rendering) || (folded !== null && folded.includes(rendering.toLowerCase())))) return true;
  if (!inflectsRenderings(locale)) return false;
  const inflected = INFLECTED_RENDERINGS[locale];
  const plain = withoutYo(text);
  return renderings.some((rendering) => inflected(rendering, foldCase).test(plain));
}

export function isExactTerm(source, term) {
  return fold(source) === fold(term);
}

export function matchCaseOf(value) {
  return MATCH_CASE_MODES.includes(value) ? value : "auto";
}

export function termApplies(source, term, use, kind) {
  return use?.labelOnly ? proseOf(source) === source && isExactTerm(source, term) : mentionsTerm(source, term, { matchCase: use?.matchCase, kind });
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
