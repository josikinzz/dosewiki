import { isRtlLocale } from "./localeDirection";

const LRI = "\u2066";
const PDI = "\u2069";

const FA_DOSE_UNITS: Readonly<Record<string, string>> = Object.freeze({
  mg: "میلی‌گرم",
  "µg": "میکروگرم",
  "μg": "میکروگرم",
  ug: "میکروگرم",
  mcg: "میکروگرم",
  ng: "نانوگرم",
  g: "گرم",
  kg: "کیلوگرم",
  ml: "میلی‌لیتر",
  l: "لیتر",
  "mg/kg": "میلی‌گرم بر کیلوگرم",
  "µg/kg": "میکروگرم بر کیلوگرم",
  "μg/kg": "میکروگرم بر کیلوگرم",
  "ug/kg": "میکروگرم بر کیلوگرم",
  "mcg/kg": "میکروگرم بر کیلوگرم",
  "ng/kg": "نانوگرم بر کیلوگرم",
  "g/kg": "گرم بر کیلوگرم",
  "ml/kg": "میلی‌لیتر بر کیلوگرم",
  "mg/ml": "میلی‌گرم بر میلی‌لیتر",
  "mg/l": "میلی‌گرم بر لیتر",
  "µg/ml": "میکروگرم بر میلی‌لیتر",
  "μg/ml": "میکروگرم بر میلی‌لیتر",
  "ug/ml": "میکروگرم بر میلی‌لیتر",
  "mcg/ml": "میکروگرم بر میلی‌لیتر",
  "ng/ml": "نانوگرم بر میلی‌لیتر",
  drop: "قطره",
  drops: "قطره",
  blotter: "بلاتر",
  blotters: "بلاتر",
  cap: "کپسول",
  caps: "کپسول",
  capsule: "کپسول",
  capsules: "کپسول",
  puff: "پک",
  puffs: "پک",
});

const FA_TIME_UNITS: Readonly<Record<string, string>> = Object.freeze({
  second: "ثانیه",
  seconds: "ثانیه",
  sec: "ثانیه",
  secs: "ثانیه",
  minute: "دقیقه",
  minutes: "دقیقه",
  min: "دقیقه",
  mins: "دقیقه",
  hour: "ساعت",
  hours: "ساعت",
  hr: "ساعت",
  hrs: "ساعت",
  day: "روز",
  days: "روز",
  week: "هفته",
  weeks: "هفته",
  wk: "هفته",
  wks: "هفته",
  month: "ماه",
  months: "ماه",
  year: "سال",
  years: "سال",
  yr: "سال",
  yrs: "سال",
});

export function localizeDoseUnit(locale: string | null | undefined, unit: string): string {
  if (locale !== "fa") return unit;
  const trimmed = unit.trim();
  const normalized = trimmed.toLowerCase().replace(/\s+/g, "");
  return FA_DOSE_UNITS[normalized] ?? unit;
}

export function formatMeasurementQuantity(
  locale: string | null | undefined,
  quantity: string,
  unit: string,
): string {
  const localizedUnit = localizeDoseUnit(locale, unit);
  if (isRtlLocale(locale)) {
    return `${LRI}${quantity}${PDI} ${localizedUnit}`;
  }
  return `${quantity} ${localizedUnit}`;
}

const PROTECTED_PROSE_SPAN =
  /\[cite:[^\]]*\]|\[\/?[A-Za-z][^\]]*\]|\]\([^)\s]+(?:\s+"[^"]*")?\)|https?:\/\/\S+|(`+)[\s\S]*?\1|\{\{\s*[A-Za-z0-9_]+\s*\}\}/g;

const GROUPED_OR_PLAIN_NUMBER =
  "(?:\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:[.,]\\d+)?)";

// Matches numeric doses/ranges followed by standard pharmacological units.
// Single-letter units (`g`, `L`) require whitespace before the unit and exact
// case so tokens like `5G` or identifiers are never touched.
const PROSE_MEASUREMENT = new RegExp(
  `(?<![A-Za-z0-9_/.,-])((?:~|≈|≤|≥|<|>)?${GROUPED_OR_PLAIN_NUMBER}(?:\\s*[-–—~]\\s*${GROUPED_OR_PLAIN_NUMBER})?\\+?)(?:(\\s*)(mg\\/kg|µg\\/kg|μg\\/kg|ug\\/kg|mcg\\/kg|ng\\/kg|g\\/kg|mL\\/kg|ml\\/kg|mg\\/mL|mg\\/ml|mg\\/L|mg\\/l|µg\\/mL|μg\\/mL|ug\\/mL|mcg\\/mL|µg\\/ml|μg\\/ml|ug\\/ml|mcg\\/ml|ng\\/mL|ng\\/ml|mg|µg|μg|ug|mcg|ng|kg|mL|ml)|(\\s+)(g|L))(?![A-Za-z0-9_/])`,
  "g",
);

const PROSE_TIME_MEASUREMENT = new RegExp(
  `(?<![A-Za-z0-9_/.,-])((?:~|≈|≤|≥|<|>)?${GROUPED_OR_PLAIN_NUMBER}(?:\\s*[-–—~]\\s*${GROUPED_OR_PLAIN_NUMBER})?\\+?)\\s+(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|wks?|months?|years?|yrs?)(?![A-Za-z0-9_/])`,
  "gi",
);

function replaceMeasurementsInSegment(segment: string): string {
  return segment
    .replace(
      PROSE_MEASUREMENT,
      (_match, qty: string, _sp1: string | undefined, unit1: string | undefined, _sp2: string | undefined, unit2: string | undefined) => {
        const unit = unit1 ?? unit2 ?? "";
        const localized = FA_DOSE_UNITS[unit.toLowerCase()];
        if (!localized) return _match;
        const cleanQty = qty.replace(/\s*([-–—~])\s*/g, "$1");
        return `${LRI}${cleanQty}${PDI} ${localized}`;
      },
    )
    .replace(
      PROSE_TIME_MEASUREMENT,
      (_match, qty: string, unit: string) => {
        const localized = FA_TIME_UNITS[unit.toLowerCase()];
        if (!localized) return _match;
        const cleanQty = qty.replace(/\s*([-–—~])\s*/g, "$1");
        return `${LRI}${cleanQty}${PDI} ${localized}`;
      },
    );
}

export function localizeMeasurementUnitsInProse(
  locale: string | null | undefined,
  text: string,
): string {
  if (locale !== "fa" || !/\d/.test(text) || !/[a-zA-Zµμ]/.test(text)) {
    return text;
  }

  let result = "";
  let cursor = 0;
  for (const match of text.matchAll(PROTECTED_PROSE_SPAN)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      result += replaceMeasurementsInSegment(text.slice(cursor, start));
    }
    result += match[0];
    cursor = start + match[0].length;
  }
  if (cursor < text.length) {
    result += replaceMeasurementsInSegment(text.slice(cursor));
  }
  return result;
}
