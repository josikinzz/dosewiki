import { substanceIndexViewFromSlug } from "@/utils/indexViewRoutes";
import { publicHref } from "@/utils/publicHref";
import { getPublicRoutePath } from "@/utils/publicRouteIdentity";
import { slugify } from "@/utils/slug";
import { CHEMICAL_CLASS_KEYS, resolveChemicalClassKey } from "../indexes/chemicalClassLookup";

const sectionAliases = new Map([
  ["fentanyl-analogue", "anilidopiperidine"],
  ["modafinil-like", "diphenylmethanethiol"],
]);

/** Both icons and links use the original layout label, before translation. */
export function chemicalClassCandidates(label: string): string[] {
  const slug = slugify(label);
  if (!slug) return [];
  const candidates = [slug];
  if (slug.length > 3 && slug.endsWith("s") && !slug.endsWith("ss")) {
    candidates.push(slug.slice(0, -1));
    if (slug.endsWith("es") && slug.length > 4) {
      candidates.push(slug.slice(0, -2));
    }
  }
  return candidates.map((key) => resolveChemicalClassKey(key) ?? sectionAliases.get(key) ?? key);
}

export function substanceSectionHref(name: string): string | undefined {
  // Some labels, such as Z-drugs, have an icon but no node in the class tree.
  const classKey = chemicalClassCandidates(name).find((key) => CHEMICAL_CLASS_KEYS.includes(key));
  return classKey ? getPublicRoutePath({ family: "chemicalClass", params: { classKey } }) : undefined;
}

export function structurePanelHref(key: string): string | undefined {
  // The atypical hallucinogen and miscellaneous lists have no individual tabs.
  if (key === "hallucinogen" || key === "miscellaneous" || substanceIndexViewFromSlug(key) === key) {
    return publicHref.category(key);
  }
  const href = publicHref.classification("psychoactive", key);
  return href === publicHref.substances() ? undefined : href;
}

// An editorial grouping can have a precise destination without being a tree node.
// Class pages render a separate card for each non-empty group, in the source language.
export function classSectionHref(name: string, parentHref?: string): string | undefined {
  const sectionKey = slugify(name);
  return substanceSectionHref(name) ??
    (sectionKey && parentHref ? `${parentHref}#${sectionKey}-list-heading` : undefined);
}
