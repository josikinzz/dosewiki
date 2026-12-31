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

const NON_PROSE_CITE = /\[(?:cite:[^\]\n]*|citation-needed)\]/g;
const NON_PROSE_SHORTCODE = /\[\/?[a-z][a-z0-9-]*(?:\s+[a-z-]+="[^"\n]*")*\s*\/?\]/g;
const NON_PROSE_LINK = /\]\((?:[^()\n]|\([^()\n]*\))*\)/g;
const NON_PROSE_PLACEHOLDER = /\{\{[^{}\n]*\}\}/g;
const NON_PROSE_TAG = /<\/?[A-Za-z][^<>\n]*>/g;
const NON_PROSE_URL = /\b(?:[A-Za-z][A-Za-z0-9+.-]*:\/\/|www\.)\S+/g;
const NON_PROSE_DOI = /\b10\.\d{4,}\/\S+/g;
const NON_PROSE_EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const NON_PROSE_CODE = /`[^`\s]+`/g;
export const SOCIAL_TOKEN = /(?<![\w@])(?:r\/\w+|u\/[\w-]+|@[\w.-]*[\w-])/g;
const NON_PROSE_PATH = /(?<![\w./])\/(?:[\w.~-]+\/)*[\w.~-]+\/?/g;
const MAYBE_NON_PROSE = /[[{<`@/]|www\./;
const blank = (match) => " ".repeat(match.length);

export function proseOf(text) {
  const value = String(text ?? "");
  if (!MAYBE_NON_PROSE.test(value)) return value;
  let current = value;
  if (current.includes("[cit")) current = current.replace(NON_PROSE_CITE, blank);
  if (current.includes("[")) current = current.replace(NON_PROSE_SHORTCODE, blank);
  if (current.includes("](")) current = current.replace(NON_PROSE_LINK, blank);
  if (current.includes("{{")) current = current.replace(NON_PROSE_PLACEHOLDER, blank);
  if (current.includes("<")) current = current.replace(NON_PROSE_TAG, blank);
  if (current.includes("://") || current.includes("www.")) current = current.replace(NON_PROSE_URL, blank);
  if (current.includes("10.") && current.includes("/")) current = current.replace(NON_PROSE_DOI, blank);
  if (current.includes("@")) current = current.replace(NON_PROSE_EMAIL, blank);
  if (current.includes("`")) current = current.replace(NON_PROSE_CODE, blank);
  if (current.includes("/") || current.includes("@")) current = current.replace(SOCIAL_TOKEN, blank);
  if (current.includes("/")) current = current.replace(NON_PROSE_PATH, blank);
  return current;
}

const cache = new Map();

