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

type Forms = string | [one: string, plural: string, few?: string];
type DoseUnits = Readonly<Record<string, Forms>>;

function countUnits(drop: Forms, blotter: Forms, capsule: Forms, puff: Forms): DoseUnits {
  return {
    drop,
    drops: drop,
    blotter,
    blotters: blotter,
    cap: capsule,
    caps: capsule,
    capsule,
    capsules: capsule,
    puff,
    puffs: puff,
  };
}

const DOSE_UNITS_BY_LOCALE: Readonly<Record<string, DoseUnits>> = {
  cs: countUnits(
    ["kapka", "kapek", "kapky"],
    ["papírek", "papírků", "papírky"],
    ["kapsle", "kapslí", "kapsle"],
    "potáhnutí",
  ),
  de: countUnits("Tropfen", ["Löschpapierstück", "Löschpapierstücke"], ["Kapsel", "Kapseln"], ["Zug", "Züge"]),
  es: countUnits(["gota", "gotas"], ["secante", "secantes"], ["cápsula", "cápsulas"], ["calada", "caladas"]),
  fr: countUnits(["goutte", "gouttes"], ["buvard", "buvards"], ["gélule", "gélules"], ["bouffée", "bouffées"]),
  hi: countUnits(["बूँद", "बूँदें"], "ब्लॉटर", "कैप्सूल", "कश"),
  ja: countUnits("滴", "枚", "カプセル", "吸い"),
  ko: countUnits("방울", "장", "캡슐", "모금"),
  nl: countUnits(["druppel", "druppels"], ["zegel", "zegels"], ["capsule", "capsules"], ["trek", "trekken"]),
  pl: countUnits(
    ["kropla", "kropli", "krople"],
    ["kartonik", "kartoników", "kartoniki"],
    ["kapsułka", "kapsułek", "kapsułki"],
    ["zaciągnięcie", "zaciągnięć", "zaciągnięcia"],
  ),
  pt: countUnits(["gota", "gotas"], ["mata-borrão", "mata-borrões"], ["cápsula", "cápsulas"], ["tragada", "tragadas"]),
  ru: countUnits(
    ["капля", "капель", "капли"],
    ["марка", "марок", "марки"],
    ["капсула", "капсул", "капсулы"],
    ["затяжка", "затяжек", "затяжки"],
  ),
  "zh-Hans": countUnits("滴", "张吸墨纸", "粒胶囊", "口"),
  fa: FA_DOSE_UNITS,
  ar: AR_DOSE_UNITS,
};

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

const AR_DUAL: Record<keyof TimeUnits, string> = {
  second: "ثانيتان",
  minute: "دقيقتان",
  hour: "ساعتان",
  day: "يومان",
  week: "أسبوعان",
  month: "شهران",
  year: "سنتان",
};

function quantityEnd(quantity: string): number {
  const end = quantity
    .replace(/^[~≈≤≥<>+]+|[~≈≤≥<>+]+$/g, "")
    .split(/[-–\u2014~]/)
    .pop()!
    .trim();
  return Number(/^\d{1,3}(,\d{3})+([.]\d+)?$/.test(end) ? end.replace(/,/g, "") : end.replace(",", "."));
}

function labelForQuantity(locale: string, quantity: string, forms: Forms): string {
  if (typeof forms === "string") return forms;
  const [one, plural, few] = forms;
  const end = quantityEnd(quantity);
  if (locale === "ar") return !Number.isInteger(end) || end === 1 || end > 10 ? one : plural;
  if (locale === "fr") return Math.abs(end) < 2 ? one : plural;
  if (few) {
    if (!Number.isInteger(end)) return few;
    const category = new Intl.PluralRules(locale).select(end);
    if (category === "one") return one;
    if (category === "few") return few;
  }
  return end === 1 ? one : plural;
}

export function localizeDoseUnit(locale: string | null | undefined, unit: string, quantity?: string): string {
  if (!locale) return unit;
  const table = DOSE_UNITS_BY_LOCALE[locale];
  if (!table) return unit;
  const normalized = unit.trim().toLowerCase().replace(/\s+/g, "");
  if (locale === "ar" || locale === "fa") {
    const ratio = /^(mg|µg|μg|ug|mcg|ng|g|ml)\/(kg|ml|l)$/.exec(normalized);
    if (ratio) return `${table[ratio[1]]} ${locale === "ar" ? "لكل" : "بر"} ${table[ratio[2]]}`;
  }
  if (!Object.prototype.hasOwnProperty.call(table, normalized)) return unit;
  const forms = table[normalized];
  if (quantity !== undefined) return labelForQuantity(locale, quantity, forms);
  return typeof forms === "string" ? forms : forms[normalized.endsWith("s") ? 1 : 0];
}

