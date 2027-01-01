/**
 * Display-only tidying for values people typed by hand. Stored text is never
 * changed, and no quantity is converted.
 */

const DOSE_UNIT = /(\d)\s*(mcg|µg|μg|ug|mg|kg|ng|g|ml|l)\b/gi;
const UNIT_SPELLING: Readonly<Record<string, string>> = {
  ug: "µg",
  "μg": "µg",
  "µg": "µg",
  mcg: "µg",
  ml: "ml",
  l: "l",
};
const NUMERIC_RANGE = /(\d)\s*[-–]\s*(?=\d)/g;
const UNSTATED = /^(?:not specified|unspecified|unknown|n\/?a|none given|-+)\.?$/i;

/** "20mg" and "20 mg" both read "20 mg"; "150ug" reads "150 µg"; "10-30" reads "10–30". */
export function formatDoseText(raw: string | null | undefined): string | null {
  const value = statedValue(raw);
  if (!value) return null;
  return formatNumericRanges(value)
    .replace(/^approximately\s+(?=\d)/i, "~")
    .replace(DOSE_UNIT, (_, digit: string, unit: string) => {
      const lowered = unit.toLowerCase();
      return `${digit}\u00a0${UNIT_SPELLING[lowered] ?? lowered}`;
    });
}

/** Joins plain number ranges with an en dash. Chemical names and dates keep their hyphens. */
export function formatNumericRanges(value: string): string {
  if (/\d{1,4}[-–]\d{1,2}[-–]\d{1,4}/.test(value)) return value;
  return value.replace(NUMERIC_RANGE, "$1–");
}

/** Null when a form field was left blank or answered with a placeholder. */
export function statedValue(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  return value && !UNSTATED.test(value) ? value : null;
}

/** "oral" and "ORAL" both read "Oral"; abbreviations such as "IV" are kept. */
export function formatRouteText(raw: string | null | undefined): string | null {
  const value = statedValue(raw);
  if (!value) return null;
  if (value.length <= 3) return value;
  const lowered = value === value.toUpperCase() ? value.toLowerCase() : value;
  return lowered.charAt(0).toUpperCase() + lowered.slice(1);
}

const LOCANT_HYPHEN = /(?<=[\p{L}\d])-(?=[\p{L}\d])/gu;

/** Keeps a compound name such as 5-MeO-MiPT on one line. For short names, not for search or copying. */
export function unbrokenName(name: string): string {
  return name.length <= 24 ? name.replace(LOCANT_HYPHEN, "\u2011") : name;
}
