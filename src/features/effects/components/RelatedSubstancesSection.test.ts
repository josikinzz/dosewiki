import { describe, expect, it } from "vitest";
import type { DosageCategoryGroup } from "@/data/builders/library";
import { icons } from "@/utils/iconNames";
import { countRelatedSubstances } from "./RelatedSubstancesSection";

const drug = (slug: string) => ({ name: slug, slug });
const group = (key: string, drugs: string[], sections?: string[][]): DosageCategoryGroup => ({
  key,
  name: key,
  icon: icons.substanceIndex,
  total: drugs.length,
  drugs: drugs.map(drug),
  ...(sections ? { sections: sections.map((slugs, index) => ({ name: `Section ${index}`, drugs: slugs.map(drug) })) } : {}),
});

describe("countRelatedSubstances", () => {
  it("counts a substance listed in several categories once", () => {
    const groups = [group("psychedelics", ["6-apb", "lsd"]), group("entactogens", ["6-apb", "mdma"])];
    expect(countRelatedSubstances(groups)).toBe(3);
  });

  it("counts what the reader can see when a category is split into sections", () => {
    const groups = [group("tryptamines", ["dmt"], [["5-meo-dipt", "psilocybin"], ["5-meo-dipt"]])];
    expect(countRelatedSubstances(groups)).toBe(2);
  });

  it("only counts substances with a public page", () => {
    const groups = [group("psychedelics", ["lsd", "unpublished"])];
    expect(countRelatedSubstances(groups, ["lsd"])).toBe(1);
  });
});