// The interface catalog's plurals. The rest are already forms in TIME_UNITS_BY_LOCALE.
const RU_CATALOG_PLURALS: Readonly<Record<string, keyof TimeUnits>> = { часы: "hour", дни: "day" };

// Duration panels pass a unit the catalog has already translated. "20–40 минуты"
// needs the form that agrees with its number, "20–40 минут".
function agreeTimeUnit(locale: string | null | undefined, unit: string, quantity: string): string {
  if (locale !== "ru" && locale !== "cs" && locale !== "pl") return unit;
  const units = TIME_UNITS_BY_LOCALE[locale];
  const forms = (locale === "ru" && units[RU_CATALOG_PLURALS[unit]])
    || Object.values(units).find((candidates) => candidates.includes(unit));
  return forms ? labelForQuantity(locale, quantity, forms) : unit;
}

export function formatMeasurementQuantity(locale: string | null | undefined, quantity: string, unit: string): string {
  const localizedUnit = agreeTimeUnit(locale, localizeDoseUnit(locale, unit, quantity), quantity);
  if (isRtlLocale(locale)) {
    return `${LRI}${quantity}${PDI} ${localizedUnit}`;
  }
  return `${quantity} ${localizedUnit}`;
}

const PROTECTED_PROSE_SPAN =
  /\[cite:[^\]]*\]|\[\/?[A-Za-z][^\]]*\]|\]\([^)\s]+(?:\s+"[^"]*")?\)|https?:\/\/\S+|(`+)[\s\S]*?\1|\{\{\s*[A-Za-z0-9_]+\s*\}\}/g;

const GROUPED_OR_PLAIN_NUMBER = "(?:\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:[.,]\\d+)?)";

const PROSE_MEASUREMENT = new RegExp(
  `(?<![A-Za-z0-9_/.,-])([~≈≤≥<>+]?${GROUPED_OR_PLAIN_NUMBER}(?:\\s*[-–\\u2014~]\\s*${GROUPED_OR_PLAIN_NUMBER})?\\+?)(?:\\s*((?:mg|µg|μg|ug|mcg|ng|g|mL|ml)/(?:kg|mL|ml|L|l)|mg|µg|μg|ug|mcg|ng|kg|mL|ml)|\\s+(g|L|l|drops?|blotters?|capsules?|caps?|puffs?))(?![A-Za-z0-9_/])`,
  "g",
);

const PROSE_TIME_MEASUREMENT = new RegExp(
  `(?<![A-Za-z0-9_/.,-])([~≈≤≥<>+]?${GROUPED_OR_PLAIN_NUMBER}(?:\\s*[-–\\u2014~]\\s*${GROUPED_OR_PLAIN_NUMBER})?\\+?)\\s+(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|wks?|months?|years?|yrs?)(?![A-Za-z0-9_/])`,
  "gi",
);

function replaceMeasurementsInSegment(locale: string, segment: string): string {
  const rtl = isRtlLocale(locale);

  const withDoses = segment.replace(
    PROSE_MEASUREMENT,
    (match, qty: string, unit1: string | undefined, unit2: string | undefined) => {
      const unit = unit1 ?? unit2 ?? "";
      if (!DOSE_UNITS_BY_LOCALE[locale]) return match;
      if (!rtl && locale !== "zh-Hans" && !Object.prototype.hasOwnProperty.call(DOSE_UNITS_BY_LOCALE[locale], unit)) return match;
      return formatMeasurementQuantity(locale, qty.replace(/\s*([-–\u2014~])\s*/g, "$1"), unit);
    },
  );

  return withDoses.replace(PROSE_TIME_MEASUREMENT, (_, qty: string, unit: string) => {
    const quantity = qty.replace(/\s*([-–\u2014~])\s*/g, "$1");
    const alias = unit.toLowerCase().replace(/s$/, "");
    const key = TIME_ALIASES[alias] ?? (alias as keyof TimeUnits);
    const forms = TIME_UNITS_BY_LOCALE[locale]?.[key];
    if (locale === "ar" && /^[0-9.,]+$/.test(quantity) && quantityEnd(quantity) === 2) return AR_DUAL[key];
    const label = forms ? labelForQuantity(locale, quantity, forms) : unit;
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
