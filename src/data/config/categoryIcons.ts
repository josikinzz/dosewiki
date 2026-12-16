import { iconFamilyKeys, iconSlug } from "../../utils/josieIcons";
import { slugify } from "../../utils/slug";
import { chemicalClassCandidates } from "./categoryLinks";
import type { IconName } from "@/components/common/Icon";

export const DEFAULT_CATEGORY_ICON: IconName = "lucide:layers";

export const CATEGORY_ICON_KEYS: readonly string[] = iconFamilyKeys("class")
  .sort()
  .flatMap((label) => (label.includes("-") ? [label, label.replace(/-/g, " ")] : [label]));

export function getChemicalClassIcon(label: string): IconName | undefined {
  // A mixed section can borrow the racetam glyph without linking the whole list there.
  const iconLabel = slugify(label) === "racetam-and-peptide-like" ? "racetam" : label;
  for (const key of chemicalClassCandidates(iconLabel)) {
    const name = `chemical-class:${key}`;
    if (iconSlug(name)) return name;
  }
  return undefined;
}

export function resolveCategoryIcon(key: string, categoryKey?: string): IconName | undefined {
  const base = key.trim().replace(/\s*\([^)]*\)$/, "");
  if (categoryKey === "opioid" && base === "mynaui:danger-hexagon") return "class:opioid";
  const name = base.includes(":") ? base : `class:${slugify(base)}`;
  return iconSlug(name) ? name : undefined;
}

export function getCategoryIcon(key: string, categoryKey?: string): IconName {
  return resolveCategoryIcon(key, categoryKey) ?? DEFAULT_CATEGORY_ICON;
}

export function getSubstanceSectionIcon(sectionName: string): IconName | undefined {
  const normalized = sectionName.trim().toLowerCase();
  if (
    normalized === "common" ||
    normalized === "general" ||
    normalized === "miscellaneous" ||
    normalized.startsWith("other ")
  ) {
    return undefined;
  }
  return getChemicalClassIcon(sectionName);
}
