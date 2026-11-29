import { resolveLocale } from "../../scripts/translation/locales.mjs";
import { BLOCKING_DEFECTS, DEFECT_CODES, extractNumbers, validateSegment } from "../../scripts/translation/validate.mjs";

export const SUGGESTION_STATUSES = ["pending", "accepted", "edited", "declined", "withdrawn"] as const;
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number];

export const SUGGESTION_NOTE_MAX = 500;
export const SUGGESTION_DECLINE_REASON_MIN = 3;
export const SUGGESTION_DECLINE_REASON_MAX = 300;
export const SUGGESTION_DAILY_LIMIT = 60;
export const SUGGESTION_PENDING_LIMIT = 300;
export const SUGGESTION_ABSOLUTE_MAX = 30000;

export function suggestionLengthLimit(source: string): number {
  return Math.min(SUGGESTION_ABSOLUTE_MAX, source.length * 2 + 80);
}

export type SuggestionFlags = {
  safety: boolean;
  numbersChanged: boolean;
  stripped: string[];
  defects: string[];
};

function stripInvisible(text: string): string {
  let kept = "";
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    const control = (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) || code === 0x7f;
    const hidden = (code >= 0x200b && code <= 0x200f) || (code >= 0x202a && code <= 0x202e) || (code >= 0x2060 && code <= 0x2064) || code === 0xfeff;
    if (!control && !hidden) kept += char;
  }
  return kept;
}
const HTML_TAG = /<\/?[A-Za-z][^<>]*>|<!--[\s\S]*?-->/g;
const IMAGE = /!\[[^\]]*\]\([^)]*\)/g;
const BRACKET_TAG = /\[\/?[a-z][\w-]*(?:[\s=|][^\]\n]*)?\/?\](?!\()/gi;
const CITE_MARKER = /^\[(?:cite:[^\]]+|citation-needed)\]$/i;

function stripAbsent(text: string, pattern: RegExp, source: string, stripped: Set<string>, keep: (match: string) => boolean = () => false): string {
  return text.replace(pattern, (match) => {
    if (keep(match) || source.includes(match)) return match;
    stripped.add(match.length > 60 ? `${match.slice(0, 57)}...` : match);
    return "";
  });
}

export function sanitizeProposal(source: string, proposal: string): { text: string; stripped: string[] } {
  const stripped = new Set<string>();
  let text = stripInvisible(proposal.normalize("NFC").replace(/\r\n?/g, "\n"));
  text = stripAbsent(text, HTML_TAG, source, stripped);
  text = stripAbsent(text, IMAGE, source, stripped);
  text = stripAbsent(text, BRACKET_TAG, source, stripped, (match) => CITE_MARKER.test(match));
  if (!source.includes("\n")) text = text.replace(/\s*\n\s*/g, " ");
  text = text.replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ").trim();
  return { text, stripped: [...stripped].slice(0, 10) };
}

export function sanitizeNote(note: unknown): string | null {
  if (note === undefined || note === null) return null;
  if (typeof note !== "string") throw new SuggestionRuleError("A note must be text.");
  const text = stripInvisible(note).replace(HTML_TAG, "").replace(/\s+/g, " ").trim();
  if (text.length > SUGGESTION_NOTE_MAX) throw new SuggestionRuleError(`Keep the note within ${SUGGESTION_NOTE_MAX} characters.`);
  return text || null;
}

const UNIT = /(\d)\s*-?\s*(fold|mg|µg|μg|ug|mcg|ng|kg|g|ml|l|mol|nm|um|%|hours?|hrs?|h|minutes?|mins?|min|seconds?|secs?|days?|weeks?|months?|years?|毫克|微克|纳克|千克|公斤|克|毫升|升|摩尔|小时|分钟|秒|天|日|周|星期|个月|月|年|倍|мкг|мг|нг|кг|г|мл|л|моль|ч|час(?:а|ов)?|мин(?:ут[аы]?)?|сек(?:унд[аы]?)?|дн(?:я|ей)|день|недел[ьиюя]|месяц(?:а|ев)?|лет|год(?:а)?|раз)/giu;

const UNIT_ALIASES: Record<string, string> = {
  µg: "ug", μg: "ug", mcg: "ug", 微克: "ug", мкг: "ug",
  mg: "mg", 毫克: "mg", мг: "mg",
  ng: "ng", 纳克: "ng", нг: "ng",
  kg: "kg", 千克: "kg", 公斤: "kg", кг: "kg",
  g: "g", 克: "g", г: "g",
  ml: "ml", 毫升: "ml", мл: "ml",
  l: "l", 升: "l", л: "l",
  mol: "mol", 摩尔: "mol", моль: "mol",
};

