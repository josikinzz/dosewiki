const VOWEL = /[aeiou]/;

export const MATCH_CASE_MODES = Object.freeze(["auto", "exact", "any"]);

function inflections(word, exact) {
  const lower = word.toLowerCase();
  const stem = (length) => (exact ? word.slice(0, length) : lower.slice(0, length));
  if (exact && word === word.toUpperCase()) {
    return { stem: word, suffixes: ["", "s"] };
  }
  if (/[ts]ion$/.test(lower)) {
    return { stem: stem(-3), suffixes: ["ion", "ions", "e", "es", "ed", "ing"] };
  }
  if (lower.endsWith("ee")) {
    return { stem: stem(lower.length), suffixes: ["", "s", "d", "ing"] };
  }
  if (lower.endsWith("e")) {
    return { stem: stem(-1), suffixes: ["e", "es", "ed", "ing", "ion", "ions"] };
  }
  if (/[^aeiou]y$/.test(lower)) {
    return { stem: stem(-1), suffixes: ["y", "ies", "ied", "ying"] };
  }
  const suffixes = ["", "s", "es", "ing", "ed", "ion", "ions"];
  const [c1, v, c2] = lower.slice(-3);
  if (lower.length >= 3 && !VOWEL.test(c1) && VOWEL.test(v) && !VOWEL.test(c2) && !"wxy".includes(c2)) {
    suffixes.push(`${c2}ing`, `${c2}ed`);
  }
  return { stem: stem(lower.length), suffixes };
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function tokens(term, exact = false) {
  const parts = term.match(/[A-Za-z0-9]+|[^A-Za-z0-9]+/g) ?? [];
  return parts.map((text, index) => {
    const minimum = index === parts.length - 1 ? 2 : 3;
    return /^[A-Za-z]+$/.test(text) && text.length >= minimum ? { text, ...inflections(text, exact) } : { text, literal: true };
  });
}

const AUTO_EXACT_MAX_LETTERS = 6;

export function termIsExactCase(term, matchCase = "auto") {
  if (matchCase === "exact") return true;
  if (matchCase === "any") return false;
  const letters = term.match(/\p{L}/gu) ?? [];
  return letters.length > 0 && letters.length <= AUTO_EXACT_MAX_LETTERS && !/\p{Ll}|\d/u.test(term);
}

const ROMAN = /^(?=[MDCLXVI]{2,}$)M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/;
const ROUTE_BEFORE = [
  /\d\s*(?:mg|µg|μg|ug|mcg|g|ml|mL|IU|units?)(?:\s*\/\s*(?:kg|ml|mL))?[\s,;()/]*(?:(?:or|and|vs\.?)\s+)?$/,
  /\b(?:IM|SC|SQ|PO|IN)[\s,;()/]*(?:(?:or|and|vs\.?)\s+)?$/,
  /\ban\s+$/,
  /%\s*\(?\s*$/,
  /\b(?:start(?:ed|s)?|plac(?:e|ed|es)|insert(?:ed|s)?|hooked\s+up\s+to)\s+(?:an?\s+|the\s+|my\s+|his\s+|her\s+|their\s+)?$/i,
  /\b(?:oral(?:ly)?|intranasal(?:ly)?|intramuscular(?:ly)?|intravenous(?:ly)?|subcutaneous(?:ly)?|rectal(?:ly)?|sublingual(?:ly)?|insufflated|smoked|vaporized|injected|administered|given|taken|used|dosed|via|by)[\s,;()/]*(?:(?:or|and|vs\.?)\s+)?$/i,
];
const ROUTE_AFTER = [
  /^[\s,;()/]*(?:(?:or|and|vs\.?)\s+)?(?:IM|SC|SQ|PO|IN)\b/,
  /^[\s,;()/-]*(?:(?:or|and|vs\.?)\s+)?(?:inject(?:ion|ions|ed|ing)?|infusions?|bolus|drip|push|administration|administered|routes?|doses?|dosing|dosages?|drug\s+use(?:rs?)?|use(?:rs?)?|lines?|access|catheters?|cannulas?|fluids?|bags?|drips?|tubes?|needles?|formulations?|solutions?)\b/i,
  /^\s*:?\s*\d[\d.,\s\u2013-]*(?:mg|µg|μg|ug|mcg|g|ml|mL|IU|units?|sec|seconds?|min|minutes?|hours?)\b/,
];
const ROUTE_WINDOW = 32;
const SENTENCE_START = /(?:^\s*|[.!?:;]\s+)$/;
const SENTENCE_HEAD = /^\s*:?\s*(?!(?:and|or|of|in|to|under)\b)(?:[a-z]{3,}|\d)/;
const CELL_START = /[(|]\s*$/;
const DOSE_NEAR = /(?<![A-Za-z])(?:mg|µg|μg|ug|mcg|ml|mL)(?![A-Za-z])|\d\s*g\b/;

function inRouteContext(text, start, end) {
  if (!text.slice(0, start).trim() && !text.slice(end).replace(/[\s.:;,]+$/, "")) return true;
  const before = text.slice(Math.max(0, start - ROUTE_WINDOW), start);
  const after = text.slice(end, end + ROUTE_WINDOW);
  if (ROUTE_BEFORE.some((pattern) => pattern.test(before)) || ROUTE_AFTER.some((pattern) => pattern.test(after))) return true;
  if (SENTENCE_START.test(before) && SENTENCE_HEAD.test(after)) return true;
  return CELL_START.test(before) && (DOSE_NEAR.test(before) || DOSE_NEAR.test(after));
}

const NON_PROSE = [
  /\[(?:cite:[^\]\n]*|citation-needed)\]/g,
  /\[\/?[a-z][a-z0-9-]*(?:\s+[a-z-]+="[^"\n]*")*\s*\/?\]/g,
  /\]\((?:[^()\n]|\([^()\n]*\))*\)/g,
  /\{\{[^{}\n]*\}\}/g,
  /<\/?[A-Za-z][^<>\n]*>/g,
  /\b(?:[A-Za-z][A-Za-z0-9+.-]*:\/\/|www\.)\S+/g,
  /\b10\.\d{4,}\/\S+/g,
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
  /`[^`\s]+`/g,
  /(?<![\w./])\/(?:[\w.~-]+\/)*[\w.~-]+\/?/g,
];
const MAYBE_NON_PROSE = /[[{<`@/]|www\./;
const blank = (match) => " ".repeat(match.length);

export function proseOf(text) {
  const value = String(text ?? "");
  if (!MAYBE_NON_PROSE.test(value)) return value;
  return NON_PROSE.reduce((current, pattern) => current.replace(pattern, blank), value);
}

const cache = new Map();

function compiled(term, exact) {
  const key = `${exact ? "E" : "A"}\u0000${term}`;
  let entry = cache.get(key);
  if (!entry) {
    const body = tokens(term, exact)
      .map((token) => {
        if (token.literal) return escape(token.text);
        const alternatives = token.suffixes.filter(Boolean).sort((a, b) => b.length - a.length);
        if (alternatives.length === 0) return escape(token.stem);
        return `${escape(token.stem)}(?:${alternatives.join("|")})${token.suffixes.includes("") ? "?" : ""}`;
      })
      .join("");
    const source = `\\b${body}\\b`;
    entry = {
      test: new RegExp(source, exact ? "" : "i"),
      all: new RegExp(source, exact ? "g" : "gi"),
      roman: exact && ROMAN.test(term),
    };
    cache.set(key, entry);
  }
  return entry;
}

export function termMatcher(term, options = {}) {
  return compiled(term, termIsExactCase(term, options.matchCase)).test;
}

const REAGENT_AFTER = /^(?:['’]s)?[\s-]+(?:reagents?|tests?|test\s+kits?|kits?|solutions?)\b/i;

export function kindMatching(kind) {
  return kind === "reagent-name" ? "reagent" : "";
}

export const REAGENT_NAMES = Object.freeze(["Marquis", "Mecke", "Mandelin", "Simon", "Robadope", "Froehde", "Liebermann", "Ehrlich", "Hofmann", "Folin", "Gallic", "Scott"]);

const REAGENT_TOPIC = /\breagents?\b|\btest(?:ing)?\s+kits?\b/i;
const REAGENT_BEFORE = /\btest(?:s|ed|ing)?\s+(?:it\s+|them\s+|this\s+|samples?\s+)?(?:with|using)\s+(?:(?:a|an|the)\s+)?$/i;
const LABEL_BEFORE = /(?:^|\n|\|)[ \t]*(?:[-*\u2022][ \t]+)?$/;
const LABEL_AFTER = /^(?:['\u2019]s)?[ \t]*(?::|\||\n|$)/;
const REAGENT_NAME = new RegExp(`\\b(?:${REAGENT_NAMES.join("|")})\\b`, "g");
const REAGENT_NAME_ANY_CASE = new RegExp(REAGENT_NAME.source, "gi");
const LIST_GAP = /^(?:['\u2019]s)?[\s,;/|&+()-]*(?:(?:and|or|vs\.?)\s+)?(?:(?:the|a)\s+)?$/i;

function besideAnotherReagent(text, start, end, exact) {
  for (const other of text.matchAll(exact ? REAGENT_NAME : REAGENT_NAME_ANY_CASE)) {
    const otherEnd = other.index + other[0].length;
    if (other.index === start) continue;
    if (otherEnd <= start && LIST_GAP.test(text.slice(otherEnd, start))) return true;
    if (other.index >= end && LIST_GAP.test(text.slice(end, other.index))) return true;
  }
  return false;
}

function inReagentContext(text, start, end, exact) {
  if (!text.slice(0, start).trim() && !text.slice(end).replace(/[\s.:;,]+$/, "")) return true;
  if (REAGENT_AFTER.test(text.slice(end, end + ROUTE_WINDOW))) return true;
  if (REAGENT_TOPIC.test(text)) return true;
  const before = text.slice(Math.max(0, start - ROUTE_WINDOW), start);
  if (REAGENT_BEFORE.test(before)) return true;
  if (LABEL_BEFORE.test(before) && LABEL_AFTER.test(text.slice(end, end + ROUTE_WINDOW))) return true;
  return besideAnotherReagent(text, start, end, exact);
}

function spansInProse(prose, term, options = {}) {
  const exact = termIsExactCase(term, options.matchCase);
  const entry = compiled(term, exact);
  if (!entry.test.test(prose)) return [];
  const reagent = kindMatching(options.kind) === "reagent";
  const spans = [];
  entry.all.lastIndex = 0;
  for (const match of prose.matchAll(entry.all)) {
    const start = match.index;
    const end = start + match[0].length;
    if (entry.roman && !inRouteContext(prose, start, end)) continue;
    if (reagent && !inReagentContext(prose, start, end, exact)) continue;
    spans.push([start, end]);
  }
  return spans;
}

export function termSpans(text, term, options = {}) {
  return spansInProse(proseOf(text), term, options);
}

export function findTerm(text, term, options = {}) {
  const [span] = termSpans(text, term, options);
  if (!span) return null;
  const value = String(text ?? "");
  return { index: span[0], text: value.slice(span[0], span[1]) };
}

export function mentionsTerm(text, term, options = {}) {
  return termSpans(text, term, options).length > 0;
}

export function termFragments(term) {
  const fragments = [];
  let current = "";
  for (const token of tokens(term)) {
    if (token.literal) {
      current += token.text;
      continue;
    }
    current += token.stem;
    fragments.push(current);
    current = "";
  }
  if (current) fragments.push(current);
  return fragments;
}

const fold = (text) => String(text ?? "").trim().toLowerCase().replace(/\s+/g, " ");

export function kindScope(kind) {
  const value = String(kind ?? "");
  if (value === "replication") return "replication";
  if (value === "frequency" || value === "route" || value === "section-heading" || value.startsWith("enum:")) return "article-effect";
  return "any";
}

const suppresses = (longer, shorter) => longer.scope === "any" || longer.scope === shorter.scope;

function coveredByLonger(span, entry, found) {
  const length = span[1] - span[0];
  return found.some((other) => other !== entry && suppresses(other, entry)
    && other.spans.some((wider) => wider[1] - wider[0] > length && wider[0] <= span[0] && span[1] <= wider[1]));
}

function longestSpans(found) {
  if (found.length < 2) return found.map(({ item }) => item);
  return found.filter((entry) => entry.spans.some((span) => !coveredByLonger(span, entry, found))).map(({ item }) => item);
}

const ALNUM_RUN = /[A-Za-z0-9]+/g;
const KEY_LENGTH = 3;
const NO_OPTIONS = Object.freeze({});

export function termFinder(items, termOf = (item) => item, optionsOf = () => NO_OPTIONS) {
  const byKey = new Map();
  const always = [];
  items.forEach((item, index) => {
    const anchor = tokens(termOf(item)).find((token) => /[A-Za-z0-9]/.test(token.text));
    const key = anchor ? (anchor.literal ? anchor.text : anchor.stem).toLowerCase().slice(0, KEY_LENGTH) : "";
    if (!key) {
      always.push(index);
      return;
    }
    const list = byKey.get(key);
    if (list) list.push(index);
    else byKey.set(key, [index]);
  });
  return (source) => {
    const text = String(source ?? "");
    const prose = proseOf(text);
    const candidates = new Set(always);
    for (const [run] of prose.matchAll(ALNUM_RUN)) {
      const lower = run.toLowerCase();
      for (let length = 1; length <= Math.min(KEY_LENGTH, lower.length); length += 1) {
        for (const index of byKey.get(lower.slice(0, length)) ?? []) candidates.add(index);
      }
    }
    const found = [];
    for (const index of [...candidates].sort((a, b) => a - b)) {
      const item = items[index];
      const term = termOf(item);
      const options = optionsOf(item) ?? NO_OPTIONS;
      const scope = kindScope(options.kind);
      if (options.labelOnly) {
        if (fold(text) === fold(term)) found.push({ item, scope, spans: [[0, text.length]] });
        continue;
      }
      const spans = spansInProse(prose, term, options);
      if (spans.length > 0) found.push({ item, scope, spans });
    }
    return longestSpans(found);
  };
}
