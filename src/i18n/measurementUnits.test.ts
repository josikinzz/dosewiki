import { describe, expect, it } from "vitest";
import {
  formatMeasurementQuantity,
  localizeDoseUnit,
  localizeMeasurementUnitsInProse,
} from "./measurementUnits";

describe("measurementUnits", () => {
  it("localizes standard pharmacological units in Persian and leaves other locales unchanged", () => {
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
    expect(
      localizeMeasurementUnitsInProse("fa", "دوز معمول 100-200 mg یا 50 µg است [cite:10mg]."),
    ).toBe("دوز معمول \u2066100-200\u2069 میلی‌گرم یا \u206650\u2069 میکروگرم است [cite:10mg].");
    expect(
      localizeMeasurementUnitsInProse("fa", "مقدار 2.5 mg/kg و 3 g در 10 ml آب."),
    ).toBe("مقدار \u20662.5\u2069 میلی‌گرم بر کیلوگرم و \u20663\u2069 گرم در \u206610\u2069 میلی‌لیتر آب.");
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
    // Other RTL locales without a custom unit table still get BiDi numeric isolation.
    expect(localizeMeasurementUnitsInProse("ar", "الجرعة 100-200 mg ولمدة 3-7 days.")).toBe(
      "الجرعة \u2066100-200\u2069 mg ولمدة \u20663-7\u2069 days.",
    );
    expect(formatMeasurementQuantity("ar", "100-200", "mg")).toBe("\u2066100-200\u2069 mg");
  });
});
