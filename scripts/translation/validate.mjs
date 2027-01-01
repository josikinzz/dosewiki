import traditionalCharset from "./traditional-charset.json" with { type: "json" };

import { isLatinName, kindInContext } from "./locales.mjs";
import { carriesRendering, glossaryMatcher } from "./glossary-use.mjs";
import { SOCIAL_TOKEN, termFinder, termIsExactCase } from "./term-match.mjs";
import { markupTokens, stripMarkup } from "./markup.mjs";
import { checkDates, dateDefectCount, sourceDates } from "./dates.mjs";

export const DEFECT_CODES = Object.freeze({
  TOKEN_CORRUPTION: "TOKEN_CORRUPTION",
  CLINICAL_MISMATCH: "CLINICAL_MISMATCH",
  EMPTY_OUTPUT: "EMPTY_OUTPUT",
  UNPARSABLE_OUTPUT: "UNPARSABLE_OUTPUT",
  NUMBER_MISMATCH: "NUMBER_MISMATCH",
  ORTHOGRAPHY: "ORTHOGRAPHY",
  SCRIPT_LEAK: "SCRIPT_LEAK",
  UNTRANSLATED: "UNTRANSLATED",
  LENGTH_BAND: "LENGTH_BAND",
  GLOSSARY_MISS: "GLOSSARY_MISS",
  EXACT_TRANSLATION_MISMATCH: "EXACT_TRANSLATION_MISMATCH",
  CITATION_LOSS: "CITATION_LOSS",
  NUMBER_ADDED: "NUMBER_ADDED",
  MARKUP_LOSS: "MARKUP_LOSS",
  PLACEHOLDER_LOSS: "PLACEHOLDER_LOSS",
  REPEATED_PUNCTUATION: "REPEATED_PUNCTUATION",
  LEFTOVER_LATIN: "LEFTOVER_LATIN",
  TRANSPORT_FAILURE: "TRANSPORT_FAILURE",
  DATE_MISMATCH: "DATE_MISMATCH",
  NUMBER_ORDER: "NUMBER_ORDER",
});

const CITE_MARKER = /\[cite:[^\]]+\]|\[citation-needed\]/g;

export function extractCiteMarkers(text) {
  return (text.match(CITE_MARKER) ?? []).sort();
}

const PLACEHOLDER = /\{\{\s*[A-Za-z0-9_]+\s*\}\}/g;

export function placeholderTokens(text) {
  return (text.match(PLACEHOLDER) ?? []).map((token) => token.replace(/\s+/g, "")).sort();
}

const LINK_TARGET = /\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

export function linkTargets(text) {
  return [...text.matchAll(LINK_TARGET)].map((match) => match[1]).sort();
}

const UNIT_SUFFIX =
  /(\d)\s*-?\s*(fold|fach[A-Za-zÀ-ɏ]*|voudig[A-Za-zÀ-ɏ]*|krotn[A-Za-zÀ-ɏ]*|n[aá]sob[A-Za-zÀ-ɏ]*|kr[aá]t|maal|keer|mg|µg|μg|ug|mcg|ng|kg|g|ml|l|mol|nm|um|%|kilograms?|grams?|milligrams?|micrograms?|nanograms?|liters?|litres?|milliliters?|millilitres?|patients?|years?-old|months?-old|weeks?-old|days?-old|hours?-old|hours?|hrs?|h|minutes?|mins?|min|seconds?|secs?|days?|weeks?|months?|years?|Stunden?|Tage?n?|Wochen?|Monate?n?|Jahre?n?|Minuten?|Sekunden?|Position|positie|stoff?e?n?|remmers?|middel(?:en)?|preparat(?:en|e)?|jarig[A-Za-zÀ-ɏ]*|j[aä]hrig[A-Za-zÀ-ɏ]*|st[uü]ndig[A-Za-zÀ-ɏ]*|t[aä]gig[A-Za-zÀ-ɏ]*|w[oö]chig[A-Za-zÀ-ɏ]*|monatig[A-Za-zÀ-ɏ]*|dimensional[A-Za-zÀ-ɏ]*|let[eéýáí][A-Za-zÀ-ɏ]*|uur|uren|dagen|weken|jaar|jaren)(?![A-Za-zÀ-ɏ0-9])/giu;

const CURRENCY_PREFIX =
  /(?<![A-Za-z0-9])(RM|US\$|A\$|C\$|NZ\$|HK\$|S\$|NT\$|CA\$|AU\$|CHF|EUR|GBP|USD|CAD|AUD|JPY|CNY|KRW|INR|PLN|CZK|SEK|NOK|DKK|BRL|MXN|ZAR|PHP|THB|IDR|MYR|VND)(?=\d)/g;
const KINA_PREFIX = /(?<![A-Za-z0-9])([KR])(?=\d{1,3}(?:,\d{3})+)/g;
const RAND_SPACE_PREFIX = /(?<![A-Za-z0-9])R(\d{1,3}) (\d{3}\b)/g;

const LOCANT_SET = /\d+(?:[,،]\d+)+-(?=\p{L}|\s|$|[.,;)])|\d+(?:[,،]\d+)+\s+(?=(?:positional\s+)?isomers?\b)/giu;

function stripChineseTargetLocants(target, source) {
  const explicitSourceLocants = new Set(
    [...source.matchAll(/(?<![:\d])(\d+(?:[,،，]\d+)*)-(?=[A-Za-zÀ-ɏ甲乙丙丁戊己氟氯溴碘羟氧氨硝苯吡吲色])/gu)].map(
      (match) => match[1].replace(/[،，]/g, ","),
    ),
  );
  const hasMephedroneAlias = /\bmephedrone\b/i.test(source) && !/\b\d+-methylmethcathinone\b/i.test(source);
  return target.replace(/(?<![:\d])(\d+(?:[,，]\d+)*)-(?=([甲乙丙丁戊己氟氯溴碘羟氧氨硝苯吡吲色][\u4E00-\u9FFF]*))/gu, (full, locant, stem) => {
    const normalized = locant.replace(/，/g, ",");
    if (normalized === "5" && stem.startsWith("羟色胺")) return " ";
    if (hasMephedroneAlias && normalized === "4" && stem.startsWith("甲基甲卡西酮")) return " ";
    if (explicitSourceLocants.has(normalized)) return " ";
    return full;
  });
}

function stripNonMeasurementDigits(text, { stripChineseLocants = false } = {}) {
  let result = text
    .replace(CITE_MARKER, " ")
    .replace(CURRENCY_PREFIX, "$1 ")
    .replace(KINA_PREFIX, "$1 ")
    .replace(RAND_SPACE_PREFIX, "R $1$2")
    .replace(/(?<![\d-])((?:18|19|20)\d\d)-(?=\p{L})/gu, "$1 ")
    .replace(UNIT_SUFFIX, "$1 $2 ")
    .replace(LOCANT_SET, " ")
    .replace(/(?<![:\d])5-(?=羟色胺)/gu, " ");
  if (stripChineseLocants) {
    result = result.replace(/(?<![:\d])\d+(?:[,，]\d+)*-(?=[甲乙丙丁戊己氟氯溴碘羟氧氨硝苯吡吲色])/gu, " ");
  }
  return result
    .replace(/\d[A-Za-z0-9.\u0370-\u03ff,[\]-]*[A-Za-z\u0370-\u03ff][A-Za-z0-9.\u0370-\u03ff,[\]-]*/g, " ")
    .replace(/[A-Za-z\u0370-\u03ff][A-Za-z0-9.\u0370-\u03ff,[\]-]*\d[A-Za-z0-9.\u0370-\u03ff,[\]-]*/g, " ");
}

