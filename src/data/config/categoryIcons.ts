import { iconFamilyKeys, iconSlug } from "../../utils/josieIcons";
import { slugify } from "../../utils/slug";
import { resolveChemicalClassKey } from "../indexes/chemicalClassLookup";
import type { IconName } from "@/components/common/Icon";

export const DEFAULT_CATEGORY_ICON: IconName = "lucide:layers";

export const CATEGORY_ICON_KEYS: readonly string[] = iconFamilyKeys("class")
  .sort()
  .flatMap((label) => (label.includes("-") ? [label, label.replace(/-/g, " ")] : [label]));

const CHEMICAL_CLASS_SECTION_ALIASES: Readonly<Record<string, string>> = {
  "fentanyl-analogue": "anilidopiperidine",
  "modafinil-like": "diphenylmethanethiol",
  "racetam-and-peptide-like": "racetam",
};

function chemicalClassCandidates(label: string): string[] {
  const slug = slugify(label);
  if (!slug) return [];
  const candidates = [slug];
  if (slug.length > 3 && slug.endsWith("s") && !slug.endsWith("ss")) {
    candidates.push(slug.slice(0, -1));
    if (slug.endsWith("es") && slug.length > 4) {
      candidates.push(slug.slice(0, -2));
    }
  }
  return candidates;
}

export function getChemicalClassIcon(label: string): IconName | undefined {
  for (const candidate of chemicalClassCandidates(label)) {
    const key =
      resolveChemicalClassKey(candidate) ??
      CHEMICAL_CLASS_SECTION_ALIASES[candidate] ??
      candidate;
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

export function getSubstanceSectionIcon(sectionName: string, classIcon: IconName): IconName {
  const fallback = classIcon || DEFAULT_CATEGORY_ICON;
  const normalized = sectionName.trim().toLowerCase();
  if (normalized === "common" || normalized === "general") {
    return fallback;
  }
  return getChemicalClassIcon(sectionName) ?? resolveCategoryIcon(sectionName) ?? fallback;
}
