import { getCategoryIcon } from "../config/categoryIcons";
import { orderIndexSections, sectionConventionRank } from "./indexSectionOrder";
import type { CategoryDetail, CategoryDetailGroup, DrugListEntry } from "./library";
import type { ManualCategoryDefinition } from "./manualIndexLoader";

// Common is a shortcut, so a substance can still belong to every named family.
// Only "Other" is a remainder. Keep the editor's order within each tier.
function presentSubstanceSections(sections: readonly CategoryDetailGroup[]): CategoryDetailGroup[] {
  const listed = new Set<string>();
  return orderIndexSections(sections).flatMap(({ name, drugs }) => {
    const remainder = sectionConventionRank(name) === 2;
    const seen = new Set<string>();
    const entries = drugs.filter(({ slug }) => {
      if (seen.has(slug) || (remainder && listed.has(slug))) return false;
      seen.add(slug);
      listed.add(slug);
      return true;
    });
    return entries.length ? [{ name, drugs: entries }] : [];
  });
}

export function hasCommonShortcuts(groups: readonly CategoryDetailGroup[]): boolean {
  const common = groups.find(({ name }) => name.trim().toLowerCase() === "common");
  if (!common) return false;
  const shortcuts = new Set(common.drugs.map(({ slug }) => slug));
  return groups.some(({ name, drugs }) =>
    sectionConventionRank(name) === 1 && drugs.some(({ slug }) => shortcuts.has(slug)),
  );
}

export function buildSubstanceClassDetail(
  category: ManualCategoryDefinition,
  resolveDrug: (slug: string) => DrugListEntry | null,
): CategoryDetail & { hasSections: boolean } {
  const resolveList = (slugs: string[]) =>
    slugs.map(resolveDrug).filter((drug): drug is DrugListEntry => drug !== null);
  const sections = category.sections.map((section) => ({
    name: section.label,
    drugs: resolveList(section.drugs),
  }));
  const topLevel = resolveList(category.drugs);
  const groups = presentSubstanceSections([
    { name: "General", drugs: topLevel },
    ...sections,
  ]);
  const hasSections = groups.length > (topLevel.length ? 1 : 0);
  if (!hasSections && groups.length) groups[0].name = category.label;

  return {
    definition: {
      key: category.key,
      name: category.label,
      icon: getCategoryIcon(category.iconKey, category.key),
      fallback: category.key === "miscellaneous",
    },
    total: new Set(groups.flatMap(({ drugs }) => drugs.map(({ slug }) => slug))).size,
    groups,
    hasSections,
  };
}