const SCALE_WORDS = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };

function normalizeDigits(text, options) {
  return stripNonMeasurementDigits(
    text
      .replace(/^([ \t]*)-(?=\d)/gm, "$1 ")
      .replace(/(?<=\d)[\u00a0\u202f](?=\d{3}\b)/g, ""),
    options,
  ).replace(/[\uff10-\uff19]/g, (digit) =>
    String.fromCharCode(digit.charCodeAt(0) - 0xfee0),
  );
}

const RANGE_GAP = /^[\s$€£¥]*(?:to|and|or|through|[-–—~])?[\s$€£¥]*$/i;

export function extractNumberTokens(text, options) {
  const normalized = normalizeDigits(text, options);
  const pattern = /(\d+(?:[.,]\d+)*)(\s*(?:thousand|million|billion|trillion))?/gi;
  const tokens = [];
  for (const match of normalized.matchAll(pattern)) {
    const value = match[1].replace(/,(?=\d{3}\b)/g, "");
    const word = match[2]?.trim().toLowerCase();
    tokens.push({
      value,
      scale: word ? SCALE_WORDS[word] : 1,
      start: match.index,
      end: match.index + match[0].length,
    });
  }

  for (let index = tokens.length - 2; index >= 0; index -= 1) {
    const current = tokens[index];
    const next = tokens[index + 1];
    if (current.scale !== 1 || next.scale === 1) continue;
    if (RANGE_GAP.test(normalized.slice(current.end, next.start))) current.scale = next.scale;
  }

  return tokens;
}

export function extractNumbers(text, options) {
  return extractNumberTokens(text, options).map((token) => token.value);
}

export function myriadForms(value, scale) {
  if (scale === 1) return [];
  const quantity = Number(value.replace(/,/g, "")) * scale;
  if (!Number.isFinite(quantity)) return [];

  const forms = new Set();
  for (const unit of [1e4, 1e8, 1e12, 1]) {
    const scaled = quantity / unit;
    if (scaled < 1) continue;
    const rendered = Number.isInteger(scaled) ? String(scaled) : String(Number(scaled.toFixed(4)));
    if (/^\d+(\.\d+)?$/.test(rendered)) forms.add(rendered);
  }
  return [...forms];
}

const CHINESE_DIGITS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

export function chineseNumeralForms(value) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || (number > 99 && number !== 100)) return [];
  if (number === 2) return ["二", "两"];
  if (number === 100) return ["一百", "百分之百"];
  if (number < 10) return [CHINESE_DIGITS[number]];
  const tens = Math.floor(number / 10);
  const ones = number % 10;
  const head = tens === 1 ? "十" : `${CHINESE_DIGITS[tens]}十`;
  return [ones === 0 ? head : `${head}${CHINESE_DIGITS[ones]}`];
}

const FRACTIONS = [
  ["3/4", "0.75", /three[ -]quarters?|три четверти|trois quarts|ثلاثة أرباع|四分之三|四分の三|사분의 삼|तीन चौथाई|dreiviertel|tres cuartos|trzy czwarte|tři čtvrtiny|três quartos|driekwart|سه چهارم/giu],
  ["1/4", "0.25", /(?<!\p{L})(?:quarter|четверть|quart|ربع|एक चौथाई|Viertel|cuarto|czwarta|čtvrt(?:ina)?|quarto|kwart|یک چهارم)(?!\p{L})|四分之一|四分の一|사분의 일/giu],
  ["1/2", "0.5", /(?<!\p{L})(?:half|половина|demi|نصف|आधा|Hälfte|halb|mitad|połowa|polovina|metade|نیم)(?!\p{L})|二分之一|一半|半分|반/giu],
  ["1/3", null, /(?<!\p{L})(?:third|треть|tiers|ثلث|एक तिहाई|Drittel|tercio|trzecia|třetina|terço|derde|یک سوم)(?!\p{L})|三分之一|三分の一|삼분의 일/giu],
];

function localizedNumberForms(value) {
  const forms = [value];
  if (value.includes(".")) forms.push(value.replace(/\./g, ","));
  if (/^\d{4,}$/.test(value)) forms.push(value.replace(/\B(?=(\d{3})+(?!\d))/g, "."));
  return forms;
}

const ONE_MILLION_CJK = /(?<![\d零〇一二两三四五六七八九十百千万亿])(?:一)?百万/gu;

export function compareNumbers(source, target) {
  for (const [fraction, decimal, words] of FRACTIONS) {
    if (!source.includes(fraction)) continue;
    const pattern = new RegExp(`(?<![\\d/])${fraction}(?![\\d/])`, "g");
    let remaining = (source.match(pattern) ?? []).length;
    if (!remaining) continue;
    if (decimal) {
      source = source.replace(pattern, decimal);
      const equivalent = new RegExp(`(?<![\\d/])(?:${fraction}|${decimal.replace(".", "[.,]")})(?![\\d/])`, "g");
      target = target.replace(equivalent, () => {
        remaining -= 1;
        return decimal;
      });
    } else {
      remaining -= (target.match(pattern) ?? []).length;
    }
    target = target.replace(words, (word) => remaining-- > 0 ? ` ${decimal ?? fraction} ` : word);
  }
  const sourceTokens = extractNumberTokens(source, { stripChineseLocants: true });
  const targetCounts = new Map();
  for (const value of extractNumbers(stripChineseTargetLocants(target, source))) {
    targetCounts.set(value, (targetCounts.get(value) ?? 0) + 1);
  }
  let remainingOneMillionCjk = (target.match(ONE_MILLION_CJK) ?? []).length;

  const consume = (value) => {
    const remaining = targetCounts.get(value) ?? 0;
    if (remaining === 0) return false;
    targetCounts.set(value, remaining - 1);
    return true;
  };

  const dropped = [];
  for (const { value, scale } of sourceTokens) {
    if (localizedNumberForms(value).some((form) => consume(form))) continue;
    if (myriadForms(value, scale).some((form) => consume(form))) continue;
    if (chineseNumeralForms(value).some((form) => target.includes(form))) continue;
    const unpadded = value.replace(/^0+(?=\d)/, "");
    if (unpadded !== value && consume(unpadded)) continue;
    const dateParts = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value);
    if (dateParts && dateParts.slice(1).every((part) => consume(part) || consume(part.replace(/^0+(?=\d)/, "")))) continue;
    if (scale === 1 && /^\d+0000$/.test(unpadded)) {
      const wan = String(Number(unpadded) / 1e4);
      if (consume(wan) || chineseNumeralForms(wan).some((form) => target.includes(`${form}万`))) continue;
      if (wan === "100" && remainingOneMillionCjk > 0) {
        remainingOneMillionCjk -= 1;
        continue;
      }
    }
    dropped.push(value);
  }

  const added = [...targetCounts.entries()].flatMap(([value, count]) => Array(count).fill(value));
  return { dropped, added, sourceNumbers: sourceTokens.map((token) => token.value) };
}

const DOSE_UNIT = /^\s*(mg|µg|μg|ug|mcg|ng|kg|g|ml|l|hours?|hrs?|h|minutes?|mins?|min|seconds?|secs?|days?|weeks?)(?![\p{L}\p{N}])/iu;

const DOSE_UNIT_KEYS = { µg: "ug", μg: "ug", ug: "ug", mcg: "ug", hour: "h", hours: "h", hr: "h", hrs: "h", minute: "min", minutes: "min", mins: "min", second: "s", seconds: "s", sec: "s", secs: "s", day: "d", days: "d", week: "w", weeks: "w" };

const DOSE_RANGE_GAP = /^\s*(?:,?\s*(?:to|and|or|through)|[-–~,])\s*$/i;