function unitKey(raw: string): string {
  const unit = raw.toLowerCase();
  if (UNIT_ALIASES[unit]) return UNIT_ALIASES[unit];
  if (/^(h|hrs?|hours?|小时|ч|час)/.test(unit)) return "h";
  if (/^(min|mins?|minutes?|分钟|мин)/.test(unit)) return "min";
  if (/^(secs?|seconds?|秒|сек)/.test(unit)) return "s";
  if (/^(days?|天|日|дн|день)/.test(unit)) return "d";
  if (/^(weeks?|周|星期|недел)/.test(unit)) return "w";
  if (/^(months?|个月|月|месяц)/.test(unit)) return "mo";
  if (/^(years?|年|лет|год)/.test(unit)) return "y";
  if (/^(fold|倍|раз)/.test(unit)) return "x";
  return unit;
}

export function unitsOf(text: string): string[] {
  return [...text.matchAll(UNIT)].map((match) => unitKey(match[2])).sort();
}

function sameList(left: readonly unknown[], right: readonly unknown[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

export function changesNumbers(current: string | null, proposal: string): boolean {
  if (current === null) return false;
  const before = extractNumbers(current).map(String).sort();
  const after = extractNumbers(proposal).map(String).sort();
  return !sameList(before, after) || !sameList(unitsOf(current), unitsOf(proposal));
}

export class SuggestionRuleError extends Error {
  constructor(message: string, readonly code = "SUGGESTION_INVALID") { super(message); }
}

export type ProposalInput = {
  locale: string;
  source: string;
  current: string | null;
  proposal: unknown;
  note: unknown;
  markup: boolean;
  safety: boolean;
};

export type CheckedProposal = { text: string; note: string | null; flags: SuggestionFlags };

const DEFECT_MESSAGE: Partial<Record<string, string>> = {
  [DEFECT_CODES.NUMBER_MISMATCH]: "a number from the English is missing",
  [DEFECT_CODES.CITATION_LOSS]: "a citation marker was dropped or added",
  [DEFECT_CODES.MARKUP_LOSS]: "a link target or formatting tag differs from the English",
  [DEFECT_CODES.PLACEHOLDER_LOSS]: "a {{placeholder}} differs from the English",
  [DEFECT_CODES.SCRIPT_LEAK]: "it uses traditional characters",
  [DEFECT_CODES.UNTRANSLATED]: "it is not in the target language",
  [DEFECT_CODES.REPEATED_PUNCTUATION]: "it repeats punctuation",
  [DEFECT_CODES.EMPTY_OUTPUT]: "it is empty",
};

export function checkProposal(input: ProposalInput): CheckedProposal {
  if (typeof input.proposal !== "string") throw new SuggestionRuleError("Enter your suggested wording.");
  const { text, stripped } = sanitizeProposal(input.source, input.proposal);
  if (!text) throw new SuggestionRuleError("Enter your suggested wording.");
  const limit = suggestionLengthLimit(input.source);
  if (text.length > limit) throw new SuggestionRuleError(`Keep the suggestion within ${limit} characters: twice the English, plus 80.`, "SUGGESTION_TOO_LONG");
  if (input.current !== null && text === input.current.trim()) throw new SuggestionRuleError("That is the wording readers already see.", "SUGGESTION_UNCHANGED");
  const note = sanitizeNote(input.note);
  const { defects } = validateSegment({ source: input.source, target: text, locale: resolveLocale(input.locale), markup: input.markup });
  const blocking = defects.filter((code) => BLOCKING_DEFECTS.includes(code));
  if (blocking.length) {
    const reasons = blocking.map((code) => DEFECT_MESSAGE[code] ?? code);
    throw new SuggestionRuleError(`This wording fails the checks every translation passes: ${reasons.join("; ")}.`, "SUGGESTION_FAILS_CHECKS");
  }
  const numbersChanged = changesNumbers(input.current, text) || defects.includes(DEFECT_CODES.NUMBER_ADDED);
  if (input.safety && numbersChanged && !note) {
    throw new SuggestionRuleError("This changes a number or unit in a dosage, interaction or legality paragraph. Add a note saying why, so the translator can check it.", "SUGGESTION_NOTE_REQUIRED");
  }
  return { text, note, flags: { safety: input.safety, numbersChanged, stripped, defects: defects.filter((code) => !BLOCKING_DEFECTS.includes(code)) } };
}

export function parseDeclineReason(raw: unknown): string {
  const reason = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (reason.length < SUGGESTION_DECLINE_REASON_MIN || reason.length > SUGGESTION_DECLINE_REASON_MAX) {
    throw new SuggestionRuleError(`Give a short reason, ${SUGGESTION_DECLINE_REASON_MIN} to ${SUGGESTION_DECLINE_REASON_MAX} characters, so the proofreader can learn from it.`);
  }
  return reason;
}
