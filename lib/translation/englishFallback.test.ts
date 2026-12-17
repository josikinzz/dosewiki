import { describe, expect, it } from "vitest";

import {
  englishFallbackAttributesIn,
  englishFallbackPointers,
  fallbackSources,
  localizedSegmentCoverage,
  recordEnglishFallback,
  type EnglishFallbackStore,
} from "./englishFallback";

const store = (): EnglishFallbackStore => ({ locale: null, sources: new Set() });

describe("English fallback detection", () => {
  const record = {
    slug: "2c-b",
    summary: "A psychedelic phenethylamine.",
    dosage: { routes: [{ notes: "Take with food." }] },
  };

  it("resolves fallback pointers to the English the page renders, skipping markup spans", () => {
    const pointers = englishFallbackPointers([
      { pointer: ["dosage", "routes", 0, "notes"] },
      { pointer: ["body_raw"], markup: true },
      { pointer: ["summary"] },
      { pointer: ["missing", 3] },
    ]);
    expect(pointers).toEqual([["dosage", "routes", 0, "notes"], ["summary"], ["missing", 3]]);
    expect(fallbackSources(record, pointers)).toEqual(["Take with food.", "A psychedelic phenethylamine."]);
  });

  it("treats entries cached without a fallback list as fully unmarked", () => {
    expect(fallbackSources(record, undefined)).toEqual([]);
  });

  it("marks only untranslated English on non-English pages", () => {
    const zh = store();
    recordEnglishFallback(zh, "zh-Hans", ["Take with food."]);
    expect(englishFallbackAttributesIn(zh, "Take with food.")).toEqual({ lang: "en" });
    expect(englishFallbackAttributesIn(zh, "随餐服用。")).toBeNull();
    expect(englishFallbackAttributesIn(zh, null)).toBeNull();

    const en = store();
    recordEnglishFallback(en, "en", ["Take with food."]);
    expect(englishFallbackAttributesIn(en, "Take with food.")).toBeNull();
  });

  it("isolates English left to right on right-to-left pages", () => {
    const ar = store();
    recordEnglishFallback(ar, "ar", ["Take with food."]);
    expect(englishFallbackAttributesIn(ar, "Take with food.")).toEqual({ lang: "en", dir: "ltr" });
  });

  it("reports translated and total segment counts", () => {
    expect(localizedSegmentCoverage({ applied: 7, missing: 3 })).toEqual({ translated: 7, untranslated: 3, total: 10 });
  });
});