function doseUnitKey(raw) {
  const unit = raw.toLowerCase();
  return DOSE_UNIT_KEYS[unit] ?? unit;
}

function doseTokens(text) {
  const normalized = normalizeDigits(text);
  const tokens = extractNumberTokens(text).map((token) => {
    const unit = DOSE_UNIT.exec(normalized.slice(token.end));
    return { ...token, unit: unit ? doseUnitKey(unit[1]) : null };
  });
  for (let index = tokens.length - 2; index >= 0; index -= 1) {
    const current = tokens[index];
    const next = tokens[index + 1];
    if (current.unit || !next.unit || current.scale !== 1) continue;
    if (DOSE_RANGE_GAP.test(normalized.slice(current.end, next.start))) current.unit = next.unit;
  }
  return tokens;
}

export function findNumberOrderSwaps(source, target) {
  const sourceTokens = doseTokens(source);
  const sourceCounts = new Map();
  for (const { value } of sourceTokens) sourceCounts.set(value, (sourceCounts.get(value) ?? 0) + 1);
  const targetValues = extractNumbers(target);
  const targetIndex = new Map();
  targetValues.forEach((value, index) => targetIndex.set(value, targetIndex.has(value) ? -1 : index));

  const byUnit = new Map();
  for (const { value, unit, scale } of sourceTokens) {
    if (!unit || scale !== 1 || sourceCounts.get(value) !== 1) continue;
    const matches = localizedNumberForms(value).map((form) => targetIndex.get(form)).filter((index) => index !== undefined);
    const index = matches.length === 1 ? matches[0] : -1;
    if (index < 0) continue;
    if (!byUnit.has(unit)) byUnit.set(unit, []);
    byUnit.get(unit).push({ value, index });
  }

  const swaps = [];
  for (const [unit, entries] of byUnit) {
    if (entries.length < 2) continue;
    const inTargetOrder = [...entries].sort((left, right) => left.index - right.index).map((entry) => entry.value);
    const inSourceOrder = entries.map((entry) => entry.value);
    if (inSourceOrder.some((value, index) => value !== inTargetOrder[index])) {
      swaps.push({ unit, source: inSourceOrder, target: inTargetOrder });
    }
  }
  return swaps;
}

const TRADITIONAL_CHARSET = new Set(traditionalCharset.characters);

export function findTraditionalCharacter(text, source = "") {
  const characters = Array.from(text);
  for (let index = 0; index < characters.length; index += 1) {
    const character = characters[index];
    if (character === "噁" && characters[index + 1] === "唑") continue;
    if (TRADITIONAL_CHARSET.has(character) && !source.includes(character)) return character;
  }
  return null;
}

const HAN = /[\u4E00-\u9FFF]/u;

const ENGLISH_FUNCTION_WORD_LIST = Object.freeze([
  "the", "and", "with", "for", "from", "that", "which", "are", "is", "was", "were", "been", "be", "may", "can", "not",
  "this", "these", "those", "has", "have", "had", "than", "then", "when", "after", "before", "under", "into", "more",
  "most", "also", "such", "both", "each", "per", "over", "between", "during", "without", "including", "its", "their",
  "his", "her", "it", "as", "at", "by", "of", "on", "in", "to", "or", "but", "if", "while", "about", "through",
  "because", "although", "however",
]);

const FUNCTION_WORDS = new RegExp(`\\b(?:${ENGLISH_FUNCTION_WORD_LIST.join("|")})\\b`, "i");

export function looksTranslatable(text) {
  return FUNCTION_WORDS.test(text.replace(CITE_MARKER, " "));
}

export function hasChinese(text) {
  return HAN.test(text);
}

const FULL_WIDTH_MARKS = { "，": ",", "。": ".", "、": ",", "；": ";", "：": ":", "！": "!", "？": "?" };
const REPEATED_MARKS = /[，。、；：！？](?:\s*[，。、；：！？])+/gu;

export function findRepeatedPunctuation(source, target) {
  const runs = new Set();
  for (const [match] of target.matchAll(REPEATED_MARKS)) {
    const run = match.replace(/\s+/g, "");
    const ascii = Array.from(run, (mark) => FULL_WIDTH_MARKS[mark]).join("");
    if (source.includes(run) || source.includes(ascii)) continue;
    runs.add(run);
  }
  return [...runs];
}

