import "server-only";

import type { MetadataRoute } from "next";
import {
  getPublicRouteSource,
  getPublicRouteSitemapPaths,
} from "./publicRoutePlan";
import { buildPublicSitemapEntry, PUBLIC_SITE, type PublicSiteIdentity } from "./publicSite";
import { englishSitemapAlternates, englishSitemapAlternatesByPath, mirrorSitemapPages } from "./translatedPageIndexing";
import {
  getPublicEffectIndexPosts,
  getPublishedEffectIndexArticles,
} from "@server/data/publicData";
import {
  isEffectIndex,
  isFlavorRouteEnabled,
  SITE_FLAVOR_CONFIG,
  type FlavorGatedRoute,
  type SiteFlavorConfig,
} from "../../src/config/siteFlavor";
import {
  getPublicRoutePath,
  type PublicRouteIdentity,
} from "../../src/utils/publicRouteIdentity";
import {
  EFFECT_INDEX_VIEW_PARAMS,
  REPORTS_INDEX_VIEW_PARAMS,
  SUBSTANCE_INDEX_VIEW_PARAMS,
  effectIndexViewPath,
  reportsIndexViewPath,
  substanceIndexViewPath,
} from "../../src/utils/indexViewRoutes";

// Self-canonical index views (/substances/group/*, /effects/group/*,
// /reports/group/*); each is a static, indexable route.
export const INDEX_VIEW_SITEMAP_PATHS: readonly string[] = [
  ...SUBSTANCE_INDEX_VIEW_PARAMS.map(({ view }) => substanceIndexViewPath(view)),
  ...EFFECT_INDEX_VIEW_PARAMS.map(({ view }) => effectIndexViewPath(view)),
  ...REPORTS_INDEX_VIEW_PARAMS.map(({ view }) => reportsIndexViewPath(view)),
];

function validDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// lastModified from dates already present in the route source; no reads.
export function buildSitemapLastModified(records: {
  articles: ReadonlyArray<{ slug: string; kind?: string; publicationDate?: string }>;
  reports: ReadonlyArray<{ slug: string; publishedAt?: string }>;
  replications: ReadonlyArray<{ slug: string; created_at?: string }>;
}): Map<string, Date> {
  const dates = new Map<string, Date>();
  for (const article of records.articles) {
    const date = validDate(article.publicationDate);
    if (!date) continue;
    dates.set(getPublicRoutePath(article.kind === "blog"
      ? { family: "blogPost", params: { slug: article.slug } }
      : { family: "article", params: { slug: article.slug } }), date);
  }
  for (const report of records.reports) {
    const date = validDate(report.publishedAt);
    if (date) dates.set(getPublicRoutePath({ family: "report", params: { slug: report.slug } }), date);
  }
  for (const replication of records.replications) {
    const date = validDate(replication.created_at);
    if (date) dates.set(getPublicRoutePath({ family: "replication", params: { slug: replication.slug } }), date);
  }
  return dates;
}

const FLAVOR_GATED_STATIC_ROUTES = [
  { route: "donate", family: "donate" },
  { route: "contact", family: "contact" },
  { route: "discord", family: "discord" },
  { route: "copyrightDisclaimer", family: "copyrightDisclaimer" },
] as const satisfies readonly {
  route: FlavorGatedRoute;
  family: Extract<
    PublicRouteIdentity,
    { family: "donate" | "contact" | "discord" | "copyrightDisclaimer" }
  >["family"];
}[];

export type FlavorGatedSitemapInput = {
  blogPostSlugs: readonly string[];
};

export function buildFlavorGatedSitemapPaths(
  input: FlavorGatedSitemapInput,
  config: SiteFlavorConfig = SITE_FLAVOR_CONFIG,
): string[] {
  const paths: string[] = [];

  if (isFlavorRouteEnabled("blog", config)) {
    paths.push(getPublicRoutePath({ family: "blog" }));

    for (const slug of input.blogPostSlugs) {
      if (slug) {
        paths.push(getPublicRoutePath({ family: "blogPost", params: { slug } }));
      }
    }
  }

  for (const { route, family } of FLAVOR_GATED_STATIC_ROUTES) {
    if (isFlavorRouteEnabled(route, config)) {
      paths.push(getPublicRoutePath({ family }));
    }
  }

  if (isEffectIndex(config)) {
    paths.push(getPublicRoutePath({ family: "documentationStyleGuide" }));
  }

  return paths;
}

async function loadFlavorGatedSitemapInput(
  config: SiteFlavorConfig,
): Promise<FlavorGatedSitemapInput> {
  if (!isFlavorRouteEnabled("blog", config)) {
    return { blogPostSlugs: [] };
  }

  if (isEffectIndex(config)) {
    const posts = await getPublicEffectIndexPosts();
    return { blogPostSlugs: posts.map((post) => post.slug) };
  }

  const rows = await getPublishedEffectIndexArticles();

  return {
    blogPostSlugs: rows.filter((row) => row.kind === "blog").map((row) => row.slug),
  };
}

export async function buildSitemapEntries(
  site: PublicSiteIdentity = PUBLIC_SITE,
  config: SiteFlavorConfig = SITE_FLAVOR_CONFIG,
): Promise<MetadataRoute.Sitemap> {
  const [source, flavorInput] = await Promise.all([
    getPublicRouteSource(),
    loadFlavorGatedSitemapInput(config),
  ]);
  const { plan } = source;
  const alternates = await englishSitemapAlternatesByPath(source);
  const lastModified = buildSitemapLastModified(source.records);

  return [...new Set([
    ...getPublicRouteSitemapPaths(plan),
    ...INDEX_VIEW_SITEMAP_PATHS,
    ...buildFlavorGatedSitemapPaths(flavorInput, config),
  ])].map((pathname) => {
    const entry = buildPublicSitemapEntry(pathname, site);
    const modified = lastModified.get(pathname);
    const dated = modified ? { ...entry, lastModified: modified } : entry;
    const languages = englishSitemapAlternates(pathname, alternates);
    return languages ? { ...dated, alternates: { languages } } : dated;
  });
}

export async function buildMirrorSitemapEntries(localeCode: string): Promise<MetadataRoute.Sitemap> {
  return (await mirrorSitemapPages(localeCode)).map(({ url, languages }) => ({
    url,
    changeFrequency: "weekly",
    priority: 0.8,
    ...(languages ? { alternates: { languages } } : {}),
  }));
}
