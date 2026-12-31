import { describe, expect, it } from "vitest";
import { formatMeasurementQuantity, localizeDoseUnit, localizeMeasurementUnitsInProse } from "./measurementUnits";

describe("measurementUnits", () => {
  it("localizes standard pharmacological units in Persian and preserves SI symbols in LTR locales", () => {
    expect(localizeDoseUnit("fa", "mg")).toBe("میلی‌گرم");
    expect(localizeDoseUnit("fa", "ug")).toBe("میکروگرم");
    expect(localizeDoseUnit("fa", "µg")).toBe("میکروگرم");
    expect(localizeDoseUnit("fa", "mcg")).toBe("میکروگرم");
    expect(localizeDoseUnit("fa", "g")).toBe("گرم");
    expect(localizeDoseUnit("fa", "mL")).toBe("میلی‌لیتر");
    expect(localizeDoseUnit("fa", "mg/kg")).toBe("میلی‌گرم بر کیلوگرم");
    expect(localizeDoseUnit("fa", "tabs")).toBe("tabs");
    expect(localizeDoseUnit("fa", "hits")).toBe("hits");
    expect(localizeDoseUnit("en", "mg")).toBe("mg");
    expect(localizeDoseUnit("zh-Hans", "mg")).toBe("mg");
  });

  it("isolates numeric ranges with LRI/PDI in RTL locales", () => {
    expect(formatMeasurementQuantity("fa", "100-200", "mg")).toBe("\u2066100-200\u2069 میلی‌گرم");
    expect(formatMeasurementQuantity("fa", "2.5-7.5", "mg/kg")).toBe("\u20662.5-7.5\u2069 میلی‌گرم بر کیلوگرم");
    expect(formatMeasurementQuantity("en", "100-200", "mg")).toBe("100-200 mg");
  });

  it("localizes units in Persian prose while preserving citations, URLs, code spans, and grouped numbers", () => {
    expect(localizeMeasurementUnitsInProse("fa", "دوز معمول 100-200 mg یا 50 µg است [cite:10mg].")).toBe(
      "دوز معمول \u2066100-200\u2069 میلی‌گرم یا \u206650\u2069 میکروگرم است [cite:10mg].",
    );
    expect(localizeMeasurementUnitsInProse("fa", "مقدار 2.5 mg/kg و 3 g در 10 ml آب.")).toBe(
      "مقدار \u20662.5\u2069 میلی‌گرم بر کیلوگرم و \u20663\u2069 گرم در \u206610\u2069 میلی‌لیتر آب.",
    );
    expect(
      localizeMeasurementUnitsInProse("fa", "مقدار 1,000,000 mg و بازه 1,000-2,000 mg و ناهماهنگ 12,34,56 mg."),
    ).toBe("مقدار \u20661,000,000\u2069 میلی‌گرم و بازه \u20661,000-2,000\u2069 میلی‌گرم و ناهماهنگ 12,34,56 mg.");
    expect(
      localizeMeasurementUnitsInProse("fa", "مرتبط با 2C-B و 5-HT2A و [لینک](/substances/10mg) و `50 mg` و ``50 mg``."),
    ).toBe("مرتبط با 2C-B و 5-HT2A و [لینک](/substances/10mg) و `50 mg` و ``50 mg``.");
    expect(localizeMeasurementUnitsInProse("fa", "3-7 days")).toBe("\u20663-7\u2069 روز");
    expect(localizeMeasurementUnitsInProse("fa", "1-2 weeks")).toBe("\u20661-2\u2069 هفته");
    expect(localizeMeasurementUnitsInProse("fa", "3-30 hours [cite:1]")).toBe("\u20663-30\u2069 ساعت [cite:1]");
    expect(localizeMeasurementUnitsInProse("fa", "1–2 minutes و 2-3 months و 1 year")).toBe(
      "\u20661–2\u2069 دقیقه و \u20662-3\u2069 ماه و \u20661\u2069 سال",
    );
    expect(localizeMeasurementUnitsInProse("en", "100 mg")).toBe("100 mg");
    expect(localizeMeasurementUnitsInProse("en", "3-7 days")).toBe("3-7 days");
  });

  it.each([
    [
      "ar",
      "\u20663-30\u2069 ساعة, \u20663-7\u2069 أيام, \u20661-2\u2069 أسابيع, \u20661\u2069 يوم, \u206630-60\u2069 دقيقة",
    ],
    ["cs", "3-30 hodin, 3-7 dní, 1-2 týdny, 1 den, 30-60 minut"],
    ["de", "3-30 Stunden, 3-7 Tage, 1-2 Wochen, 1 Tag, 30-60 Minuten"],
    ["es", "3-30 horas, 3-7 días, 1-2 semanas, 1 día, 30-60 minutos"],
    [
      "fa",
      "\u20663-30\u2069 ساعت, \u20663-7\u2069 روز, \u20661-2\u2069 هفته, \u20661\u2069 روز, \u206630-60\u2069 دقیقه",
    ],
    ["fr", "3-30 heures, 3-7 jours, 1-2 semaines, 1 jour, 30-60 minutes"],
    ["hi", "3-30 घंटे, 3-7 दिन, 1-2 सप्ताह, 1 दिन, 30-60 मिनट"],
    ["ja", "3-30時間, 3-7日, 1-2週間, 1日, 30-60分"],
    ["ko", "3-30시간, 3-7일, 1-2주, 1일, 30-60분"],
    ["nl", "3-30 uur, 3-7 dagen, 1-2 weken, 1 dag, 30-60 minuten"],
    ["pl", "3-30 godzin, 3-7 dni, 1-2 tygodnie, 1 dzień, 30-60 minut"],
    ["pt", "3-30 horas, 3-7 dias, 1-2 semanas, 1 dia, 30-60 minutos"],
    ["ru", "3-30 часов, 3-7 дней, 1-2 недели, 1 день, 30-60 минут"],
    ["zh-Hans", "3-30小时, 3-7天, 1-2周, 1天, 30-60分钟"],
  ])("formats time ranges and singular days in %s", (locale, expected) => {
    const source = "3-30 hours, 3-7 days, 1-2 weeks, 1 day, 30-60 minutes";
    expect(localizeMeasurementUnitsInProse(locale, source)).toBe(expected);
    expect(localizeMeasurementUnitsInProse(locale, expected)).toBe(expected);
  });

  it("recognizes short and long time units", () => {
    const source = "1 sec, 2 secs, 1 min, 2 mins, 1 hr, 2 hrs, 1 wk, 2 wks, 2-4 months, 1 yr, 1-2 yrs";
    expect(localizeMeasurementUnitsInProse("de", source)).toBe(
      "1 Sekunde, 2 Sekunden, 1 Minute, 2 Minuten, 1 Stunde, 2 Stunden, 1 Woche, 2 Wochen, 2-4 Monate, 1 Jahr, 1-2 Jahre",
    );
    expect(localizeMeasurementUnitsInProse("en", source)).toBe(source);
  });

  it("preserves protected spans, SI units and translated prose", () => {
    const text = "[cite:2 days] [vcode 2 hours] [link](/10mg) https://example.org/10mg `3 days` ``1 hour`` {{hours}}";
    for (const locale of ["ar", "es", "ru", "zh-Hans"]) {
      expect(localizeMeasurementUnitsInProse(locale, text)).toBe(text);
    }
    for (const [locale, translated] of [
      ["de", "2 Minuten"],
      ["es", "3 horas"],
      ["ru", "2 дня"],
      ["zh-Hans", "3小时"],
    ]) {
      expect(localizeMeasurementUnitsInProse(locale, translated + " 2 mg")).toBe(translated + " 2 mg");
    }
  });

  it("localizes Arabic dose units and isolates quantities", () => {
    expect(formatMeasurementQuantity("ar", "100-200", "mg")).toBe("\u2066100-200\u2069 ملغ");
    expect(localizeMeasurementUnitsInProse("ar", "2 mg/kg, 3 µg/mL, 4 mg/L, 5 drops")).toBe(
      "\u20662\u2069 ملغ لكل كيلوغرام, \u20663\u2069 ميكروغرام لكل مل, \u20664\u2069 ملغ لكل لتر, \u20665\u2069 قطرة",
    );
    for (const unit of ["µg", "μg", "ug", "mcg"]) expect(localizeDoseUnit("ar", unit)).toBe("ميكروغرام");
    for (const unit of ["tab", "tabs", "hit", "hits"]) expect(localizeDoseUnit("ar", unit)).toBe(unit);
    expect(
      ["ng", "g", "kg", "ml", "l", "blotters", "cap", "capsules", "puffs"].map((unit) => localizeDoseUnit("ar", unit)),
    ).toEqual(["نانوغرام", "غرام", "كيلوغرام", "مل", "لتر", "ورقة", "كبسولة", "كبسولة", "نفثة"]);
  });
});
