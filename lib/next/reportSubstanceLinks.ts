import type { TripReportSubstance } from "@/types/tripReport";
import { publicHref } from "@/utils/publicHref";
import { slugify } from "@/utils/slug";
import { substanceRouteAliases } from "./substanceRouteAliases";

// These are article names or synonyms. Artwork can be shared by related
// substances, so an icon match alone cannot identify an article.
const reportAliases = new Map<string, string>([
  ...Object.entries(substanceRouteAliases),
  ["dck", "deschloroketamine"],
  ["2f-dck", "2-fluorodeschloroketamine"],
  ["mxe", "methoxetamine"],
  ["dph", "diphenhydramine"],
  ["o-dsmt", "o-desmethyltramadol"],
  ["nitrous-oxide", "nitrous"],
  ["salvia-divinorum", "salvia"],
  ["datura-stramonium", "datura"],
  ["psilocybin-mushroom", "psilocybin-mushrooms"],
]);

export function buildReportSubstanceLinks(
  substances: readonly Pick<TripReportSubstance, "name">[],
  articles: readonly { slug: string; name: string }[],
): Record<string, string> {
  const byName = new Map<string, string | null>();
  const slugs = new Set<string>();
  for (const { slug, name } of articles) {
    slugs.add(slug);
    const key = slugify(name);
    byName.set(key, byName.has(key) ? null : slug);
  }
  const links: Record<string, string> = {};
  for (const { name } of substances) {
    const key = slugify(name);
    if (!key) continue;
    const slug = slugs.has(key) ? key
      : byName.has(key) ? byName.get(key) : reportAliases.get(key);
    if (slug && slugs.has(slug)) {
      links[name.trim()] = publicHref.substance(slug);
    }
  }
  return links;
}
