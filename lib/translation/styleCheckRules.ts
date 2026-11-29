import { checkDates, repairDates } from "../../scripts/translation/dates.mjs";
import { compareNumbers } from "../../scripts/translation/validate.mjs";
import { STYLE_CHECK_WILDCARD, type StyleCheck } from "./styleChecks";

export type CheckHit = { found: string[]; message: string; fixed?: string };

const IDEOGRAPH = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/u;
const CJK_CLOSERS = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff”’）》」』】]/u;
const PROTECTED = /\[\/?[a-z][a-z-]*(?:\s+[a-z-]+="[^"]*")*\]|\[cite:[^\]]+\]|\[citation-needed\]|\{\{\s*[A-Za-z0-9_]+\s*\}\}|\]\([^)\s]+(?:\s+"[^"]*")?\)|https?:\/\/[^\s)）]+|`[^`\n]*`|<[^>\n]+>|\*\*|__/g;
const MASK = "\u0001";

export function maskProtected(text: string): string {
  return text.replace(PROTECTED, (token) => MASK.repeat(token.length));
}

const isIdeograph = (char: string | undefined) => Boolean(char && IDEOGRAPH.test(char));

function neighbour(text: string, index: number, step: -1 | 1): string | undefined {
  for (let at = index + step; at >= 0 && at < text.length; at += step) {
    const char = text[at];
    if (char !== " " && char !== "\u00a0") return char;
  }
  return undefined;
}

function spliceAll(text: string, edits: Array<{ start: number; end: number; replace: string }>): string {
  let out = "";
  let at = 0;
  for (const edit of [...edits].sort((a, b) => a.start - b.start)) {
    if (edit.start < at) continue;
    out += text.slice(at, edit.start) + edit.replace;
    at = edit.end;
  }
  return out + text.slice(at);
}

const FULLWIDTH: Record<string, string> = { ",": "，", ";": "；", ":": "：", "?": "？", "!": "！", ".": "。", "(": "（", ")": "）" };

function fullwidthPunctuation(target: string, masked: string): CheckHit | null {
  const edits: Array<{ start: number; end: number; replace: string }> = [];
  const found: string[] = [];
  let quoteOpen = true;
  for (let index = 0; index < masked.length; index += 1) {
    const char = masked[index];
    if (char === '"') {
      const before = neighbour(masked, index, -1), after = neighbour(masked, index, 1);
      if (isIdeograph(before) || isIdeograph(after)) {
        edits.push({ start: index, end: index + 1, replace: quoteOpen ? "“" : "”" });
        found.push('"');
      }
      quoteOpen = !quoteOpen;
      continue;
    }
    if (!",;:?!.".includes(char)) continue;
    const before = masked[index - 1];
    const prior = neighbour(masked, index, -1);
    const next = neighbour(masked, index, 1);
    const after = masked[index + 1];
    if (char === ".") {
      if (!prior || before !== prior || !isIdeograph(prior)) continue;
      if (after !== undefined && !/[\s\u3400-\u9fff]/u.test(after)) continue;
    } else if (!(prior && CJK_CLOSERS.test(prior)) && !isIdeograph(next)) continue;
    if (char === ":" && after === "/") continue;
    if ((char === ":" || char === ";") && /^[-',]?[()DPpOo3|/\\]/.test(masked.slice(index + 1, index + 3))) continue;
    let start = index, end = index + 1;
    while (start > 0 && masked[start - 1] === " ") start -= 1;
    while (end < masked.length && masked[end] === " ") end += 1;
    edits.push({ start, end, replace: FULLWIDTH[char] });
    found.push(char);
  }
  if (!edits.length) return null;
  return { found: [...new Set(found)], message: `Half-width ${[...new Set(found)].join(" ")} in Chinese text`, fixed: spliceAll(target, edits) };
}

function fullwidthBrackets(target: string, masked: string): CheckHit | null {
  const edits: Array<{ start: number; end: number; replace: string }> = [];
  const stack: number[] = [];
  const pairs: Array<[number, number]> = [];
  for (let index = 0; index < masked.length; index += 1) {
    if (masked[index] === "(") stack.push(index);
    else if (masked[index] === ")" && stack.length) pairs.push([stack.pop()!, index]);
  }
  for (const [open, close] of pairs) {
    const inside = masked.slice(open + 1, close);
    if (/[A-Za-z0-9\-§.()]/.test(masked[open - 1] ?? "") || /[A-Za-z0-9\-()]/.test(masked[close + 1] ?? "")) continue;
    const outside = isIdeograph(neighbour(masked, open, -1)) || isIdeograph(neighbour(masked, close, 1));
    if (!outside && !IDEOGRAPH.test(inside)) continue;
    if (/^\s*[\d.,]+\s*$/.test(inside) && !outside) continue;
    let start = open, end = close + 1;
    while (start > 0 && masked[start - 1] === " ") start -= 1;
    while (end < masked.length && masked[end] === " ") end += 1;
    const leading = target.slice(open + 1, close).trim();
    edits.push({ start, end, replace: `（${leading}）` });
  }
  if (!edits.length) return null;
  return { found: ["( )"], message: `Half-width brackets in Chinese text (${edits.length})`, fixed: spliceAll(target, edits) };
}

const UNITS = ["mg", "g", "kg", "µg", "μg", "ug", "mcg", "ng", "pg", "mL", "ml", "µL", "μL", "L", "dL", "mmol", "µmol", "μmol", "nmol", "mol", "mM", "µM", "μM", "nM", "pM", "Hz", "kHz", "nm", "µm", "μm", "mm", "cm", "km", "ms", "min", "h", "hr", "hrs", "kDa", "Da", "IU", "mmHg", "kcal", "°C", "°F"];
const UNIT_PATTERN = UNITS.slice().sort((a, b) => b.length - a.length).map((unit) => unit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
const UNIT_TIGHT = new RegExp(`(?<![A-Za-z\\d.\\-+/_])(\\d+(?:\\.\\d+)?)(\\u3000| {2,})?(${UNIT_PATTERN})(?![A-Za-z\\d])`, "gu");

function unitSpacing(target: string, masked: string): CheckHit | null {
  const edits: Array<{ start: number; end: number; replace: string }> = [];
  const found: string[] = [];
  for (const match of masked.matchAll(UNIT_TIGHT)) {
    const [whole, number, , unit] = match;
    edits.push({ start: match.index!, end: match.index! + whole.length, replace: `${number} ${unit}` });
    found.push(target.slice(match.index!, match.index! + whole.length));
  }
  if (!edits.length) return null;
  return { found, message: `No single half-width space before the unit: ${found.slice(0, 5).join(", ")}`, fixed: spliceAll(target, edits) };
}

function percentTight(target: string, masked: string): CheckHit | null {
  const edits: Array<{ start: number; end: number; replace: string }> = [];
  const found: string[] = [];
  for (const match of masked.matchAll(/(\d)[ \u00a0\u3000]+([%％])/gu)) {
    edits.push({ start: match.index!, end: match.index! + match[0].length, replace: `${match[1]}${match[2]}` });
    found.push(target.slice(match.index!, match.index! + match[0].length));
  }
  if (!edits.length) return null;
  return { found, message: `A space before the percent sign: ${found.slice(0, 5).join(", ")}`, fixed: spliceAll(target, edits) };
}

const RANGE = /(?<![\d\-–.,/:A-Za-z])(\d+(?:\.\d+)?)(\s*[-‐‑−]\s*|\s+–\s*|\s*–\s+)(\d+(?:\.\d+)?)(?![\d\-–.,/:A-Za-z])/gu;

function rangeDash(target: string, masked: string): CheckHit | null {
  const edits: Array<{ start: number; end: number; replace: string }> = [];
  const found: string[] = [];
  for (const match of masked.matchAll(RANGE)) {
    const [whole, low, , high] = match;
    if (/^\d{4}$/.test(low) && /^\d{1,2}$/.test(high) && !/\s/.test(whole)) continue;
    if (Number(low) >= Number(high)) continue;
    if (/(?:§|L\.|No\.|Nr\.|n\.º|nº|N°|Art\.|第)\s*$/u.test(masked.slice(Math.max(0, match.index! - 6), match.index!))) continue;
    if (/^\s*[条号款项]/u.test(masked.slice(match.index! + whole.length))) continue;
    edits.push({ start: match.index!, end: match.index! + whole.length, replace: `${low}–${high}` });
    found.push(target.slice(match.index!, match.index! + whole.length));
  }
  if (!edits.length) return null;
  return { found, message: `A range written without the en dash: ${found.slice(0, 5).join(", ")}`, fixed: spliceAll(target, edits) };
}

const MONTH_NAME = /\b(?:jan(?:uary|vier|uar)?|feb(?:ruary|ruar)?|f[ée]vrier|febrero|mar(?:ch|s|zo|z)?|m[äa]rz|apr(?:il)?|avril|abril|may|mai|mayo|jun(?:e|i|io)?|juin|jul(?:y|i|io)?|juillet|aug(?:ust)?|ao[uû]t|agosto|sep(?:t|tember|tembre|tiembre)?|oct(?:ober|obre|ubre)?|okt(?:ober)?|nov(?:ember|embre|iembre)?|dec(?:ember)?|d[ée]cembre|diciembre|dez(?:ember)?)\b/i;
const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  eleventh: 11, twelfth: 12, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20,
  twice: 2, once: 1, single: 1, double: 2, half: 2, dozen: 12, couple: 2, both: 2, pair: 2, hundred: 100,
};
const SCALE = /\b(?:thousand|million|billion|trillion|lakh|crore)s?\b|\d[.,]?\d*\s*[kKmMbB]\b/;
const DIGIT_RUN = /\d+/g;

function digitRuns(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  const plain = text.replace(/\[cite:[^\]]+\]|https?:\/\/\S+|\]\([^)\s]+\)/g, " ").replace(/[\uff10-\uff19]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0));
  for (const run of plain.match(DIGIT_RUN) ?? []) {
    const value = run.replace(/^0+(?=\d)/, "");
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

function numbersKept(source: string, target: string): CheckHit | null {
  if (SCALE.test(source)) return null;
  const want = digitRuns(source);
  const spoken = new Set<number>();
  for (const word of source.toLowerCase().match(/[a-z]+/g) ?? []) if (word in NUMBER_WORDS) spoken.add(NUMBER_WORDS[word]);
  const months = MONTH_NAME.test(source);
  for (const [, century, decade] of source.matchAll(/\b(\d\d)(\d0)s\b/g)) {
    spoken.add(Number(century) + 1);
    spoken.add(Number(decade));
  }
  const have = digitRuns(target.replace(/(?<![:\d])5-(?=羟色胺)/gu, " "));
  const added: string[] = [];
  for (const [value] of have) {
    const number = Number(value);
    const asMonth = number >= 1 && number <= 12 && new RegExp(`(?<!\\d)${value}\\s*月`, "u").test(target);
    if (want.has(value) || spoken.has(number) || asMonth || (months && number >= 1 && number <= 12)) continue;
    added.push(value);
  }
  const { dropped } = compareNumbers(source, target);
  if (!dropped.length && !added.length) return null;
  const parts = [
    ...(dropped.length ? [`missing from the translation: ${dropped.join(", ")}`] : []),
    ...(added.length ? [`not in the English: ${added.join(", ")}`] : []),
  ];
  return { found: [...dropped, ...added], message: `Numbers ${parts.join("; ")}` };
}

function dateFormat(source: string, target: string, locale: string): CheckHit | null {
  const { impossible, mismatched, stray, miscounted } = checkDates({ source, target, locale });
  if (!impossible.length && !mismatched.length && !stray.length && !miscounted.length) return null;
  const parts = [
    ...(impossible.length ? [`cannot be right: ${impossible.slice(0, 5).join(", ")}`] : []),
    ...(mismatched.length ? [`does not match the English: ${mismatched.slice(0, 5).join(", ")}`] : []),
    ...(stray.length ? [`has a doubled year, month or day word: ${stray.slice(0, 5).join(", ")}`] : []),
    ...(miscounted.length ? [`appears a different number of times than in the English: ${miscounted.slice(0, 5).join(", ")}`] : []),
  ];
  const { target: fixed } = repairDates({ source, target, locale });
  return { found: [...impossible, ...mismatched, ...stray, ...miscounted], message: `A date that ${parts.join("; a date that ")}`, ...(fixed !== target ? { fixed } : {}) };
}

const ABBREVIATION = /(?<![A-Za-z0-9])(?=[A-Za-z0-9-]*[A-Z][A-Za-z0-9-]*)(?=[A-Za-z0-9-]*[A-Za-z]{2})[A-Za-z0-9][A-Za-z0-9-]*(?![A-Za-z0-9])/g;

function caseKept(source: string, target: string): CheckHit | null {
  const wanted = new Map<string, Set<string>>();
  for (const token of maskProtected(source).match(ABBREVIATION) ?? []) {
    const letters = token.replace(/[^A-Za-z]/g, "");
    if (letters.length > 6 || !((letters.match(/[A-Z]/g)?.length ?? 0) >= 2 || /[a-z][A-Z]/.test(token))) continue;
    const key = token.toLowerCase();
    if (!wanted.has(key)) wanted.set(key, new Set());
    wanted.get(key)!.add(token);
  }
  if (!wanted.size) return null;
  const found: string[] = [];
  for (const token of maskProtected(target).match(/(?<![A-Za-z0-9])[A-Za-z0-9][A-Za-z0-9-]*(?![A-Za-z0-9])/g) ?? []) {
    const forms = wanted.get(token.toLowerCase());
    if (forms && !forms.has(token) && !found.includes(token)) found.push(token);
  }
  if (!found.length) return null;
  return { found, message: `Capitalisation differs from the English: ${found.map((token) => `${token} (English ${[...wanted.get(token.toLowerCase())!].join(" or ")})`).join(", ")}` };
}

const TIGHT_SCRIPT = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff][A-Za-z0-9]|[A-Za-z0-9][\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/gu;

function scriptSpacing(target: string, masked: string): CheckHit | null {
  const edits: Array<{ start: number; end: number; replace: string }> = [];
  const found: string[] = [];
  for (const match of masked.matchAll(TIGHT_SCRIPT)) {
    const at = match.index!;
    edits.push({ start: at, end: at + 2, replace: `${target[at]} ${target[at + 1]}` });
    if (found.length < 5) found.push(target.slice(Math.max(0, at - 2), at + 4));
  }
  if (!edits.length) return null;
  return { found, message: `No space between Chinese and Latin letters or digits (${edits.length}): ${found.join(", ")}`, fixed: spliceAll(target, edits) };
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const patternCache = new Map<string, RegExp>();

export function wordPattern(word: string): RegExp {
  let pattern = patternCache.get(word);
  if (!pattern) {
    const body = word.split(STYLE_CHECK_WILDCARD).map((part) => escapeRegex(part.trim())).join("[^。！？；\\n]{1,16}?");
    pattern = new RegExp(body, "giu");
    patternCache.set(word, pattern);
  }
  pattern.lastIndex = 0;
  return pattern;
}

function englishHas(source: string, needles: readonly string[] | undefined): boolean {
  if (!needles) return false;
  const lower = source.toLowerCase();
  return needles.some((needle) => lower.includes(needle.toLowerCase()));
}

function banned(check: StyleCheck, source: string, target: string, masked: string): CheckHit | null {
  if (englishHas(source, check.source)) return null;
  const found: string[] = [];
  for (const word of check.words ?? []) {
    for (const match of masked.matchAll(wordPattern(word))) found.push(target.slice(match.index!, match.index! + match[0].length));
  }
  if (!found.length) return null;
  return { found: [...new Set(found)], message: `Avoid: ${[...new Set(found)].slice(0, 5).join(", ")}` };
}

function required(check: StyleCheck, source: string, target: string, masked: string): CheckHit | null {
  if (!englishHas(source, check.source)) return null;
  if ((check.words ?? []).some((word) => wordPattern(word).test(masked))) return null;
  const said = (check.source ?? []).filter((needle) => source.toLowerCase().includes(needle.toLowerCase()));
  return { found: said, message: `The English says "${said[0]}", but none of ${(check.words ?? []).join(", ")} appears` };
}

export function evaluateStyleCheck(check: StyleCheck, input: { source: string; target: string; locale: string }): CheckHit | null {
  const { source, target, locale } = input;
  if (!target.trim()) return null;
  const masked = maskProtected(target);
  switch (check.kind) {
    case "fullwidth-punctuation": return fullwidthPunctuation(target, masked);
    case "fullwidth-brackets": return fullwidthBrackets(target, masked);
    case "unit-spacing": return unitSpacing(target, masked);
    case "percent-tight": return percentTight(target, masked);
    case "range-dash": return rangeDash(target, masked);
    case "numbers-kept": return numbersKept(source, target);
    case "date-format": return dateFormat(source, target, locale);
    case "case-kept": return caseKept(source, target);
    case "script-spacing": return scriptSpacing(target, masked);
    case "banned": return banned(check, source, target, masked);
    case "required": return required(check, source, target, masked);
  }
}

