import { describe, expect, it } from "vitest";
import { minimalArticle } from "@/test/fixtures/articles";
import { publicHref } from "@/utils/publicHref";
import { projectArticleNormalization } from "./articleNormalization";
import { resolveArticleClassCategory } from "./libraryBuilderTaxonomy";

function record(title: string, label: string) {
  const { substanceRecords } = projectArticleNormalization([{
    ...minimalArticle,
    title,
    identification: { ...minimalArticle.identification, common_name: title },
    classification: { psychoactive_class: [label], chemical_class: ["Morpholine derivative"] },
  }]);
  return substanceRecords[0];
}

describe("article class destinations", () => {
  it("uses the label that actually points to the category regardless of record order", () => {
    const tab = record("First", "Sedative (experimental)");
    const category = record("Second", "Sedative experimental");
    const key = "psychoactive-sedative-experimental";
    expect(publicHref.classification("psychoactive", tab.psychoactiveClasses[0], tab))
      .toBe("/substances/group/depressants");
    expect(publicHref.classification("psychoactive", category.psychoactiveClasses[0], category))
      .toBe(`/category/${key}`);
    expect(resolveArticleClassCategory(key, [tab])).toBeNull();
    for (const records of [[tab, category], [category, tab]]) {
      const detail = resolveArticleClassCategory(key, records);
      expect(detail?.definition.name).toBe("Sedative experimental");
      expect(detail?.groups[0].drugs.map((drug) => drug.slug)).toEqual([category.slug]);
    }
  });

  it.each([
    { indexCategories: [" Obscure "] },
    { indexCategories: ["Hidden"] },
    { priority: "low" as const },
    { priority: "hide_for_now" as const },
  ])("keeps excluded articles out of additional class lists for %j", (visibility) => {
    const excluded = { ...record("Excluded", "Oneirogen"), ...visibility };
    expect(publicHref.classification("psychoactive", "Oneirogen", excluded)).toBe("/substances");
    expect(publicHref.classification("chemical", "Morpholine derivative", excluded)).toBe("/chemical-classes");
    expect(publicHref.classification("chemical", "Benzodiazepine", excluded)).toBe("/chemical-classes/benzodiazepine");
    expect(resolveArticleClassCategory("psychoactive-oneirogen", [excluded])).toBeNull();
    expect(resolveArticleClassCategory("chemical-morpholine-derivative", [excluded])).toBeNull();
  });
});
