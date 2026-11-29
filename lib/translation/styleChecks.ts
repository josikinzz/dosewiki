import type { TranslationRecordKind } from "./liveTranslation";

export const STYLE_CHECK_KINDS = [
  "fullwidth-punctuation",
  "fullwidth-brackets",
  "unit-spacing",
  "percent-tight",
  "range-dash",
  "numbers-kept",
  "date-format",
  "case-kept",
  "script-spacing",
  "banned",
  "required",
] as const;
export type StyleCheckKind = (typeof STYLE_CHECK_KINDS)[number];

export const STYLE_CHECK_LOGIC_REVISION: Record<StyleCheckKind, number> = {
  "fullwidth-punctuation": 1,
  "fullwidth-brackets": 1,
  "unit-spacing": 1,
  "percent-tight": 1,
  "range-dash": 1,
  "numbers-kept": 1,
  "date-format": 2,
  "case-kept": 1,
  "script-spacing": 1,
  banned: 1,
  required: 1,
};

export const STYLE_CHECK_KIND_LABEL: Record<StyleCheckKind, string> = {
  "fullwidth-punctuation": "Full-width punctuation in Chinese text",
  "fullwidth-brackets": "Full-width brackets in Chinese text",
  "unit-spacing": "One half-width space between a number and a Latin unit",
  "percent-tight": "Percent sign right after the number",
  "range-dash": "Number ranges with an en dash",
  "numbers-kept": "Every number in the English kept",
  "date-format": "Dates are real and keep the English year, month and day",
  "case-kept": "Abbreviations keep the English capitalisation",
  "script-spacing": "Space between Chinese and Latin letters or digits",
  banned: "Wording to avoid",
  required: "Wording the English calls for",
};

export const SAFETY_CHECK_KINDS: ReadonlySet<StyleCheckKind> = new Set(["numbers-kept", "date-format", "required"]);

export const STYLE_CHECK_TAKES_WORDS: ReadonlySet<StyleCheckKind> = new Set(["banned", "required"]);

export const CHECK_RECORD_KINDS = ["article", "effect", "report", "library", "replication", "profile"] as const satisfies readonly TranslationRecordKind[];

export type StyleCheck = {
  id: string;
  kind: StyleCheckKind;
  label: string;
  rule?: number;
  words?: string[];
  source?: string[];
  kinds?: TranslationRecordKind[];
  off?: boolean;
};

export const STYLE_CHECK_LIMITS = { checks: 40, words: 40, wordChars: 80, labelChars: 200, idChars: 60 } as const;
export const STYLE_CHECK_WILDCARD = "…";

export class StyleCheckFormatError extends Error {}

function words(raw: unknown, label: string): string[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw) || raw.some((word) => typeof word !== "string")) throw new StyleCheckFormatError(`${label} must be a list of words.`);
  const list = [...new Set(raw.map((word: string) => word.trim()).filter(Boolean))];
  if (list.length > STYLE_CHECK_LIMITS.words) throw new StyleCheckFormatError(`${label} holds at most ${STYLE_CHECK_LIMITS.words} entries.`);
  for (const word of list) {
    if (word.length > STYLE_CHECK_LIMITS.wordChars) throw new StyleCheckFormatError(`${label}: "${word.slice(0, 20)}" is longer than ${STYLE_CHECK_LIMITS.wordChars} characters.`);
    if (word.split(STYLE_CHECK_WILDCARD).some((part) => !part.trim())) throw new StyleCheckFormatError(`${label}: "${word}" needs words on both sides of ${STYLE_CHECK_WILDCARD}.`);
  }
  return list.length ? list : undefined;
}

export function parseStyleCheck(raw: unknown, index: number): StyleCheck {
  const label = `Check ${index + 1}`;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new StyleCheckFormatError(`${label} is malformed.`);
  const item = raw as Record<string, unknown>;
  if (typeof item.id !== "string" || !new RegExp(`^[a-z0-9][a-z0-9-]{0,${STYLE_CHECK_LIMITS.idChars - 1}}$`).test(item.id))
    throw new StyleCheckFormatError(`${label} needs an id of lowercase letters, digits and hyphens.`);
  if (!(STYLE_CHECK_KINDS as readonly unknown[]).includes(item.kind)) throw new StyleCheckFormatError(`${label} has an unknown kind.`);
  const kind = item.kind as StyleCheckKind;
  if (typeof item.label !== "string" || !item.label.trim() || item.label.trim().length > STYLE_CHECK_LIMITS.labelChars)
    throw new StyleCheckFormatError(`${label} needs a short description of up to ${STYLE_CHECK_LIMITS.labelChars} characters.`);
  const check: StyleCheck = { id: item.id, kind, label: item.label.trim() };
  if (item.rule !== undefined && item.rule !== null) {
    if (!Number.isSafeInteger(item.rule) || Number(item.rule) < 1) throw new StyleCheckFormatError(`${label} links to a rule by its number.`);
    check.rule = Number(item.rule);
  }
  const targetWords = words(item.words, `${label} wording`);
  const sourceWords = words(item.source, `${label} English`);
  if (STYLE_CHECK_TAKES_WORDS.has(kind)) {
    if (!targetWords) throw new StyleCheckFormatError(`${label} needs at least one word to look for.`);
    if (kind === "required" && !sourceWords) throw new StyleCheckFormatError(`${label} needs the English that calls for this wording.`);
    check.words = targetWords;
    if (sourceWords) check.source = sourceWords;
  }
  if (item.kinds !== undefined && item.kinds !== null) {
    if (!Array.isArray(item.kinds) || item.kinds.some((value) => !(CHECK_RECORD_KINDS as readonly unknown[]).includes(value)))
      throw new StyleCheckFormatError(`${label} names an unknown kind of page.`);
    const kinds = CHECK_RECORD_KINDS.filter((value) => (item.kinds as unknown[]).includes(value));
    if (kinds.length && kinds.length < CHECK_RECORD_KINDS.length) check.kinds = kinds;
  }
  if (item.off === true) check.off = true;
  return check;
}