const LATIN_TOKEN = /[A-Za-z0-9À-ɏ]+(?:['’.-][A-Za-z0-9À-ɏ]+)*/gu;
const LEFTOVER_MIN_LETTERS = 4;

function latinWords(text) {
  return text.match(/[A-Za-z]{3,}/g) ?? [];
}

const NO_USES = Object.freeze({});
const ANY_CASE = Object.freeze({ matchCase: "any" });
const keptFinders = new WeakMap();
function keptFinder(glossary, uses, latinNames) {
  let byUses = keptFinders.get(glossary);
  if (!byUses) keptFinders.set(glossary, (byUses = new WeakMap()));
  let byNames = byUses.get(uses);
  if (!byNames) byUses.set(uses, (byNames = new WeakMap()));
  let finder = byNames.get(latinNames);
  if (!finder) {
    const variants = Object.values(uses).flatMap((use) => use?.variants ?? []);
    finder = termFinder([...Object.values(glossary).flatMap(latinWords), ...variants.flatMap(latinWords), ...[...latinNames].flatMap(latinWords)], (word) => word, () => ANY_CASE);
    byNames.set(latinNames, finder);
  }
  return finder;
}

export function findLeftoverLatin({ source, target, glossary = {}, glossaryUses = NO_USES, latinNames = [], markup = false }) {
  let text = target
    .replace(QUOTED_TITLE, " ")
    .replace(CITE_MARKER, " ")
    .replace(PLACEHOLDER, " ")
    .replace(/\]\([^)]*\)/g, "] ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/<\/?[A-Za-z][^>]*>/g, " ")
    .replace(SOCIAL_TOKEN, " ")
    .replace(/[\w.*[\]-]*\/[\w.*[\]/-]*/g, " ");
  if (markup) text = stripMarkup(text);

  const keptIn = keptFinder(glossary, glossaryUses, latinNames);
  const found = [];
  for (const [token] of text.matchAll(LATIN_TOKEN)) {
    if (/\d|[A-Za-z]\.[A-Za-z]/.test(token)) continue;
    for (const word of token.match(/[A-Za-zÀ-ɏ]+/gu) ?? []) {
      if (word.length < LEFTOVER_MIN_LETTERS || found.includes(word)) continue;
      if (isLatinName(word, source)) continue;
      if (keptIn(word).length > 0) continue;
      found.push(word);
    }
  }
  return found;
}

const ENGLISH_FUNCTION_WORDS = new Set(ENGLISH_FUNCTION_WORD_LIST);
const NAME_CONNECTORS = new Set(["of", "and", "the", "for", "on", "in", "to"]);
const PROSE_TOKEN = /[\p{L}\p{N}§]+(?:['’.-][\p{L}\p{N}]+)*/gu;
const PROSE_WORD = /^[A-Za-z]{3,}$/;
const UNTRANSLATED_MIN_PROSE_WORDS = 2;
const UNIT_SYMBOLS = new Set(["mcg", "mol", "mmol", "nmol", "umol", "kcal"]);
const LOWER_ROMAN_SUBSECTION = /^(?:i{3}|vi{2,3}|x(?:i{1,3}|iv|v|vi{1,3}|ix))$/;
const SCRIPT_LETTERS = Object.freeze({
  Hans: /\p{Script=Han}/u,
  Cyrl: /\p{Script=Cyrillic}/u,
  Arab: /\p{Script=Arabic}/u,
  Deva: /\p{Script=Devanagari}/u,
  Jpan: /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u,
  Kore: /\p{Script=Hangul}/u,
});

function withoutCopiedSyntax(text) {
  return stripMarkup(text)
    .replace(CITE_MARKER, " ")
    .replace(PLACEHOLDER, " ")
    .replace(/\[([^\]]*)\]\((?=[^)\s]*[/:#.])[^)\s]*(?:\s+"[^"]*")?\)/g, " $1 ")
    .replace(/\]\((?=[^)\s]*[/:#.])[^)\s]*(?:\s+"[^"]*")?\)/g, "] ")
    .replace(/<\/?[A-Za-z][^>]*>/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, " ")
    .replace(/`[^`]*`/g, " ");
}

export function proseWords(text) {
  const tokens = withoutCopiedSyntax(text).match(PROSE_TOKEN) ?? [];
  const lower = tokens.map((token) => token.toLowerCase());
  const isName = tokens.map((token, index) => !ENGLISH_FUNCTION_WORDS.has(lower[index]) && (/^\p{Lu}/u.test(token) || /[\p{N}§]/u.test(token)));
  const neighbourIsName = (index, step) => {
    for (let at = index + step; at >= 0 && at < tokens.length; at += step) {
      if (NAME_CONNECTORS.has(lower[at])) continue;
      return isName[at];
    }
    return false;
  };
  return lower.filter((word, index) => (!isName[index] || (index === 0 && /^[A-Z][a-z]+$/.test(tokens[index]) && !neighbourIsName(index, 1) && !CITATION_CONTEXT.test(text))) && PROSE_WORD.test(word) && !UNIT_SYMBOLS.has(word) && !LOWER_ROMAN_SUBSECTION.test(word) &&
    !(NAME_CONNECTORS.has(word) && neighbourIsName(index, -1) && neighbourIsName(index, 1)));
}

const LEADING_PREDICATE = /(?:^|[.;:!?]\s+)\p{Lu}\p{Ll}+\s+(?:in|to)\s/u;
const SHORT_FUNCTION_WORD = /(?<![\p{L}\p{N}'’.-])(?:as|at|be|by|if|is|it|or)(?![\p{L}\p{N}'’-])/u;
const CITATION_CONTEXT = /\[cite:|§|\b(?:Acts?|Annex|Article|Class|Code|Conventions?|Decree|Law|List|Order|Ordinance|Part|Regulations?|Schedules?|Section|Statute)\b/;
const FOREIGN_STATUTE = /(?<![\p{L}\p{N}])(?:Arrêté|Circulaire|Décret|Ordonnance|Code\s+pénal|Loi\s+(?:n|du)|RGD\s+du|Liste\s+des\s+(?:substances|stup[eé]fiants)|Tableau\s+[A-Z0-9IVX]+|Decreto(?:-Lei)?|Resolución|Res\.\s*\d+|Código\s+Penal|Ley\s+(?:n[°º.]?\s*\d+|\d+|General|Reguladora|Federal|Org[aá]nica|Nacional)|Lei\s+n|Acuerdo|Cuadro\s+[IVX0-9]+|Listado\s+de|Lista\s+de\s+sustancias|Tabela|Verordnung|Gesetz|Anhang\s+[IVX0-9]+|Anlage\s+[IVX0-9]+|Ustawa|Rozporz[aą]dzenie|Wykaz\s+(?:substancji|nowych)|Zákon|Vyhl[aá][sš]ka|Besluit|Opiumwet|Geneesmiddelenwet)(?![\p{L}\p{N}])/iu;
const NUMBERED_STATUTE = /§\s*\d|(?<![\p{L}\p{N}])(?:No\.?|Nr\.?|n[°º]|arts?\.?|sec\.?|subds?\.?)\s*\d|(?<![\p{L}\p{N}])(?:W\.S\.|C\.R\.S\.|U\.S\.C\.|Colo\.\s*Const\.|Minn\.\s*Stat\.)\s*(?:\d|[IVX]|art\.)|(?<![\p{L}\p{N}])(?:Schedule|Annex|Article|List|Table|Law|Code|Resolution|Decree|Act|Statute)\s+(?:[IVX]{1,4}|[A-Z]|\d)/i;
const ENGLISH_CLAUSE_WORD = /\b(?:is|are|was|were|be|been|may|can|must|shall|has|have|had|does|do|did|not|only|under|which|that|this|these|those|from|with|without|carries|prohibits|allows|requires|applies|listed|controlled|banned|classified|regulated|scheduled|available|prescribed|possession|punishable|imprisonment)\b/i;

const SCHEDULED_IN_PLACE = /^\s*(?:Class|Schedule|List|Category|Annex|Group)\s+(?:[IVX]{1,4}|[A-Z]|\d{1,2})(?:\s+\p{Lu}\p{Ll}+){0,3}\s+(?:in|under|throughout)\s+(?:the\s+)?\p{Lu}/u;

export function hasTranslatableProse(text) {
  const plain = withoutCopiedSyntax(text);
  if (FOREIGN_STATUTE.test(plain) && !ENGLISH_CLAUSE_WORD.test(plain) && !LEADING_PREDICATE.test(plain) && !SCHEDULED_IN_PLACE.test(plain)) return false;
  if (NUMBERED_STATUTE.test(plain) && !ENGLISH_CLAUSE_WORD.test(plain) && !LEADING_PREDICATE.test(plain) && !SCHEDULED_IN_PLACE.test(plain) && proseWords(text).length < UNTRANSLATED_MIN_PROSE_WORDS + 2) return false;
  if (!looksTranslatable(text)) return proseWords(text).length >= UNTRANSLATED_MIN_PROSE_WORDS;
  if (proseWords(text).length > 0 || LEADING_PREDICATE.test(plain) || SHORT_FUNCTION_WORD.test(plain) || SCHEDULED_IN_PLACE.test(plain)) return true;
  if (CITATION_CONTEXT.test(text)) return false;
  return (plain.match(PROSE_TOKEN) ?? []).some((token) => /^\p{L}{4,}$/u.test(token) && !/\p{Lu}.*\p{Lu}/u.test(token) && !ENGLISH_FUNCTION_WORDS.has(token.toLowerCase()));
}

export function carriedProseShare(source, target) {
  const sourceWords = proseWords(source);
  if (sourceWords.length < UNTRANSLATED_MIN_PROSE_WORDS) return 0;
  const targetWords = new Set(proseWords(target));
  return sourceWords.filter((word) => targetWords.has(word)).length / sourceWords.length;
}

const CARRIED_FUNCTION_WORDS_MIN = 3;

function carriesEnglishSyntax(source, target) {
  const functionWords = (text) => (withoutCopiedSyntax(text).match(PROSE_TOKEN) ?? []).map((token) => token.toLowerCase()).filter((word) => ENGLISH_FUNCTION_WORDS.has(word));
  const sourceWords = functionWords(source);
  if (sourceWords.length < CARRIED_FUNCTION_WORDS_MIN) return false;
  const targetWords = new Set(functionWords(target));
  return sourceWords.filter((word) => targetWords.has(word)).length / sourceWords.length > 0.9;
}

function addsScriptLetters(source, target, letters) {
  const words = (text) => (text.match(/[\p{L}\p{M}]+/gu) ?? []).filter((word) => letters.test(word));
  const kept = new Set(words(source).map((word) => word.toLowerCase()));
  return words(target).some((word) => !kept.has(word.toLowerCase()));
}

function sameText(source, target) {
  const fold = (text) => text.replace(/[\s.,;:!?]+/g, " ").trim().toLowerCase();
  return fold(source) === fold(target);
}

const REQUIRED_SCRIPTS = { hi: "Deva", ru: "Cyrl", ko: "Kore", ja: "Jpan" };
const PERSIAN_ERRORS = /[يك]|پسیلوسین|پسیلوسایبین|پسیلوسیبین|پسودوافدرین|(?<!\p{L})مضعّ?ف(?!\p{L})|مهلّه|دستگاه\s+عصبی\s+مرکزی\s+دستگاه\s+عصبی\s+مرکزی/u;

function orthographyError(target, code) {
  if (code !== "ar" && code !== "fa") return null;
  const prose = withoutCopiedSyntax(target).replace(/«[^»]*»|“[^”]*”|"[^"]*"|‘[^’]*’|'[^']*'/gu, "");
  return prose.match(code === "fa" ? PERSIAN_ERRORS : /[پچژگیک]/u)?.[0];
}

export function looksUntranslated(source, target, locale) {
  if (!hasTranslatableProse(source)) return false;
  const letters = SCRIPT_LETTERS[REQUIRED_SCRIPTS[locale.code] ?? locale.script ?? "Latn"];
  const carriesProse = withoutCopiedSyntax(source).trim().length > 40 && carriedProseShare(source, target) > 0.9;
  if (letters) return !addsScriptLetters(source, target, letters) || (carriesProse && carriesEnglishSyntax(source, target));
  if (sameText(source, target)) return true;
  return carriesProse;
}

const HTML_TAG = /<(\/?)([a-zA-Z][^\s/>]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
const HTML_ATTRIBUTE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>=`]+)))?/g;
const HTML_OPENER = /<[a-zA-Z!?/]/g;
const UNSAFE_HTML_TAGS = new Set(["script", "style", "iframe", "frame", "frameset", "object", "embed", "link", "meta", "base", "form", "input", "button", "textarea", "select", "svg", "math", "template", "noscript", "img", "video", "audio", "source", "track", "picture", "xmp", "plaintext", "title"]);
const URL_ATTRIBUTES = new Set(["href", "src", "srcset", "action", "formaction", "xlink:href", "poster", "background", "cite", "data", "ping"]);
const SAFE_URL = /^(?:https?:\/\/|mailto:|[/#?]|\.{1,2}\/|[^:]*$)/i;

function htmlTags(text) {
  const tags = [];
  const unsafe = [];
  for (const [, closing, rawName, rawAttributes] of text.matchAll(HTML_TAG)) {
    const name = rawName.toLowerCase();
    const attributes = [];
    for (const [, rawKey, doubleQuoted, singleQuoted, bare] of rawAttributes.matchAll(HTML_ATTRIBUTE)) {
      const key = rawKey.toLowerCase();
      const value = doubleQuoted ?? singleQuoted ?? bare;
      attributes.push(value === undefined ? key : `${key}=${JSON.stringify(value)}`);
      const compact = [...(value ?? "")].filter((character) => character.charCodeAt(0) > 0x20 && character.charCodeAt(0) !== 0x7f).join("");
      if (key.startsWith("on") || key === "style" || key === "srcdoc" || (URL_ATTRIBUTES.has(key) && (compact.includes("&") || !SAFE_URL.test(compact)))) {
        unsafe.push(`${name}[${key}]`);
      }
    }
    if (UNSAFE_HTML_TAGS.has(name)) unsafe.push(name);
    tags.push(`<${closing}${[name, ...attributes].join(" ")}>`);
  }
  const openers = [...text.replace(HTML_TAG, "").matchAll(HTML_OPENER)].map(([opener]) => opener.toLowerCase());
  return { tags: [...tags, ...openers].sort(), unsafe };
}

export function compareHtmlMarkup(source, target) {
  const expected = htmlTags(source);
  const actual = htmlTags(target);
  const ok = actual.unsafe.length === 0 && expected.tags.join("\n") === actual.tags.join("\n");
  return { ok, source: expected.tags, target: actual.tags, unsafe: actual.unsafe };
}

function hiddenSourceDigits(source) {
  const counted = new Map();
  for (const value of extractNumbers(source, { stripChineseLocants: true })) counted.set(value, (counted.get(value) ?? 0) + 1);
  const hidden = [];
  for (const run of source.replace(CITE_MARKER, " ").match(/\d+(?:[.,]\d+)*/g) ?? []) {
    const normalized = run.replace(/,(?=\d{3}\b)/g, "");
    const remaining = counted.get(normalized) ?? 0;
    if (remaining > 0) {
      counted.set(normalized, remaining - 1);
    } else {
      hidden.push(normalized);
    }
  }
  return hidden;
}

const ROMAN_TOKEN = "(?:VIII|VII|III|II|IV|IX|VI|I|V|X)";
const LEGAL_SEP = "(?:\\s*,\\s*(?:(?:and|or|et|und|y|e|i|a)\\s+)?|\\s+(?:and|or|to|through|et|und|y|e|i|a)\\s+|\\s*[-–—]\\s*)";
const LEGAL_NUMERAL = new RegExp(
  `\\b(?:schedules?|annexe?s?|anl(?:age)?n?|class(?:es)?|parts?|pt\\.?|articles?|sections?|sec\\.?|tables?|tabelas?|tableaux?|tablas?|cuadros?|lists?|listas?|categor(?:y|ies)|groups?|grp\\.?|verzeichnis(?:se)?|anh[aä]nge?|World\\s+War)\\s+(${ROMAN_TOKEN}(?:${LEGAL_SEP}${ROMAN_TOKEN})*)\\b`,
  "gi",
);
const ROMAN_VALUES = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 };
const MONTH_NUMBERS = new Map([
  ["january", "1"], ["february", "2"], ["march", "3"], ["april", "4"], ["may", "5"], ["june", "6"],
  ["july", "7"], ["august", "8"], ["september", "9"], ["october", "10"], ["november", "11"], ["december", "12"],
]);
const TARGET_CENTURY_NUMBER =
  /(?<!\d)(\d{1,2})\s*(?:世纪|世紀|세기|(?:e|er|è|ème|th|st|nd|rd|वीं)?\s*(?:Jahrhundert|siècle|eeuw|století|wiek\p{L}*|век\p{L}*|सदी|शताब्दी)|\.?\s*(?:Jahrhundert|století|wiek\p{L}*|век\p{L}*))|(?:siglo|século|القرن)\s*(\d{1,2})(?!\d)/giu;
const TARGET_MONTH_EXPRESSION = /(?<!\d)0?(1[0-2]|[1-9])\s*[月월]/gu;
const CJK_SINGLE_UNIT_SOURCE = /\b(?:per|each|every|single|daily|weekly|monthly|yearly|annual(?:ly)?|a\s+(?:day|week|month|year|serving|dose|unit|time|person|tablet|capsule|visitor|further|year-long))\b/gi;
const CJK_ONE_COUNTER = /(?<!\d)1\s*(?:(?:回|投与|製剤|服用)?(?:単位|量|分)?(?:あたり|につき)|回分|日|週|か月|ヶ月|カ月|年|(?:회\s*)?(?:투여\s*단위|투여량|복용량|제공량|단위|회)당|회분|일|주|개월|년|天|周|个月)/gu;
const SOURCE_EXPLICIT_ONE_PERIOD = /\b1\s*(?:day|week|month|year|dose|unit|serving)\b/gi;
const ENGLISH_NUMBER_VALUES = new Map([
  ...[
    "one first", "two second", "three third", "four fourth", "five fifth", "six sixth",
    "seven seventh", "eight eighth", "nine ninth", "ten tenth", "eleven eleventh", "twelve twelfth",
    "thirteen thirteenth", "fourteen fourteenth", "fifteen fifteenth", "sixteen sixteenth",
    "seventeen seventeenth", "eighteen eighteenth", "nineteen nineteenth", "twenty twentieth",
  ].flatMap((pair, index) => pair.split(" ").map((word) => [word, index + 1])),
  ["thirty", 30], ["thirtieth", 30], ["forty", 40], ["fortieth", 40], ["fifty", 50], ["fiftieth", 50],
  ["sixty", 60], ["sixtieth", 60], ["seventy", 70], ["seventieth", 70], ["eighty", 80], ["eightieth", 80],
  ["ninety", 90], ["ninetieth", 90],
]);
const ENGLISH_MULTIPLIERS = new Map([["hundred", 100], ["thousand", 1000], ["million", 1000000]]);
const ENGLISH_SOLO_NUMBERS = new Map([["once", 1], ["twice", 2], ["decade", 10], ["decades", 10], ["century", 100], ["centuries", 100], ["millennium", 1000], ["millennia", 1000]]);

function englishSpokenNumbers(source) {
  const results = [];
  const words = source.toLowerCase().match(/[a-z]+/g) ?? [];
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    if (ENGLISH_SOLO_NUMBERS.has(word)) {
      results.push(String(ENGLISH_SOLO_NUMBERS.get(word)));
      continue;
    }
    if (!ENGLISH_NUMBER_VALUES.has(word) && !ENGLISH_MULTIPLIERS.has(word)) continue;
    let total = 0;
    let current = 0;
    while (i < words.length) {
      const token = words[i];
      if (ENGLISH_NUMBER_VALUES.has(token)) {
        const val = ENGLISH_NUMBER_VALUES.get(token);
        const canCombine = current === 0
          || (current >= 20 && current < 100 && current % 10 === 0 && val >= 1 && val <= 9)
          || (current >= 100 && current % 100 === 0 && val < 100);
        if (!canCombine) {
          i -= 1;
          break;
        }
        current += val;
      } else if (ENGLISH_MULTIPLIERS.has(token)) {
        const mult = ENGLISH_MULTIPLIERS.get(token);
        current = (current || 1) * mult;
        if (mult >= 1000) {
          total += current;
          current = 0;
        }
      } else {
        i -= 1;
        break;
      }
      i += 1;
    }
    const combined = total + current;
    if (combined > 0) results.push(String(combined));
  }
  return results;
}

const CJK_UNITS = { 十: 10, 百: 100, 千: 1000, 万: 10000 };

function cjkNumber(run) {
  let total = 0;
  let section = 0;
  let digits = "";
  for (const character of run) {
    const unit = CJK_UNITS[character];
    if (!unit) {
      digits += character === "〇" ? "0" : CHINESE_DIGITS.indexOf(character);
    } else if (unit === 10000) {
      total += (section + Number(digits) || 1) * unit;
      section = 0;
      digits = "";
    } else {
      section += Number(digits || 1) * unit;
      digits = "";
    }
  }
  return total + section + Number(digits);
}

function unexplainedAdditions(source, added, target = "") {
  if (added.length === 0) return added;
  const remaining = [...added];
  const excuse = (part) => {
    const index = remaining.findIndex((value) => value.replace(/^0+(?=\d)/, "") === part);
    if (index >= 0) {
      remaining.splice(index, 1);
      return true;
    }
    return false;
  };
  const dateMonthCounts = new Map();
  for (const options of sourceDates(source)) {
    const parts = new Set(options.flatMap((date) => [date.y, date.m, date.d].filter((part) => part !== undefined).map(String)));
    for (const part of parts) excuse(part);
    for (const month of new Set(options.map((date) => date.m).filter((m) => m !== undefined).map(String))) {
      dateMonthCounts.set(month, (dateMonthCounts.get(month) ?? 0) + 1);
    }
  }
  for (const match of source.matchAll(LEGAL_NUMERAL)) {
    for (const roman of match[1].match(/\b(?:VIII|VII|III|II|IV|IX|VI|I|V|X)\b/gi) ?? []) {
      excuse(String(ROMAN_VALUES[roman.toUpperCase()]));
    }
  }
  const targetCenturyCounts = new Map();
  for (const match of target.matchAll(TARGET_CENTURY_NUMBER)) {
    const num = (match[1] ?? match[2]).replace(/^0+(?=\d)/, "");
    targetCenturyCounts.set(num, (targetCenturyCounts.get(num) ?? 0) + 1);
  }
  for (const match of source.matchAll(/\b(18|19|20)(\d0)s\b/g)) {
    excuse(match[2]);
    const century = String(Number(match[1]) + 1);
    const available = targetCenturyCounts.get(century) ?? 0;
    if (available > 0 && excuse(century)) {
      targetCenturyCounts.set(century, available - 1);
    }
  }
  const targetMonthCounts = new Map();
  for (const match of target.matchAll(TARGET_MONTH_EXPRESSION)) {
    const month = match[1];
    targetMonthCounts.set(month, (targetMonthCounts.get(month) ?? 0) + 1);
  }
  for (const [month, covered] of dateMonthCounts) {
    targetMonthCounts.set(month, Math.max(0, (targetMonthCounts.get(month) ?? 0) - covered));
  }
  const sourceMonthCounts = new Map();
  for (const match of source.matchAll(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\b/gi)) {
    const month = MONTH_NUMBERS.get(match[1].toLowerCase());
    if (month) sourceMonthCounts.set(month, (sourceMonthCounts.get(month) ?? 0) + 1);
  }
  for (const [month, count] of sourceMonthCounts) {
    const standaloneSource = Math.max(0, count - (dateMonthCounts.get(month) ?? 0));
    const standaloneTarget = targetMonthCounts.get(month) ?? 0;
    for (let i = 0; i < Math.min(standaloneSource, standaloneTarget); i += 1) excuse(month);
  }
  const cjkOneCounters = (target.match(CJK_ONE_COUNTER) ?? []).length;
  const sourceExplicitOnePeriods = (source.match(SOURCE_EXPLICIT_ONE_PERIOD) ?? []).length;
  const unmatchedOneCounters = Math.max(0, cjkOneCounters - sourceExplicitOnePeriods);
  if (unmatchedOneCounters > 0) {
    const sourceSingleUnits = (source.match(CJK_SINGLE_UNIT_SOURCE) ?? []).length;
    for (let count = 0; count < Math.min(unmatchedOneCounters, sourceSingleUnits); count += 1) excuse("1");
  }
  for (const value of englishSpokenNumbers(source)) excuse(value);
  for (const run of source.match(/[〇零一二三四五六七八九十百千万]+/gu) ?? []) excuse(String(cjkNumber(run)));
  for (const run of hiddenSourceDigits(source)) {
    const stripped = run.replace(/^0+(?=\d)/, "");
    if (excuse(stripped)) continue;
    if (stripped.includes(",") && excuse(stripped.replace(/,/g, "."))) continue;
    if (stripped.includes(",") || stripped.includes(".")) {
      for (const part of stripped.split(/[,.]/)) excuse(part.replace(/^0+(?=\d)/, ""));
    }
  }
  return remaining;
}

export function validateSegment({ source, target, locale, glossary = {}, glossaryUses = NO_USES, glossaryKinds, contextKind, markup = false, html = false, exactTarget, latinNames = [] }) {
  const defects = [];
  const details = {};

  if (typeof target !== "string") {
    return { defects: [DEFECT_CODES.UNPARSABLE_OUTPUT], details: { reason: `type ${typeof target}` } };
  }

  const trimmed = target.trim();
  if (trimmed.length === 0) {
    return { defects: [DEFECT_CODES.EMPTY_OUTPUT], details: {} };
  }

  if (exactTarget !== undefined && trimmed !== exactTarget.trim()) {
    defects.push(DEFECT_CODES.EXACT_TRANSLATION_MISMATCH);
    details.exactTranslation = { expected: exactTarget, actual: trimmed };
  }

  const plainSource = withoutCopiedSyntax(source).replace(/\s+/g, " ");
  const plainTarget = withoutCopiedSyntax(trimmed);
  const leak = scriptLeak(plainSource, plainTarget, locale.code);
  if (leak || trimmed.includes("\u00ad")) {
    defects.push(DEFECT_CODES.SCRIPT_LEAK);
    details.scriptLeak = leak ?? "soft hyphen";
  }
  const corruption = tokenCorruption(plainSource, plainTarget, locale.code);
  if (corruption) {
    defects.push(DEFECT_CODES.TOKEN_CORRUPTION);
    details.tokenCorruption = corruption;
  }
  const clinical = clinicalMismatch(plainSource.replace(SOCIAL_TOKEN, " "), plainTarget.replace(SOCIAL_TOKEN, " "), locale.code);
  if (clinical) {
    defects.push(DEFECT_CODES.CLINICAL_MISMATCH);
    details.clinicalMismatch = clinical;
  }

  const numbers = compareNumbers(source, trimmed);
  if (numbers.dropped.length > 0) {
    defects.push(DEFECT_CODES.NUMBER_MISMATCH);
    details.droppedNumbers = numbers.dropped;
  }
  const added = unexplainedAdditions(source, numbers.added, trimmed);
  if (added.length > 0) {
    defects.push(DEFECT_CODES.NUMBER_ADDED);
    details.addedNumbers = added;
  }
  const numberOrder = findNumberOrderSwaps(source, trimmed);
  if (numberOrder.length > 0) {
    defects.push(DEFECT_CODES.NUMBER_ORDER);
    details.numberOrder = numberOrder;
  }

  const dates = checkDates({ source, target: trimmed, locale });
  if (dateDefectCount(dates) > 0) {
    defects.push(DEFECT_CODES.DATE_MISMATCH);
    details.dates = dates;
  }

  const sourceMarkers = extractCiteMarkers(source);
  const targetMarkers = extractCiteMarkers(trimmed);
  if (sourceMarkers.join("|") !== targetMarkers.join("|")) {
    defects.push(DEFECT_CODES.CITATION_LOSS);
    details.citations = { source: sourceMarkers, target: targetMarkers };
  }

  if (markup) {
    const sourceMarkup = markupTokens(source);
    const targetMarkup = markupTokens(trimmed);
    if (sourceMarkup.join("|") !== targetMarkup.join("|") || !validNesting(source, trimmed)) {
      defects.push(DEFECT_CODES.MARKUP_LOSS);
      details.markup = { source: sourceMarkup, target: targetMarkup };
    }
  } else {
    const sourceTargets = linkTargets(source);
    const targetTargets = linkTargets(trimmed);
    if (sourceTargets.join("|") !== targetTargets.join("|")) {
      defects.push(DEFECT_CODES.MARKUP_LOSS);
      details.linkTargets = { source: sourceTargets, target: targetTargets };
    }
  }

  if (html) {
    const htmlMarkup = compareHtmlMarkup(source, trimmed);
    if (!htmlMarkup.ok) {
      if (!defects.includes(DEFECT_CODES.MARKUP_LOSS)) defects.push(DEFECT_CODES.MARKUP_LOSS);
      details.html = htmlMarkup;
    }
  }

  const sourcePlaceholders = placeholderTokens(source);
  const targetPlaceholders = placeholderTokens(trimmed);
  if (sourcePlaceholders.join("|") !== targetPlaceholders.join("|")) {
    defects.push(DEFECT_CODES.PLACEHOLDER_LOSS);
    details.placeholders = { source: sourcePlaceholders, target: targetPlaceholders };
  }

  const translatable = looksTranslatable(source);

  const error = orthographyError(trimmed, locale.code);
  if (error) {
    defects.push(DEFECT_CODES.ORTHOGRAPHY);
    details.orthography = error;
  }

  if (locale.scriptGate === "simplified") {
    const leak = findTraditionalCharacter(trimmed, source);
    if (leak && !details.scriptLeak) {
      defects.push(DEFECT_CODES.SCRIPT_LEAK);
      details.scriptLeak = leak;
    }
    if (translatable && !hasChinese(trimmed)) {
      defects.push(DEFECT_CODES.UNTRANSLATED);
    }
  }
  if ((locale.scriptGate === "simplified" && hasChinese(trimmed)) || ["ru", "ar", "fa", "hi", "ja", "ko"].includes(locale.code)) {
    const leftover = findLeftoverLatin({ source, target: trimmed, glossary, glossaryUses, latinNames, markup });
    if (leftover.length > 0) {
      defects.push(DEFECT_CODES.LEFTOVER_LATIN);
      details.leftoverLatin = leftover;
    }
  }

  const repeatedPunctuation = findRepeatedPunctuation(source, trimmed);
  if (repeatedPunctuation.length > 0) {
    defects.push(DEFECT_CODES.REPEATED_PUNCTUATION);
    details.repeatedPunctuation = repeatedPunctuation;
  }

  if (locale.scriptGate !== "simplified" && looksUntranslated(source, trimmed, locale)) {
    defects.push(DEFECT_CODES.UNTRANSLATED);
  }

  const ratio = trimmed.length / Math.max(source.length, 1);
  const [low, high] = locale.lengthBand;
  if (translatable && (ratio < low || ratio > high)) {
    defects.push(DEFECT_CODES.LENGTH_BAND);
    details.lengthRatio = Number(ratio.toFixed(3));
  }

  const contexts = contextKind ? new Set([contextKind]) : null;
  const glossaryMisses = glossaryMatcher(glossary, glossaryUses, glossaryKinds)(source)
    .filter((term) => !contexts || !glossaryKinds || kindInContext(glossaryKinds[term] ?? "", contexts))
    .filter((term) => !carriesRendering(trimmed, glossary[term], glossaryUses[term], { locale: locale.code, foldCase: !termIsExactCase(term, glossaryUses[term]?.matchCase) }));
  if (glossaryMisses.length > 0) {
    defects.push(DEFECT_CODES.GLOSSARY_MISS);
    details.glossaryMisses = glossaryMisses;
  }

  return { defects, details };
}

export const BLOCKING_DEFECTS = Object.freeze([
  DEFECT_CODES.EXACT_TRANSLATION_MISMATCH,
  DEFECT_CODES.TOKEN_CORRUPTION,
  DEFECT_CODES.CLINICAL_MISMATCH,
  DEFECT_CODES.EMPTY_OUTPUT,
  DEFECT_CODES.UNPARSABLE_OUTPUT,
  DEFECT_CODES.NUMBER_MISMATCH,
  DEFECT_CODES.NUMBER_ADDED,
  DEFECT_CODES.NUMBER_ORDER,
  DEFECT_CODES.DATE_MISMATCH,
  DEFECT_CODES.ORTHOGRAPHY,
  DEFECT_CODES.SCRIPT_LEAK,
  DEFECT_CODES.UNTRANSLATED,
  DEFECT_CODES.CITATION_LOSS,
  DEFECT_CODES.MARKUP_LOSS,
  DEFECT_CODES.PLACEHOLDER_LOSS,
  DEFECT_CODES.REPEATED_PUNCTUATION,
]);

export function isBlocking(defects) {
  return defects.some((code) => BLOCKING_DEFECTS.includes(code));
}

export function parseModelJson(raw) {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return { ok: false, code: DEFECT_CODES.EMPTY_OUTPUT, value: null };
  }

  let text = raw.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) text = fence[1].trim();

  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) {
    return { ok: false, code: DEFECT_CODES.UNPARSABLE_OUTPUT, value: null };
  }

  try {
    return { ok: true, code: null, value: JSON.parse(text.slice(start, end + 1)) };
  } catch {
    return { ok: false, code: DEFECT_CODES.UNPARSABLE_OUTPUT, value: null };
  }
}

const MARKUP_LABEL_TAG = /\[\/?[a-z][^\]]*\]/gi;

