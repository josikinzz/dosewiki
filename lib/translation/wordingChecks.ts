import { BLOCKING_DEFECTS, DEFECT_CODES, validateSegment } from "../../scripts/translation/validate.mjs";

type Locale = Parameters<typeof validateSegment>[0]["locale"];

const DEFECT_MESSAGE: Partial<Record<string, string>> = {
  [DEFECT_CODES.NUMBER_MISMATCH]: "a number from the English is missing",
  [DEFECT_CODES.NUMBER_ADDED]: "it adds a number the English does not have",
  [DEFECT_CODES.NUMBER_ORDER]: "two doses or durations with the same unit are in a different order from the English",
  [DEFECT_CODES.CITATION_LOSS]: "a citation marker was dropped or added",
  [DEFECT_CODES.MARKUP_LOSS]: "a link target or formatting tag differs from the English",
  [DEFECT_CODES.PLACEHOLDER_LOSS]: "a {{placeholder}} differs from the English",
  [DEFECT_CODES.SCRIPT_LEAK]: "it uses traditional characters",
  [DEFECT_CODES.UNTRANSLATED]: "it is not in the target language",
  [DEFECT_CODES.REPEATED_PUNCTUATION]: "it repeats punctuation",
  [DEFECT_CODES.EMPTY_OUTPUT]: "it is empty",
};

function quoted(values: readonly string[]): string {
  return values.slice(0, 3).map((value) => `"${value}"`).join(", ");
}

function dateMessage(dates: { impossible?: string[]; mismatched?: string[] } | undefined): string {
  const parts: string[] = [];
  if (dates?.impossible?.length) parts.push(`${quoted(dates.impossible)} is not a real date`);
  if (dates?.mismatched?.length) parts.push(`${quoted(dates.mismatched)} does not match a date in the English`);
  return parts.length ? parts.join("; ") : "a date does not match the English";
}

export type WordingCheck = { blocking: string[]; advisory: string[]; message: string | null };

export function checkWording(input: { source: string; target: string; locale: Locale; markup: boolean }): WordingCheck {
  const { defects, details } = validateSegment({ source: input.source, target: input.target, locale: input.locale, markup: input.markup });
  const blocking = defects.filter((code) => BLOCKING_DEFECTS.includes(code));
  const advisory = defects.filter((code) => !BLOCKING_DEFECTS.includes(code));
  if (!blocking.length) return { blocking, advisory, message: null };
  const reasons = blocking.map((code) => (code === DEFECT_CODES.DATE_MISMATCH ? dateMessage(details.dates as { impossible?: string[]; mismatched?: string[] } | undefined) : DEFECT_MESSAGE[code] ?? code));
  return { blocking, advisory, message: `This wording fails the checks every translation passes: ${reasons.join("; ")}.` };
}