export function parseStyleChecks(raw: unknown): StyleCheck[] {
  if (!Array.isArray(raw)) throw new StyleCheckFormatError("Checks must be a list.");
  if (raw.length > STYLE_CHECK_LIMITS.checks) throw new StyleCheckFormatError(`A style guide holds at most ${STYLE_CHECK_LIMITS.checks} checks.`);
  const checks = raw.map(parseStyleCheck);
  const ids = new Set<string>();
  for (const check of checks) {
    if (ids.has(check.id)) throw new StyleCheckFormatError(`Two checks share the id "${check.id}".`);
    ids.add(check.id);
  }
  return checks;
}

const ZH_HANS_CHECKS: readonly StyleCheck[] = [
  { id: "fullwidth-punctuation", kind: "fullwidth-punctuation", label: "Chinese text uses full-width punctuation: ，；：？！。 and “”", rule: 24 },
  { id: "fullwidth-brackets", kind: "fullwidth-brackets", label: "Chinese text uses full-width brackets （）", rule: 24 },
  { id: "unit-spacing", kind: "unit-spacing", label: "One half-width space between a number and a Latin unit, as in 5 mg", rule: 24 },
  { id: "percent-tight", kind: "percent-tight", label: "The percent sign follows the number directly, as in 95%", rule: 24 },
  { id: "range-dash", kind: "range-dash", label: "Number ranges use the en dash, as in 1.2–1.8", rule: 24 },
  { id: "numbers-kept", kind: "numbers-kept", label: "Numbers are not changed: every number in the English appears, and none is added", rule: 24 },
  { id: "date-format", kind: "date-format", label: "Dates are written 年 月 日 with a real month and day, and keep the year, month and day of the English", rule: 24 },
  { id: "case-kept", kind: "case-kept", label: "Abbreviations and chemical symbols keep their capitalisation", rule: 24 },
  { id: "script-spacing", kind: "script-spacing", label: "A space between Chinese and Latin letters or digits, as the guide's examples write it", rule: 24, off: true },
  { id: "abuse-wording", kind: "banned", label: "“滥用” where the English does not say abuse or misuse", rule: 21, words: ["滥用"], source: ["abus", "misus"] },
  { id: "calque-wording", kind: "banned", label: "English sentence patterns left in the Chinese", rule: 6, words: ["具有…的能力", "这是由于…的事实", "被在"] },
  { id: "seek-help-now", kind: "required", label: "“Seek immediate medical attention” becomes “立即就医” or an emergency instruction", rule: 23, words: ["立即就医", "急救", "急诊", "紧急医疗"], source: ["immediate medical attention", "medical attention immediately", "seek emergency medical", "emergency services", "call an ambulance"] },
];

export function defaultStyleChecks(locale: string): StyleCheck[] {
  return locale === "zh-Hans" ? ZH_HANS_CHECKS.map((check) => ({ ...check })) : [];
}

export function effectiveStyleChecks(locale: string, document: { checks?: StyleCheck[] } | null | undefined): StyleCheck[] {
  return document?.checks ?? defaultStyleChecks(locale);
}

export function checkApplies(check: StyleCheck, kinds: Iterable<TranslationRecordKind>): boolean {
  if (check.off) return false;
  if (!check.kinds) return true;
  for (const kind of kinds) if (check.kinds.includes(kind)) return true;
  return false;
}

export function newStyleCheckId(kind: StyleCheckKind, taken: Iterable<string>): string {
  const used = new Set(taken);
  const base = kind.slice(0, 40);
  for (let n = 1; ; n += 1) {
    const id = `${base}-${n}`;
    if (!used.has(id)) return id;
  }
}
