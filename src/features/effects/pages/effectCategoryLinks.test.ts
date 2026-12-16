import { expect, it } from "vitest";
import { INITIAL_DRUG_CLASS_SECTION_LIMIT } from "@/components/pages/categoryPageContents";
import { DRUG_CLASS_CONTENT } from "@/data/drugClassContent";
import { CATEGORY_SLUG_TO_TAG_GROUPS, EFFECT_CATEGORY_DEFINITIONS, getEffectCategoryDefinition } from "@/data/effectCategoryDefinitions";
import { buildEffectCategoryGroups } from "./effectCategoryGroups";
import { effectCategoryHref, effectSubcategoryHref, resolveEffectCategoryHref } from "./effectCategoryLinks";
import { FLAT_CATEGORIES, PARENT_CATEGORIES } from "./effectsIndexConfig";

it("gives every configured effect panel and named section a registered destination", () => {
  const destinations = new Set<string | undefined>();
  for (const parent of PARENT_CATEGORIES) {
    destinations.add(effectCategoryHref(parent.routeSlug));
    for (const sub of parent.subcategories) {
      if (!sub.title) continue;
      const href = effectSubcategoryHref(parent.routeSlug, sub);
      expect(resolveEffectCategoryHref(sub.title, parent.title)).toBe(href);
      destinations.add(href);
    }
  }
  for (const flat of FLAT_CATEGORIES) {
    const href = effectCategoryHref(flat.routeSlug, flat.anchor);
    expect(destinations.has(href), flat.key).toBe(true);
  }
  for (const drugClass of DRUG_CLASS_CONTENT) {
    for (const section of drugClass.sections?.slice(INITIAL_DRUG_CLASS_SECTION_LIMIT) ?? []) {
      destinations.add(resolveEffectCategoryHref(section.title));
    }
  }
  for (const href of destinations) {
    expect(href).toMatch(/^\/effects\/category\/[a-z-]+(?:#(?:smell|taste))?$/);
    const slug = href!.split("/").pop()!.split("#")[0];
    expect(getEffectCategoryDefinition(slug), slug).toBeDefined();
    expect(CATEGORY_SLUG_TO_TAG_GROUPS[slug], slug).toBeDefined();
  }
  for (const { slug, name } of EFFECT_CATEGORY_DEFINITIONS) {
    expect(resolveEffectCategoryHref(slug)).toBe(effectCategoryHref(slug));
    expect(resolveEffectCategoryHref(name)).toBe(effectCategoryHref(slug));
  }
});

it.each([["gustatory", "taste"], ["olfactory", "smell"]])(
  "keeps the %s link and fragment when only one sense has matching effects",
  (tag, id) => {
    const categorySlug = "smell-and-taste-effects";
    const effects = [{ name: "Effect", slug: "effect", tags: [tag] }];
    const groups = buildEffectCategoryGroups({ categorySlug, effects });
    expect(groups.map((group) => group.id)).toEqual([id]);
    expect(resolveEffectCategoryHref(`${tag} effects`)).toBe(`/effects/category/${categorySlug}#${id}`);
  },
);

it("does not guess destinations for ambiguous or synthetic headings", () => {
  expect(resolveEffectCategoryHref("Amplifications")).toBeUndefined();
  expect(resolveEffectCategoryHref("Suppressions", "Other")).toBeUndefined();
  expect(resolveEffectCategoryHref("Other effects")).toBeUndefined();
  expect(resolveEffectCategoryHref("Enhancements", "Visual")).toBe("/effects/category/visual-amplifications");
  expect(resolveEffectCategoryHref("Visual Enhancements")).toBe("/effects/category/visual-amplifications");
  expect(resolveEffectCategoryHref("Uncomfortable Effects")).toBe("/effects/category/uncomfortable-physical-effects");
  expect(resolveEffectCategoryHref("Sensory")).toBe("/effects/group/sensory");
});
