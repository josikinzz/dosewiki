import "server-only";

import { cache } from "react";
import { connection } from "next/server";
import { resolveBuildSurface } from "../../scripts/build/build-surface.mjs";
import { resolveSiteFlavor } from "../../src/config/siteFlavor";
import type { LocaleCode } from "../../src/i18n/localeRegistry.mjs";
import { getPublicSubstanceLookup } from "../data/publicData";
import {
  EDITOR_DYNAMIC_PROBE,
  prerendersLocale,
  resolvePrerenderPolicy,
  selectStaticParams,
  type PrerenderBuild,
  type SubstancePrerenderPriority,
} from "./prerenderPolicy";
import { getPublicChemicalClassKeys } from "../data/publicChemicalClassIndex";
import {
  getPublicRouteParams,
  getPublicRoutePlan,
  type PublicRouteFamily,
  type PublicRoutePlan,
} from "./publicRoutePlan";
import { getSubstanceRouteAlias } from "./substanceRouteAliases";

export { EDITOR_DYNAMIC_PROBE } from "./prerenderPolicy";

export function routeStaticParams<Params>(
  probe: Params,
  load: () => readonly Params[] | Promise<readonly Params[]>,
): Promise<Params[]> {
  return selectStaticParams(resolveBuildSurface(), probe, load);
}

export async function renderEditorOnRequest(): Promise<void> {
  if (process.env.NEXT_PUBLIC_EDITOR_BUILD === "true") await connection();
}

type PublicRouteFamilyParams<Family extends PublicRouteFamily> =
  PublicRoutePlan["families"][Family][number]["params"];

const PUBLIC_ROUTE_FAMILY_PROBES: { readonly [Family in PublicRouteFamily]: PublicRouteFamilyParams<Family> } = {
  substances: { slug: EDITOR_DYNAMIC_PROBE },
  categories: { categoryKey: EDITOR_DYNAMIC_PROBE },
  effects: { effectSlug: EDITOR_DYNAMIC_PROBE },
  replications: { slug: EDITOR_DYNAMIC_PROBE },
  replicationArtists: { key: EDITOR_DYNAMIC_PROBE },
  effectCategories: { categorySlug: EDITOR_DYNAMIC_PROBE },
  psychoactiveSummaries: { summaryPath: [EDITOR_DYNAMIC_PROBE] },
  articles: { slug: EDITOR_DYNAMIC_PROBE },
  reports: { slug: EDITOR_DYNAMIC_PROBE },
  contributors: { profileKey: EDITOR_DYNAMIC_PROBE },
  mechanisms: { mechanismSlug: EDITOR_DYNAMIC_PROBE },
  mechanismQualifiers: { mechanismSlug: EDITOR_DYNAMIC_PROBE, qualifierSlug: EDITOR_DYNAMIC_PROBE },
};

const getStaticParamsFor = (family: PublicRouteFamily) =>
  cache(async () => getPublicRouteParams(await getPublicRoutePlan(), family));

export const getStaticEffectCategoryParams =
  getStaticParamsFor("effectCategories");

function currentPrerenderBuild(): PrerenderBuild {
  return { surface: resolveBuildSurface(), flavor: resolveSiteFlavor() };
}

// Public knowledge pages are prebuilt in every locale the build prerenders.
// Contributor profiles, search results and individual replication viewers
// stay on demand.
const getPublicPrerenderParamsFor = <Family extends PublicRouteFamily>(family: Family) =>
  cache((locale: LocaleCode = "en") =>
    routeStaticParams<PublicRouteFamilyParams<Family>>(PUBLIC_ROUTE_FAMILY_PROBES[family], async () => {
      if (!prerendersLocale(locale, currentPrerenderBuild())) return [];
      return getPublicRouteParams(await getPublicRoutePlan(), family);
    }));

export const getStaticReportParams = getPublicPrerenderParamsFor("reports");
export const getStaticEffectParams = getPublicPrerenderParamsFor("effects");
export const getStaticCategoryParams = getPublicPrerenderParamsFor("categories");
export const getStaticMechanismParams = getPublicPrerenderParamsFor("mechanisms");
export const getStaticMechanismQualifierParams = getPublicPrerenderParamsFor("mechanismQualifiers");
export const getStaticPsychoactiveSummaryParams = getPublicPrerenderParamsFor("psychoactiveSummaries");
export const getStaticArticleParams = getPublicPrerenderParamsFor("articles");

export const getStaticChemicalClassParams = cache((locale: LocaleCode = "en") =>
  routeStaticParams({ classKey: EDITOR_DYNAMIC_PROBE }, () =>
    prerendersLocale(locale, currentPrerenderBuild())
      ? getPublicChemicalClassKeys().map((classKey) => ({ classKey }))
      : []));

export type { SubstancePrerenderPriority } from "./prerenderPolicy";

const PRERENDERED_SUBSTANCE_PRIORITIES: readonly SubstancePrerenderPriority[] =
  resolvePrerenderPolicy("en", { surface: "public", flavor: "dosewiki" });

export type SubstancePrerenderCandidate = {
  slug: string;
  priority: SubstancePrerenderPriority;
};

export function selectPrerenderedSubstanceSlugs(
  candidates: readonly SubstancePrerenderCandidate[],
  priorities: readonly SubstancePrerenderPriority[] = PRERENDERED_SUBSTANCE_PRIORITIES,
): string[] {
  const wanted = new Set<string>(priorities);
  const selected = new Set<string>();

  for (const { slug, priority } of candidates) {
    if (!slug || !wanted.has(priority) || getSubstanceRouteAlias(slug)) {
      continue;
    }
    selected.add(slug);
  }

  return [...selected];
}

export const getStaticSubstanceParams = cache((locale: LocaleCode = "en") =>
  routeStaticParams({ slug: EDITOR_DYNAMIC_PROBE }, async () => {
    const tiers = resolvePrerenderPolicy(locale, currentPrerenderBuild());
    if (tiers.length === 0) return [];
    const lookup = await getPublicSubstanceLookup();
    return selectPrerenderedSubstanceSlugs(lookup, tiers).map((slug) => ({ slug }));
  }));