function populatedLinks(text) {
  const stack = [];
  const links = [];
  for (const match of text.matchAll(/\[(\/?)(b|i|sup|int-link|ext-link)(?:\s[^\]]*)?\]/gi)) {
    const [tag, close, name] = match;
    if (!close) {
      stack.push({ tag, name, start: match.index + tag.length });
      continue;
    }
    const open = stack.pop();
    if (open?.name !== name) return null;
    if (name.endsWith("-link") && /[\p{L}\p{N}]/u.test(text.slice(open.start, match.index).replace(MARKUP_LABEL_TAG, ""))) {
      links.push(open.tag);
    }
  }
  return stack.length ? null : links;
}

function validNesting(source, target) {
  const links = populatedLinks(target);
  if (!links) return false;
  for (const tag of populatedLinks(source) ?? []) {
    const index = links.indexOf(tag);
    if (index < 0) return false;
    links.splice(index, 1);
  }
  return true;
}

function scriptLeak(source, target, code) {
  for (const char of target) {
    if ((code !== "ru" && /\p{Script=Cyrillic}/u.test(char)) ||
        (!["zh-Hans", "ja", "ko"].includes(code) && /\p{Script=Han}/u.test(char))) {
      if (!source.includes(char)) return char;
    }
  }
  const normalizeMicro = (token) => token.replace(/\u00b5/g, "\u03bc").toLowerCase();
  const sourceLatinTokens = new Set((source.match(/[A-Za-zÀ-ɏµμ\u0370-\u03ff]+/gu) ?? []).map(normalizeMicro));
  for (const [word] of target.replace(CHEMICAL, " ").matchAll(/[\p{L}\p{M}]+/gu)) {
    if (!/[\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Hangul}\p{Script=Cyrillic}]/u.test(word)) continue;
    if (code === "ko") {
      const particle = /^([A-Za-zÀ-ɏµμ\u0370-\u03ff]+)([\p{Script=Hangul}]+)$/u.exec(word);
      if (particle && sourceLatinTokens.has(normalizeMicro(particle[1]))) continue;
    }
    if (code === "ar") {
      const proclitic = /^(?:[وف]?(?:[بكل]?ال|لل|[بكل]?))\u0640?([A-Za-zÀ-ɏµμ\u0370-\u03ff]+)$/u.exec(word);
      if (proclitic && sourceLatinTokens.has(normalizeMicro(proclitic[1]))) continue;
    }
    if (/[a-z]|(?<![A-Z])[A-Z](?![A-Z])/.test(word) && !source.includes(word)) return word;
  }
  return null;
}

