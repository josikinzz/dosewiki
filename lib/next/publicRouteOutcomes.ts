import "server-only";

import { substanceVisibility } from "@/schema/substance/substanceVisibilityPolicy";
import { slugify } from "@/utils/slug";

import {
  getPublicCategoryLayout,
  getPublicSubstances,
  type PublicCategoryLayout,
  type PublicSubstanceLookupEntry,
  type PublicSubstancePreview,
} from "@server/data/publicData";

export type PublicRouteEmptyState = {
  badge: string;
  title: string;
  description: string;
  icon: "lucide:search" | "lucide:search-x" | "lucide:file-search";
  footer?: string;
};

export type SubstancesLayoutRouteOutcome =
  | {
      route: "substances";
      state: "found";
      layout: PublicCategoryLayout;
      substances: PublicSubstanceLookupEntry[];
    }
  | { route: "substances"; state: "unavailable"; reason: "category-layout-unavailable" };

export const effectsIndexEmptyState: PublicRouteEmptyState = {
  badge: "No effects",
  title: "No effects found",
  description:
    "No subjective effects are published yet. They will appear here once the index is available.",
  icon: "lucide:search-x",
};

export const reportsIndexEmptyState: PublicRouteEmptyState = {
  badge: "No reports yet",
  title: "No experience reports found",
  description:
    "There aren't any public reports yet. Once reports are available, they'll appear here grouped by substance, title, or author.",
  icon: "lucide:file-search",
};

export const articlesIndexEmptyState: PublicRouteEmptyState = {
  badge: "No articles yet",
  title: "No published articles found",
  description:
    "There aren't any published Effect Index articles yet. Unlisted articles remain available only at their direct URLs.",
  icon: "lucide:file-search",
};

export const blogIndexEmptyState: PublicRouteEmptyState = {
  badge: "No posts yet",
  title: "No archived posts found",
  description:
    "The Effect Index blog archive is not available yet. The articles index carries the site's long-form writing in the meantime.",
  icon: "lucide:file-search",
};

export function listedSubstances(entries: readonly PublicSubstancePreview[]): PublicSubstanceLookupEntry[] {
  // Only the preview records carry the categories needed to screen public links.
  return entries
    .filter((entry) => substanceVisibility(entry) === "public"
      && !entry.indexCategories.some((category) => slugify(category) === "obscure"))
    .map(({ slug, title, priority }) => ({ slug, name: title, priority }));
}

export async function getSubstancesLayoutRouteOutcome(): Promise<SubstancesLayoutRouteOutcome> {
  const [layout, entries] = await Promise.all([getPublicCategoryLayout(), getPublicSubstances()]);

  if (!layout) {
    return {
      route: "substances",
      state: "unavailable",
      reason: "category-layout-unavailable",
    };
  }

  return { route: "substances", state: "found", layout, substances: listedSubstances(entries) };
}
