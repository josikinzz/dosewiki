import { describe, expect, it, vi } from "vitest";
import { localizeArticleMeasurementFields } from "./liveTranslation";

vi.mock("server-only", () => ({}));

const article = {
  tolerance: { full_tolerance: "1 day", half_tolerance: "3-7 days", baseline_tolerance: "1-2 weeks" },
  pharmacology: { half_life: "3-30 hours", route_half_life: { oral: "1 hour" } },
  duration: {
    routes: [
      { half_life: "30-60 minutes", half_life_notes: "10 mg", stages: { onset: { min: 1, max: 2, unit: "hours" } } },
    ],
  },
};

describe("article measurement localization", () => {
  it.each([
    ["es", "1 día", "1-2 semanas", "3-30 horas", "10 mg"],
    ["ar", "\u20661\u2069 يوم", "\u20661-2\u2069 أسابيع", "\u20663-30\u2069 ساعة", "\u206610\u2069 ملغ"],
  ])("respects individual fallback paths in %s", (locale, day, weeks, hours, dose) => {
    const fallback = new Set([
      "tolerance.half_tolerance",
      "duration.routes.0.half_life",
      "pharmacology.route_half_life.oral",
    ]);
    const result = localizeArticleMeasurementFields(article, locale, "article", fallback);
    expect(result.tolerance).toEqual({ full_tolerance: day, half_tolerance: "3-7 days", baseline_tolerance: weeks });
    expect(result.pharmacology).toEqual({ half_life: hours, route_half_life: { oral: "1 hour" } });
    expect(result.duration.routes[0]).toEqual({ ...article.duration.routes[0], half_life_notes: dose });
    expect(article.tolerance.full_tolerance).toBe("1 day");
  });

  it("localizes route strings while preserving structured stage units", () => {
    const result = localizeArticleMeasurementFields(article, "ja", "article", new Set(["pharmacology.half_life"]));
    expect(result.pharmacology).toEqual({ half_life: "3-30 hours", route_half_life: { oral: "1時間" } });
    expect(result.duration.routes[0].half_life).toBe("30-60分");
    expect(result.duration.routes[0].stages).toBe(article.duration.routes[0].stages);
    expect(localizeArticleMeasurementFields(article, "en", "article")).toBe(article);
    expect(localizeArticleMeasurementFields(article, "ja", "effect")).toBe(article);
  });
});
