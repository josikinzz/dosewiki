import { isRtlLocale } from "./localeDirection";

const LRI = "\u2066";
const PDI = "\u2069";

const FA_DOSE_UNITS: Readonly<Record<string, string>> = Object.freeze({
  mg: "میلی‌گرم",
  µg: "میکروگرم",
  μg: "میکروگرم",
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

const AR_DOSE_UNITS: Readonly<Record<string, string>> = {
  mg: "ملغ",
  µg: "ميكروغرام",
  μg: "ميكروغرام",
  ug: "ميكروغرام",
  mcg: "ميكروغرام",
  ng: "نانوغرام",
  g: "غرام",
  kg: "كيلوغرام",
  ml: "مل",
  l: "لتر",
  drop: "قطرة",
  drops: "قطرة",
  blotter: "ورقة",
  blotters: "ورقة",
  cap: "كبسولة",
  caps: "كبسولة",
  capsule: "كبسولة",
  capsules: "كبسولة",
  puff: "نفثة",
  puffs: "نفثة",
};

const DOSE_UNITS_BY_LOCALE: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  fa: FA_DOSE_UNITS,
  ar: AR_DOSE_UNITS,
};

type Forms = string | [one: string, plural: string, few?: string];
type TimeUnits = Record<"second" | "minute" | "hour" | "day" | "week" | "month" | "year", Forms>;

const TIME_UNITS_BY_LOCALE: Readonly<Record<string, TimeUnits>> = {
  ar: {
    second: ["ثانية", "ثوان"],
    minute: ["دقيقة", "دقائق"],
    hour: ["ساعة", "ساعات"],
    day: ["يوم", "أيام"],
    week: ["أسبوع", "أسابيع"],
    month: ["شهر", "أشهر"],
    year: ["سنة", "سنوات"],
  },
  cs: {
    second: ["sekunda", "sekund", "sekundy"],
    minute: ["minuta", "minut", "minuty"],
    hour: ["hodina", "hodin", "hodiny"],
    day: ["den", "dní", "dny"],
    week: ["týden", "týdnů", "týdny"],
    month: ["měsíc", "měsíců", "měsíce"],
    year: ["rok", "let", "roky"],
  },
  de: {
    second: ["Sekunde", "Sekunden"],
    minute: ["Minute", "Minuten"],
    hour: ["Stunde", "Stunden"],
    day: ["Tag", "Tage"],
    week: ["Woche", "Wochen"],
    month: ["Monat", "Monate"],
    year: ["Jahr", "Jahre"],
  },
  es: {
    second: ["segundo", "segundos"],
    minute: ["minuto", "minutos"],
    hour: ["hora", "horas"],
    day: ["día", "días"],
    week: ["semana", "semanas"],
    month: ["mes", "meses"],
    year: ["año", "años"],
  },
  fa: {
    second: "ثانیه",
    minute: "دقیقه",
    hour: "ساعت",
    day: "روز",
    week: "هفته",
    month: "ماه",
    year: "سال",
  },
  fr: {
    second: ["seconde", "secondes"],
    minute: ["minute", "minutes"],
    hour: ["heure", "heures"],
    day: ["jour", "jours"],
    week: ["semaine", "semaines"],
    month: "mois",
    year: ["an", "ans"],
  },
  hi: {
    second: "सेकंड",
    minute: "मिनट",
    hour: ["घंटा", "घंटे"],
    day: "दिन",
    week: "सप्ताह",
    month: ["महीना", "महीने"],
    year: "वर्ष",
  },
  ja: {
    second: "秒",
    minute: "分",
    hour: "時間",
    day: "日",
    week: "週間",
    month: "か月",
    year: "年",
  },
  ko: {
    second: "초",
    minute: "분",
    hour: "시간",
    day: "일",
    week: "주",
    month: "개월",
    year: "년",
  },
  nl: {
    second: ["seconde", "seconden"],
    minute: ["minuut", "minuten"],
    hour: "uur",
    day: ["dag", "dagen"],
    week: ["week", "weken"],
    month: ["maand", "maanden"],
    year: "jaar",
  },
  pl: {
    second: ["sekunda", "sekund", "sekundy"],
    minute: ["minuta", "minut", "minuty"],
    hour: ["godzina", "godzin", "godziny"],
    day: ["dzień", "dni"],
    week: ["tydzień", "tygodni", "tygodnie"],
    month: ["miesiąc", "miesięcy", "miesiące"],
    year: ["rok", "lat", "lata"],
  },
  pt: {
    second: ["segundo", "segundos"],
    minute: ["minuto", "minutos"],
    hour: ["hora", "horas"],
    day: ["dia", "dias"],
    week: ["semana", "semanas"],
    month: ["mês", "meses"],
    year: ["ano", "anos"],
  },
  ru: {
    second: ["секунда", "секунд", "секунды"],
    minute: ["минута", "минут", "минуты"],
    hour: ["час", "часов", "часа"],
    day: ["день", "дней", "дня"],
    week: ["неделя", "недель", "недели"],
    month: ["месяц", "месяцев", "месяца"],
    year: ["год", "лет", "года"],
  },
  "zh-Hans": {
    second: "秒",
    minute: "分钟",
    hour: "小时",
    day: "天",
    week: "周",
    month: "个月",
    year: "年",
  },
};

const TIME_ALIASES: Record<string, keyof TimeUnits> = {
  sec: "second",
  min: "minute",
  hr: "hour",
  wk: "week",
  yr: "year",
};

function timeLabel(locale: string, quantity: string, unit: string): string {
  const key = unit.toLowerCase().replace(/s$/, "");
  const forms = TIME_UNITS_BY_LOCALE[locale]?.[TIME_ALIASES[key] ?? (key as keyof TimeUnits)];
  if (!forms) return unit;
  if (typeof forms === "string") return forms;
  const [one, plural, few] = forms;
  if (quantity === "1") return one;
  if (!few && locale !== "ar") return plural;
  const end = Number(quantity.split(/[-–\u2014~]/).pop());
  if (locale === "ar" && end > 10 && (end % 100 < 3 || end % 100 > 10)) return one;
  if (few) {
    const category = new Intl.PluralRules(locale).select(end);
    if (category === "one") return one;
    if (category === "few") return few;
  }
  return plural;
}

export function localizeDoseUnit(locale: string | null | undefined, unit: string): string {
  if (!locale) return unit;
  const table = DOSE_UNITS_BY_LOCALE[locale];
  if (!table) return unit;
  const trimmed = unit.trim();
  const normalized = trimmed.toLowerCase().replace(/\s+/g, "");
  if (locale === "ar") {
    const ratio = /^(mg|µg|μg|ug|mcg|ng|g|ml)\/(kg|ml|l)$/.exec(normalized);
    if (ratio) return `${table[ratio[1]]} لكل ${table[ratio[2]]}`;
  }
  return table[normalized] ?? unit;
}

export function formatMeasurementQuantity(locale: string | null | undefined, quantity: string, unit: string): string {
  const localizedUnit = localizeDoseUnit(locale, unit);
  if (isRtlLocale(locale)) {
    return `${LRI}${quantity}${PDI} ${localizedUnit}`;
  }
  return `${quantity} ${localizedUnit}`;
}

const PROTECTED_PROSE_SPAN =
  /\[cite:[^\]]*\]|\[\/?[A-Za-z][^\]]*\]|\]\([^)\s]+(?:\s+"[^"]*")?\)|https?:\/\/\S+|(`+)[\s\S]*?\1|\{\{\s*[A-Za-z0-9_]+\s*\}\}/g;