const QUOTED_TITLE = /"[^"\n]+"|“[^”\n]+”|«[^»\n]+»|「[^」\n]+」|‘[^’\n]+’|'[^'\n]+'/gu;
const CHEMICAL = /\b(?:1c?P-LSD|4-AcO-DMT|5-MeO-DMT|25I-NBOMe|5-HT2A|2C-B|LSD|DMT|DXM|DPH|MDMA|MXE|PCP|HPPD)\b/g;
const LOCAL_CODES = {
  LSD: /ЛСД|إل إس دي|ال اس دی|एलएसडी|엘에스디/,
  DMT: /ДМТ|डीएमटी/,
  DXM: /ДХМ|ДКСМ/,
  DPH: /ДФГ|ДПХ/,
  MDMA: /МДМА|एमडीएमए/,
  MXE: /МХЕ/,
  PCP: /ПСП|РСР/,
  HPPD: /ХППД/,
};

function tokenCorruption(source, target, code) {
  const handles = (value) => (value.match(SOCIAL_TOKEN) ?? []).sort().join(" ");
  if (handles(source) !== handles(target)) return "social identifier";
  if (code !== "en") {
    const legalOrdinals = new Set(
      (source.match(/\b\d+(?:st|nd|rd|th)(?=\s+(?:Cir\.|Sch\b|Ed\.|Rev\.|Amend\.))/gi) ?? []).map((item) => item.toLowerCase()),
    );
    const cleaned = target
      .replace(QUOTED_TITLE, " ")
      .replace(/\b\d+(?:st|nd|rd|th)(?=\s+(?:Cir\.|Sch\b|Ed\.|Rev\.|Amend\.))/gi, (match) =>
        legalOrdinals.has(match.toLowerCase()) ? " " : match,
      );
    const suffix = cleaned.match(/\b(?:(?:18|19|20)\d0[sn]|\d+(?:st|nd|rd|th))\b/i);
    if (suffix) return suffix[0];
  }
  const codes = target.match(CHEMICAL) ?? [];
  const typo = target.match(/\b(?:LDS|DMI|DWT|11cP|HPPT)\b/);
  if (typo && source.match(CHEMICAL) && !source.includes(typo[0])) return typo[0];
  let localized = target;
  for (const token of source.match(CHEMICAL) ?? []) {
    const index = codes.indexOf(token);
    if (index >= 0) codes.splice(index, 1);
    else if (LOCAL_CODES[token]?.test(localized)) localized = localized.replace(LOCAL_CODES[token], " ");
    else return token;
  }
  return null;
}