function compiled(term, exact, parsedTokens = null) {
  const key = `${exact ? "E" : "A"}\u0000${term}`;
  let entry = cache.get(key);
  if (!entry) {
    const body = (parsedTokens ?? tokens(term, exact))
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

class ProseRegExp extends RegExp {
  exec(text) {
    return super.exec(proseOf(text));
  }
}

export function termMatcher(term, options = {}) {
  return new ProseRegExp(compiled(term, termIsExactCase(term, options.matchCase)).test);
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

function regexSpans(prose, entry, exact, reagent) {
  if (!entry.test.test(prose)) return [];
  const spans = [];
  entry.all.lastIndex = 0;
  let match;
  while ((match = entry.all.exec(prose)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    if (end === start) entry.all.lastIndex += 1;
    if (entry.roman && !inRouteContext(prose, start, end)) continue;
    if (reagent && !inReagentContext(prose, start, end, exact)) continue;
    spans.push([start, end]);
  }
  return spans;
}

function spansInProse(prose, term, options = {}) {
  const exact = termIsExactCase(term, options.matchCase);
  return regexSpans(prose, compiled(term, exact), exact, kindMatching(options.kind) === "reagent");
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

function spanCoveredBy(spans, start, end, length) {
  let low = 0;
  let high = spans.length - 1;
  let idx = -1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (spans[mid][0] <= start) {
      idx = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  if (idx < 0) return false;
  const wider = spans[idx];
  if (end <= wider[1] && wider[1] - wider[0] > length) return true;
  if (length === 0 && idx > 0) {
    const prev = spans[idx - 1];
    return end <= prev[1] && prev[1] - prev[0] > 0;
  }
  return false;
}

function coveredByLonger(span, entry, found, maxLengths) {
  const start = span[0];
  const end = span[1];
  const length = end - start;
  for (let i = 0; i < found.length; i += 1) {
    if (maxLengths[i] <= length) continue;
    const other = found[i];
    if (other !== entry && suppresses(other, entry) && spanCoveredBy(other.spans, start, end, length)) return true;
  }
  return false;
}

function longestSpans(found) {
  if (found.length < 2) return found.map(({ item }) => item);
  const maxLengths = new Int32Array(found.length);
  for (let i = 0; i < found.length; i += 1) {
    let max = 0;
    const spans = found[i].spans;
    for (let j = 0; j < spans.length; j += 1) {
      const length = spans[j][1] - spans[j][0];
      if (length > max) max = length;
    }
    maxLengths[i] = max;
  }
  const kept = [];
  for (let i = 0; i < found.length; i += 1) {
    const entry = found[i];
    const spans = entry.spans;
    for (let j = 0; j < spans.length; j += 1) {
      if (!coveredByLonger(spans[j], entry, found, maxLengths)) {
        kept.push(entry.item);
        break;
      }
    }
  }
  return kept;
}

const NO_OPTIONS = Object.freeze({});
const IS_ALNUM = new Uint8Array(128);
for (let code = 48; code <= 57; code += 1) IS_ALNUM[code] = 1;
for (let code = 65; code <= 90; code += 1) IS_ALNUM[code] = 1;
for (let code = 97; code <= 122; code += 1) IS_ALNUM[code] = 1;

const ALNUM_TOKEN = /[A-Za-z0-9]/;
const SINGLE_ALNUM_WORD = /^[A-Za-z0-9]+$/;
const UNDERSCORE = 95;
const FNV_OFFSET = 2166136261;
const FNV_PRIME = 16777619;
const MAX_BLOOM_WORDS = 16384; // 64 KB = 524,288 bits
const MIN_BLOOM_WORDS = 128; // 512 B = 4,096 bits

function hashAsciiLower(value) {
  let hash = FNV_OFFSET;
  for (let i = 0; i < value.length; i += 1) {
    hash = Math.imul(hash ^ (value.charCodeAt(i) | 32), FNV_PRIME);
  }
  return hash >>> 0;
}

function tokenForms(token, lower) {
  if (token.literal) return [lower ? token.text.toLowerCase() : token.text];
  const stem = lower ? token.stem.toLowerCase() : token.stem;
  return token.suffixes.map((suffix) => `${stem}${lower ? suffix.toLowerCase() : suffix}`);
}

function anchorToken(alnumTokens) {
  let best = alnumTokens[0];
  let bestLength = best.literal ? best.text.length : best.stem.length;
  for (let i = 1; i < alnumTokens.length; i += 1) {
    const candidate = alnumTokens[i];
    const length = candidate.literal ? candidate.text.length : candidate.stem.length;
    if (length > bestLength) {
      best = candidate;
      bestLength = length;
    }
  }
  return best;
}

export function termFinder(items, termOf = (item) => item, optionsOf = () => NO_OPTIONS) {
  const count = items.length;
  if (count === 0) return () => [];

  const byWord = new Map();
  const always = [];
  const byLabel = new Map();

  for (let index = 0; index < count; index += 1) {
    const item = items[index];
    const term = termOf(item);
    const options = optionsOf(item) ?? NO_OPTIONS;
    const scope = kindScope(options.kind);
    if (options.labelOnly) {
      const key = fold(term);
      const list = byLabel.get(key);
      if (list) list.push({ index, item, scope });
      else byLabel.set(key, [{ index, item, scope }]);
      continue;
    }

    const exact = termIsExactCase(term, options.matchCase);
    const parsed = tokens(term, exact);
    const reagent = kindMatching(options.kind) === "reagent";
    const singleWord = parsed.length === 1 && SINGLE_ALNUM_WORD.test(parsed[0].text);
    const entry = singleWord
      ? {
          index,
          item,
          scope,
          exact,
          reagent,
          roman: exact && ROMAN.test(term),
          singleWord: true,
          exactForms: exact ? new Set(tokenForms(parsed[0], false)) : null,
          compiled: null,
        }
      : {
          index,
          item,
          scope,
          exact,
          reagent,
          roman: false,
          singleWord: false,
          exactForms: null,
          compiled: compiled(term, exact, parsed),
        };

    const alnumTokens = parsed.filter((token) => ALNUM_TOKEN.test(token.text));
    if (alnumTokens.length === 0) {
      always.push(entry);
      continue;
    }
    const forms = new Set(tokenForms(anchorToken(alnumTokens), true));
    for (const form of forms) {
      const list = byWord.get(form);
      if (list) list.push(entry);
      else byWord.set(form, [entry]);
    }
  }

  const hasLabels = byLabel.size > 0;
  const hasWords = byWord.size > 0;
  let bloom = null;
  let bloomMask = 0;
  if (hasWords) {
    const words = Math.min(MAX_BLOOM_WORDS, Math.max(MIN_BLOOM_WORDS, 1 << (Math.ceil(Math.log2(byWord.size)) + 1)));
    bloom = new Uint32Array(words);
    bloomMask = (words << 5) - 1;
    for (const form of byWord.keys()) {
      const bit = hashAsciiLower(form) & bloomMask;
      bloom[bit >>> 5] |= 1 << (bit & 31);
    }
  }

  const seen = new Int32Array(count);
  const hitSlot = new Int32Array(count);
  let stamp = 0;
  const multiBuf = [];

  return (source) => {
    const text = String(source ?? "");
    const prose = proseOf(text);
    stamp += 1;
    if (stamp >= 0x7fffffff) {
      seen.fill(0);
      stamp = 1;
    }
    multiBuf.length = 0;
    const found = [];

    for (let i = 0; i < always.length; i += 1) {
      const entry = always[i];
      seen[entry.index] = stamp;
      multiBuf.push(entry);
    }

    if (hasLabels && prose === text) {
      const labelHits = byLabel.get(fold(text));
      if (labelHits) {
        for (let i = 0; i < labelHits.length; i += 1) {
          const hit = labelHits[i];
          found.push({ index: hit.index, item: hit.item, scope: hit.scope, spans: [[0, text.length]] });
        }
      }
    }

    if (hasWords) {
      const length = prose.length;
      let pos = 0;
      while (pos < length) {
        let code = prose.charCodeAt(pos);
        if (code >= 128 || !IS_ALNUM[code]) {
          pos += 1;
          continue;
        }
        const start = pos;
        let hash = Math.imul(FNV_OFFSET ^ (code | 32), FNV_PRIME);
        pos += 1;
        while (pos < length) {
          code = prose.charCodeAt(pos);
          if (code >= 128 || !IS_ALNUM[code]) break;
          hash = Math.imul(hash ^ (code | 32), FNV_PRIME);
          pos += 1;
        }
        const bit = hash & bloomMask;
        if ((bloom[bit >>> 5] & (1 << (bit & 31))) === 0) continue;
        const end = pos;
        const raw = prose.slice(start, end);
        const list = byWord.get(raw.toLowerCase());
        if (!list) continue;
        for (let i = 0; i < list.length; i += 1) {
          const entry = list[i];
          if (entry.singleWord) {
            if ((start > 0 && prose.charCodeAt(start - 1) === UNDERSCORE) || (end < length && prose.charCodeAt(end) === UNDERSCORE)) continue;
            if (entry.exactForms && !entry.exactForms.has(raw)) continue;
            if (entry.roman && !inRouteContext(prose, start, end)) continue;
            if (entry.reagent && !inReagentContext(prose, start, end, entry.exact)) continue;
            if (seen[entry.index] !== stamp) {
              seen[entry.index] = stamp;
              hitSlot[entry.index] = found.length;
              found.push({ index: entry.index, item: entry.item, scope: entry.scope, spans: [[start, end]] });
            } else {
              found[hitSlot[entry.index]].spans.push([start, end]);
            }
          } else if (seen[entry.index] !== stamp) {
            seen[entry.index] = stamp;
            multiBuf.push(entry);
          }
        }
      }
    }

    for (let i = 0; i < multiBuf.length; i += 1) {
      const entry = multiBuf[i];
      const spans = regexSpans(prose, entry.compiled, entry.exact, entry.reagent);
      if (spans.length > 0) found.push({ index: entry.index, item: entry.item, scope: entry.scope, spans });
    }

    if (found.length > 1) found.sort((a, b) => a.index - b.index);
    return longestSpans(found);
  };
}
