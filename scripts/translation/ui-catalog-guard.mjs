import { isLatinName } from "./locales.mjs";
import { compareNumbers, findLeftoverLatin, linkTargets, placeholderTokens } from "./validate.mjs";

export const CATALOG_DAMAGE = Object.freeze({
  PLACEHOLDER_LOSS: "PLACEHOLDER_LOSS",
  ICU_ARGUMENT_LOSS: "ICU_ARGUMENT_LOSS",
  LINK_LOSS: "LINK_LOSS",
  NUMBER_LOSS: "NUMBER_LOSS",
  DATE_MARKER_LOSS: "DATE_MARKER_LOSS",
  LINK_LABEL_UNTRANSLATED: "LINK_LABEL_UNTRANSLATED",
});

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_ALIASES = new Map([
  ...MONTHS.map((name, index) => [name, index + 1]),
  ...MONTHS.map((name, index) => [name.slice(0, 3), index + 1]),
  ["sept", 9],
]);
const MONTH_WORD = "(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\\.?";
const MONTH_FIRST = new RegExp(`\\b${MONTH_WORD}(?:\\s+(\\d{1,2})(?:st|nd|rd|th)?)?(?:,?\\s+(\\d{4}))?(?![\\w])`, "g");
const DAY_FIRST = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_WORD},?\\s+(\\d{4})\\b`, "g");
const CHINESE_MONTHS = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"];

export function sourceDates(source) {
  const dates = [];
  const covered = [];
  for (const match of source.matchAll(DAY_FIRST)) {
    dates.push({ text: match[0], day: Number(match[1]), month: MONTH_ALIASES.get(match[2].toLowerCase()), year: match[3] });
    covered.push([match.index, match.index + match[0].length]);
  }
  for (const match of source.matchAll(MONTH_FIRST)) {
    if (covered.some(([start, end]) => match.index >= start && match.index < end)) continue;
    if (!match[2] && !match[3]) continue;
    dates.push({ text: match[0], day: match[2] ? Number(match[2]) : undefined, month: MONTH_ALIASES.get(match[1].toLowerCase()), year: match[3] });
  }
  return dates.filter((date) => date.month !== undefined);
}

function rendersChineseDate(target, date) {
  const month = new RegExp(`(?<!\\d)0?${date.month}\\s*月|${CHINESE_MONTHS[date.month]}月`);
  if (!month.test(target)) return false;
  if (date.day !== undefined && !new RegExp(`(?<!\\d)0?${date.day}\\s*[日号]`).test(target)) return false;
  if (date.year !== undefined && !new RegExp(`${date.year}\\s*年`).test(target)) return false;
  return true;
}

const ICU_ARGUMENT = /(?<!\{)\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?:,\s*(plural|selectordinal|select|number|date|time)\s*)?[,}]/g;

export function icuArguments(text) {
  return [...text.matchAll(ICU_ARGUMENT)].map((match) => `${match[1]}:${match[2] ?? "arg"}`).sort();
}

function icuBranchesLackOther(text) {
  return /\{\s*[A-Za-z_][A-Za-z0-9_]*\s*,\s*(?:plural|selectordinal|select)\s*,/.test(text) && !/\bother\s*\{/.test(text);
}

const MARKDOWN_LINK = /\[([^\]\n]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

function markdownLinks(text) {
  return [...text.matchAll(MARKDOWN_LINK)].map((match) => ({ label: match[1], destination: match[2] }));
}

function sameTokens(a, b) {
  return a.join("\u0000") === b.join("\u0000");
}

export function catalogOutputDamage({ source, target, locale, glossary = {}, glossaryUses = {}, latinNames = [] }) {
  const damage = [];
  if (typeof target !== "string" || !target.trim()) return [{ code: CATALOG_DAMAGE.PLACEHOLDER_LOSS, detail: "empty output" }];
  if (!sameTokens(placeholderTokens(source), placeholderTokens(target))) {
    damage.push({ code: CATALOG_DAMAGE.PLACEHOLDER_LOSS, detail: `expected ${placeholderTokens(source).join(" ") || "none"}` });
  }
  if (!sameTokens(icuArguments(source), icuArguments(target)) || (icuBranchesLackOther(source) === false && icuBranchesLackOther(target))) {
    damage.push({ code: CATALOG_DAMAGE.ICU_ARGUMENT_LOSS, detail: `expected ${icuArguments(source).join(" ") || "none"}` });
  }
  if (!sameTokens(linkTargets(source), linkTargets(target)) || markdownLinks(source).length !== markdownLinks(target).length) {
    damage.push({ code: CATALOG_DAMAGE.LINK_LOSS, detail: `expected ${linkTargets(source).join(" ") || "no links"}` });
  }
  const numbers = compareNumbers(source, target);
  if (numbers.dropped.length > 0) damage.push({ code: CATALOG_DAMAGE.NUMBER_LOSS, detail: `dropped ${numbers.dropped.join(" ")}` });
  if (locale?.code === "zh-Hans") {
    const lost = sourceDates(source).filter((date) => !rendersChineseDate(target, date));
    if (lost.length > 0) damage.push({ code: CATALOG_DAMAGE.DATE_MARKER_LOSS, detail: lost.map((date) => date.text).join("; ") });
  }
  if (locale?.scriptGate === "simplified") {
    const sourceLinks = markdownLinks(source);
    const untranslated = markdownLinks(target).filter((link) =>
      sourceLinks.some((candidate) => candidate.destination === link.destination && candidate.label === link.label)
      && (link.label.match(/[A-Za-z]+/g) ?? []).length > 1
      && (link.label.match(/[A-Za-z]{4,}/g) ?? []).some((word) => !isLatinName(word, source))
      && findLeftoverLatin({ source, target: link.label, glossary, glossaryUses, latinNames }).length > 0);
    if (untranslated.length > 0) damage.push({ code: CATALOG_DAMAGE.LINK_LABEL_UNTRANSLATED, detail: untranslated.map((link) => link.label).join("; ") });
  }
  return damage;
}

export function describeDamage(damage) {
  return damage.map((entry) => `${entry.code} (${entry.detail})`).join(", ");
}