const MOOD_WORDS = {
  de: /depressiv/i, nl: /depressi(?:ev|v)/i, cs: /depresivn/i, pl: /depresyjn/i,
  es: /\bdepresivos\b/i, fa: /افسردگی/, ar: /اكتئاب/, ja: /抑うつ/, hi: /अवसादहारी/,
};

const EXCESSIVE_REDOSING = /\bexcessive\s+(?:re-?dos|dos|use|intake|consumption)|\b(?:re-?dos(?:e[ds]?|ing)|intake|dos(?:e[ds]?|age|ing))\b[^.;!?]{0,80}\bexcessive\b/i;

function clinicalMismatch(source, target, code) {
  const mood = source.replace(/\b(?:CNS|central nervous system|respiratory)\s+depression\b/gi, "");
  if ((source !== mood || /\bdepressants?\b/i.test(source)) && !/\b(?:depress(?:ion|ed|ives?)|anti[- ]?depressants?)\b/i.test(mood) && MOOD_WORDS[code]?.test(target)) return "depressant";
  if (/\bre-?dos(?:e[ds]?|ing)\b/i.test(source) && !/\boverdos/i.test(source) &&
      (/передозиров|Überdosier|sobredos|surdose|اوردوز|جرعة\s+زائدة|과다\s*복용|過量摂取|药物过量|过量服用/iu.test(target) ||
       (!EXCESSIVE_REDOSING.test(source) && /过量/u.test(target)))) return "redose";
  if (/\bpsilocin\b/i.test(source) && !/\bpsilocybin/i.test(source) &&
      /psilocybin|シロシビン|サイロシビン|裸盖菇素|赛洛西宾|پسیلوسایبین|سیلوسایبین/i.test(target)) return "psilocin";
  if (/\banterograde\b/i.test(source) && !/\bretrograde\b/i.test(source) &&
      /wsteczn|r[ée]tr[oó]grad|ретроград/iu.test(target)) return "anterograde";
  return null;
}
