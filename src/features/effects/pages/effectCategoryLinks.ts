import { EFFECT_CATEGORY_DEFINITIONS } from "@/data/effectCategoryDefinitions";
import { effectIndexViewPath } from "@/utils/indexViewRoutes";
import { publicHref } from "@/utils/publicHref";
import { resolveSubcategorySlug } from "./effectCategoryGroups";
import {
  FLAT_CATEGORIES,
  normalizeCategoryLabel,
  PARENT_CATEGORIES,
  type SubcategoryConfig,
} from "./effectsIndexConfig";

export function effectCategoryHref(routeSlug: string, anchor?: string): string {
  const href = publicHref.effectCategory(routeSlug);
  return anchor ? `${href}#${anchor}` : href;
}

export function effectSubcategoryHref(parentSlug: string, subcategory: SubcategoryConfig) {
  const slug = resolveSubcategorySlug(subcategory.tags, parentSlug);
  if (slug) return publicHref.effectCategory(slug);
  if (subcategory.anchor) return effectCategoryHref(parentSlug, subcategory.anchor);
}

function parentCategory(label: string) {
  const key = normalizeCategoryLabel(label);
  return PARENT_CATEGORIES.find((category) =>
    [category.key, category.title, category.displayTitle].some(
      (value) => value && normalizeCategoryLabel(value) === key,
    ),
  );
}

/** Resolve source headings before translation. Unscoped labels such as “Suppressions” are ambiguous. */
export function resolveEffectCategoryHref(label: string, parentLabel?: string): string | undefined {
  const key = normalizeCategoryLabel(label);
  if (!key) return undefined;

  const parent = parentLabel && parentCategory(parentLabel);
  if (parent) {
    // Legacy guides called visual amplifications “enhancements”.
    const subKey = parent.key === "visual" && key === "enhancements" ? "amplifications" : key;
    const subcategory = parent.subcategories.find(
      (sub) => sub.title && normalizeCategoryLabel(sub.title) === subKey,
    );
    if (subcategory) return effectSubcategoryHref(parent.routeSlug, subcategory);
  }

  const category = parentCategory(label);
  if (category) return publicHref.effectCategory(category.routeSlug);
  if (key === "sensory" || key === "sensory effects") return effectIndexViewPath("sensory");
  if (key === "visual enhancements") return publicHref.effectCategory("visual-amplifications");
  // The class guides use the shorter name for uncomfortable physical effects.
  if (key === "uncomfortable effects") return publicHref.effectCategory("uncomfortable-physical-effects");

  const definition = EFFECT_CATEGORY_DEFINITIONS.find((entry) =>
    normalizeCategoryLabel(entry.name) === key || normalizeCategoryLabel(entry.slug) === key,
  );
  if (definition) return publicHref.effectCategory(definition.slug);

  const matches = FLAT_CATEGORIES.filter((entry) =>
    [entry.key, entry.title, entry.anchor, entry.anchor && `${entry.key} effects`].some(
      (value) => value && normalizeCategoryLabel(value) === key,
    ),
  );
  if (matches.length !== 1) return undefined;
  return effectCategoryHref(matches[0].routeSlug, matches[0].anchor);
}