const GROUPED_OR_PLAIN_NUMBER = "(?:\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:[.,]\\d+)?)";

const PROSE_MEASUREMENT = new RegExp(
  `(?<![A-Za-z0-9_/.,-])((?:~|≈|≤|≥|<|>)?${GROUPED_OR_PLAIN_NUMBER}(?:\\s*[-–\\u2014~]\\s*${GROUPED_OR_PLAIN_NUMBER})?\\+?)(?:\\s*((?:mg|µg|μg|ug|mcg|ng|g|mL|ml)/(?:kg|mL|ml|L|l)|mg|µg|μg|ug|mcg|ng|kg|mL|ml)|\\s+(g|L|l|drops?|blotters?|capsules?|caps?|puffs?))(?![A-Za-z0-9_/])`,
  "g",
);

const PROSE_TIME_MEASUREMENT = new RegExp(
  `(?<![A-Za-z0-9_/.,-])((?:~|≈|≤|≥|<|>)?${GROUPED_OR_PLAIN_NUMBER}(?:\\s*[-–\\u2014~]\\s*${GROUPED_OR_PLAIN_NUMBER})?\\+?)\\s+(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|wks?|months?|years?|yrs?)(?![A-Za-z0-9_/])`,
  "gi",
);

function replaceMeasurementsInSegment(locale: string, segment: string): string {
  const rtl = isRtlLocale(locale);

  const withDoses = rtl
    ? segment.replace(
        PROSE_MEASUREMENT,
        (_match, qty: string, unit1: string | undefined, unit2: string | undefined) => {
          const unit = unit1 ?? unit2 ?? "";
          if (localizeDoseUnit(locale, unit) === unit) return _match;
          return formatMeasurementQuantity(locale, qty.replace(/\s*([-–\u2014~])\s*/g, "$1"), unit);
        },
      )
    : segment;

  return withDoses.replace(PROSE_TIME_MEASUREMENT, (_, qty: string, unit: string) => {
    const quantity = qty.replace(/\s*([-–\u2014~])\s*/g, "$1");
    const label = timeLabel(locale, quantity, unit);
    if (rtl) return `${LRI}${quantity}${PDI} ${label}`;
    const space = locale === "ja" || locale === "ko" || locale === "zh-Hans" ? "" : " ";
    return `${quantity}${space}${label}`;
  });
}

export function localizeMeasurementUnitsInProse(locale: string | null | undefined, text: string): string {
  if (!locale) return text;
  const hasLocaleTable = Boolean(DOSE_UNITS_BY_LOCALE[locale] || TIME_UNITS_BY_LOCALE[locale]);
  if ((!hasLocaleTable && !isRtlLocale(locale)) || !/\d/.test(text) || !/[a-zA-Zµμ]/.test(text)) {
    return text;
  }

  let result = "";
  let cursor = 0;
  for (const match of text.matchAll(PROTECTED_PROSE_SPAN)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      result += replaceMeasurementsInSegment(locale, text.slice(cursor, start));
    }
    result += match[0];
    cursor = start + match[0].length;
  }
  if (cursor < text.length) {
    result += replaceMeasurementsInSegment(locale, text.slice(cursor));
  }
  return result;
}
