import { describe, expect, it } from "vitest";
import { fullArticleWithDosage, minimalArticle } from "@/test/fixtures/articles";
import { projectArticleNormalization } from "./articleNormalization";
import { resolveSubstanceClassDetail } from "./libraryBuilderCategories";
import { parseManualConfig, type ManualCategoryDefinition } from "./manualIndexLoader";
import { projectManualIndexes } from "./manualIndexProjection";
import { buildSubstanceClassDetail, hasCommonShortcuts } from "./substanceIndexSections";

const drug = (slug: string) => ({ slug, name: slug.toUpperCase() });
const section = (label: string, ...drugs: string[]) => ({ key: label.toLowerCase(), label, drugs });
const category: ManualCategoryDefinition = {
  key: "psychedelic",
  label: "Psychedelics",
  iconKey: "psychedelic",
  drugs: [],
  sections: [],
};

describe("Substance Index class membership", () => {
  it("shares Common shortcuts without stealing family members or inflating totals", () => {
    const layout = {
      ...category,
      sections: [
        section("Tryptamine", "dmt", "dmt", "psilocin"),
        section("Other psychedelics", "lsd", "dmt"),
        section("Common", "lsd", "dmt"),
        section("Lysergamide", "lsd", "lsa"),
      ],
    };
    const original = structuredClone(layout);
    const detail = buildSubstanceClassDetail(layout, drug);
    expect(detail.groups).toEqual([
      { name: "Common", drugs: [drug("lsd"), drug("dmt")] },
      { name: "Tryptamine", drugs: [drug("dmt"), drug("psilocin")] },
      { name: "Lysergamide", drugs: [drug("lsd"), drug("lsa")] },
    ]);
    expect(detail.total).toBe(4);
    expect(hasCommonShortcuts(detail.groups)).toBe(true);
    expect(layout).toEqual(original);
  });

  it("uses Other as a remainder even when it comes first in the source", () => {
    const detail = buildSubstanceClassDetail({
      ...category,
      key: "antidepressant",
      label: "Antidepressant",
      sections: [
        section("Other antidepressants", "a", "lithium", "b", "c"),
        section("Common", "a", "b", "c"),
      ],
    }, drug);
    expect(detail.groups).toEqual([
      { name: "Common", drugs: [drug("a"), drug("b"), drug("c")] },
      { name: "Other antidepressants", drugs: [drug("lithium")] },
    ]);
    expect(detail.total).toBe(4);
    expect(hasCommonShortcuts(detail.groups)).toBe(false);
  });

  it("keeps legitimate overlaps across named families and separates top-level entries", () => {
    const detail = buildSubstanceClassDetail({
      ...category,
      drugs: ["a"],
      sections: [section("Z", "b"), section("A", "b", "c"), section("Other", "a", "b", "d")],
    }, drug);
    expect(detail.groups).toEqual([
      { name: "General", drugs: [drug("a")] },
      { name: "Z", drugs: [drug("b")] },
      { name: "A", drugs: [drug("b"), drug("c")] },
      { name: "Other", drugs: [drug("d")] },
    ]);
    expect(detail.total).toBe(4);
    expect(hasCommonShortcuts(detail.groups)).toBe(false);
  });

  it("distinguishes an empty layout, a flat list and one visible family", () => {
    const hidden = section("Missing", "unknown");
    const resolve = (slug: string) => slug === "unknown" ? null : drug(slug);
    expect(buildSubstanceClassDetail({ ...category, sections: [hidden] }, resolve)).toMatchObject({
      hasSections: false, total: 0, groups: [],
    });
    expect(buildSubstanceClassDetail({ ...category, drugs: ["a"], sections: [hidden, section("Other", "a")] }, resolve))
      .toMatchObject({ hasSections: false, total: 1, groups: [{ name: category.label, drugs: [drug("a")] }] });
    expect(buildSubstanceClassDetail({ ...category, sections: [hidden, section("A", "a")] }, resolve))
      .toMatchObject({ hasSections: true, total: 1, groups: [{ name: "A", drugs: [drug("a")] }] });
  });

  it("resolves names and aliases identically on class routes and in the full library", () => {
    const excluded = (title: string, index_categories: string[]) => ({
      ...minimalArticle,
      title,
      index_categories,
      identification: { ...minimalArticle.identification, common_name: title },
    });
    const { substanceBySlug } = projectArticleNormalization([
      fullArticleWithDosage,
      excluded("Obscure", [" Obscure "]),
      excluded("Hidden", ["Hidden"]),
      { ...excluded("Direct", []), priority: "low" as const },
    ]);
    const psychoactive = parseManualConfig({
      version: 1,
      categories: [{
        ...category,
        sections: [
          section("Common", "lsd", "LSD", "hidden", "direct", "obscure", "missing"),
          section("Lysergamide", "lsd"),
        ],
      }],
    });
    const detail = resolveSubstanceClassDetail(psychoactive.categories[0], substanceBySlug);
    const lsd = { ...drug("lsd"), alias: "Acid" };
    expect(detail.groups).toEqual([
      { name: "Common", drugs: [lsd] },
      { name: "Lysergamide", drugs: [lsd] },
    ]);
    expect(detail.total).toBe(1);
    const empty = { version: 1, categories: [], categoryMap: new Map() };
    const library = projectManualIndexes({
      substanceBySlug,
      configs: { psychoactive, chemical: empty, mechanism: empty },
      autoChemicalClassIndexGroups: [],
      autoMechanismIndexGroups: [],
    });
    expect(library.getCategoryDetail("Psychedelics")).toEqual(detail);
    expect(library.getCategoryDetail("psychedelic")).toEqual(detail);
    expect(library.getCategoryDetail("missing")).toBeNull();
    expect(library.dosageCategoryGroups[0].drugs).toEqual([lsd]);
  });
});
