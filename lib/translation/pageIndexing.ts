import "server-only";

import { cache } from "react";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import { PUBLIC_LOCALES } from "../../src/i18n/localeRegistry.mjs";
import { segmentHash } from "../../scripts/translation/segment-manifest.mjs";
import {
  getPublicEffectIndexArticles,
  getPublicEffects,
  getPublicReplications,
  getPublicReports,
} from "../data/publicData";
import { publicDataCache } from "../data/publicData.cache";
import {
  PUBLIC_DATA_CACHE_TAGS,
  publicEffectTag,
  publicReplicationTranslationTag,
  publicSubstanceTranslationTag,
} from "../data/publicData.cacheTags";
import { getPublicRoutePlan, type PublicRoutePlan } from "../next/publicRoutePlan";
import { parseTranslationJobSlug, translationJobSlug, type TranslationRecordKind } from "./liveTranslation";

export type TranslatedPage = { kind: TranslationRecordKind; slug: string; locale: string };

export type IndexCandidate = { kind: TranslationRecordKind; slug: string; title: string; listed: boolean };

export type PageTranslationCoverage = { locale: string; jobSlug: string; total: number; translated: number; titleMissing: boolean };

export const INDEXABLE_TRANSLATED_SHARE = { numerator: 9, denominator: 10 } as const;

const PAGE_PREFIX: Readonly<Record<TranslationRecordKind, string>> = {
  article: "", effect: "/effects", report: "/reports", library: "/articles", replication: "/replications", profile: "/contributors",
};

const INDEXED_ROUTE_FAMILIES = {
  article: "substances",
  effect: "effects",
  report: "reports",
  library: "articles",
  replication: "replications",
} as const satisfies Partial<Record<TranslationRecordKind, keyof PublicRoutePlan["families"]>>;

type IndexedKind = keyof typeof INDEXED_ROUTE_FAMILIES;

const INDEXED_KINDS = Object.keys(INDEXED_ROUTE_FAMILIES) as IndexedKind[];

const INDEXABLE_PAGES_REVALIDATE_SECONDS = 300;

export function translatedPagePath(kind: TranslationRecordKind, slug: string): string {
  return `${PAGE_PREFIX[kind]}/${kind === "profile" ? slug.toLowerCase() : slug}`;
}

export function isServedInLocale(coverage: Pick<PageTranslationCoverage, "total" | "translated" | "titleMissing">): boolean {
  if (coverage.total <= 0 || coverage.titleMissing) return false;
  return coverage.translated * INDEXABLE_TRANSLATED_SHARE.denominator >= coverage.total * INDEXABLE_TRANSLATED_SHARE.numerator;
}

const COVERAGE_SQL = `
  WITH pages AS (
    SELECT p.job_slug, p.title_hash FROM UNNEST($1::text[], $2::text[]) AS p(job_slug, title_hash)
  )
  SELECT l.locale, p.job_slug AS "jobSlug", COUNT(*)::int AS "total", COUNT(s."hash")::int AS "translated",
         COALESCE(BOOL_OR(r."hash" = p.title_hash AND s."hash" IS NULL), false) AS "titleMissing"
    FROM pages p
    JOIN "translationRecordSegments" r ON r."slug" = p.job_slug
    CROSS JOIN UNNEST($3::text[]) AS l(locale)
    LEFT JOIN "translationSegments" s ON s."locale" = l.locale AND s."hash" = r."hash"
   GROUP BY l.locale, p.job_slug`;

export async function readPageTranslationCoverage(
  candidates: readonly IndexCandidate[],
  locales: readonly string[],
): Promise<PageTranslationCoverage[]> {
  if (candidates.length === 0 || locales.length === 0) return [];
  return getPostgresClient().sql<PageTranslationCoverage>(COVERAGE_SQL, [
    candidates.map((candidate) => translationJobSlug(candidate.kind, candidate.slug)),
    candidates.map((candidate) => (candidate.title ? segmentHash(candidate.title) : "")),
    [...locales],
  ]);
}

type TranslatedTitles = Partial<Record<IndexedKind, ReadonlyMap<string, string>>>;

async function translatedTitles(): Promise<TranslatedTitles> {
  const [effects, reports, articles, replications] = await Promise.all([
    getPublicEffects(),
    getPublicReports(),
    getPublicEffectIndexArticles(),
    getPublicReplications(),
  ]);
  const titles = <T extends { slug?: string | null }>(rows: readonly T[], title: (row: T) => string | undefined) =>
    new Map(rows.flatMap((row) => (row.slug ? [[row.slug, title(row) ?? ""] as const] : [])));
  return {
    effect: titles(effects, (row) => row.name),
    report: titles(reports, (row) => row.title),
    library: titles(articles, (row) => row.title),
    replication: titles(replications, (row) => row.title),
  };
}

function candidateFrom(kind: IndexedKind, entry: PublicRoutePlan["families"][keyof PublicRoutePlan["families"]][number], titles: TranslatedTitles): IndexCandidate | null {
  const listed = entry.includeInSitemap !== false;
  if (!listed && kind !== "article") return null;
  const params = entry.params as Record<string, string>;
  const slug = kind === "effect" ? params.effectSlug : params.slug;
  return slug ? { kind, slug, title: titles[kind]?.get(slug) ?? "", listed } : null;
}

export function indexCandidatesFrom(
  plan: Pick<PublicRoutePlan, "families">,
  titles: TranslatedTitles,
): IndexCandidate[] {
  return INDEXED_KINDS.flatMap((kind) =>
    plan.families[INDEXED_ROUTE_FAMILIES[kind]].flatMap((entry) => {
      const candidate = candidateFrom(kind, entry, titles);
      return candidate ? [candidate] : [];
    }),
  );
}

export type IndexablePageSet = { jobSlugs: string[]; listed: string; locales: Record<string, string> };

export function indexablePageSetFrom(
  candidates: readonly IndexCandidate[],
  coverage: readonly PageTranslationCoverage[],
  locales: readonly string[],
): IndexablePageSet {
  const served = new Set(coverage.filter(isServedInLocale).map((row) => `${row.locale}\u0000${row.jobSlug}`));
  const jobSlugs = candidates.map((candidate) => translationJobSlug(candidate.kind, candidate.slug));
  return {
    jobSlugs,
    listed: candidates.map((candidate) => (candidate.listed ? "1" : "0")).join(""),
    locales: Object.fromEntries(locales.map((locale) => [
      locale,
      jobSlugs.map((jobSlug) => (served.has(`${locale}\u0000${jobSlug}`) ? "1" : "0")).join(""),
    ])),
  };
}

const readIndexablePageSet = publicDataCache(
  async (): Promise<IndexablePageSet> => {
    const [plan, titles] = await Promise.all([getPublicRoutePlan(), translatedTitles()]);
    const candidates = indexCandidatesFrom(plan, titles);
    const locales = PUBLIC_LOCALES.map((locale) => locale.code);
    return indexablePageSetFrom(candidates, await readPageTranslationCoverage(candidates, locales), locales);
  },
  ["translation-indexable-pages-v4"],
  { revalidate: INDEXABLE_PAGES_REVALIDATE_SECONDS },
);

export type IndexableTranslatedPage = TranslatedPage & { listed: boolean };

type IndexablePageIndex = { pages: IndexableTranslatedPage[]; localesByJobSlug: Map<string, string[]> };

const readIndexablePageIndex = cache(async (): Promise<IndexablePageIndex> => {
  const set = await readIndexablePageSet();
  const pages: IndexableTranslatedPage[] = [];
  const localesByJobSlug = new Map<string, string[]>();
  for (const locale of PUBLIC_LOCALES) {
    const flags = set.locales[locale.code] ?? "";
    set.jobSlugs.forEach((jobSlug, index) => {
      if (flags[index] !== "1") return;
      const { kind, slug } = parseTranslationJobSlug(jobSlug);
      pages.push({ kind, slug, locale: locale.code, listed: set.listed[index] === "1" });
      localesByJobSlug.set(jobSlug, [...(localesByJobSlug.get(jobSlug) ?? []), locale.code]);
    });
  }
  return { pages, localesByJobSlug };
});

export async function getIndexableTranslatedPages(): Promise<IndexableTranslatedPage[]> {
  return (await readIndexablePageIndex()).pages;
}

export async function getMirrorSitemapIndexablePages(locale: string): Promise<IndexableTranslatedPage[]> {
  return (await getIndexableTranslatedPages()).filter((page) => page.locale === locale && page.listed);
}

export async function indexableLocalesFor(kind: TranslationRecordKind, slug: string): Promise<string[]> {
  return (await readIndexablePageIndex()).localesByJobSlug.get(translationJobSlug(kind, slug)) ?? [];
}

function isIndexedKind(kind: TranslationRecordKind): kind is IndexedKind {
  return kind in INDEXED_ROUTE_FAMILIES;
}

export function pageCoverageTags(kind: TranslationRecordKind, slug: string): string[] {
  switch (kind) {
    case "article":
      return PUBLIC_LOCALES.map((locale) => publicSubstanceTranslationTag(locale.code, slug));
    case "replication":
      return PUBLIC_LOCALES.map((locale) => publicReplicationTranslationTag(locale.code, slug));
    case "effect":
      return [publicEffectTag(slug)];
    case "report":
      return [PUBLIC_DATA_CACHE_TAGS.reports];
    case "library":
      return [PUBLIC_DATA_CACHE_TAGS.articles];
    default:
      return [];
  }
}

const readServedLocalesForPage = publicDataCache(
  async (kind: TranslationRecordKind, slug: string): Promise<string[]> => {
    if (!isIndexedKind(kind)) return [];
    const [plan, titles] = await Promise.all([getPublicRoutePlan(), translatedTitles()]);
    const match = (entry: { params: Record<string, string | string[]> }) =>
      (kind === "effect" ? entry.params.effectSlug : entry.params.slug) === slug;
    const entry = plan.families[INDEXED_ROUTE_FAMILIES[kind]].find(match);
    const candidate = entry ? candidateFrom(kind, entry, titles) : null;
    if (!candidate) return [];
    const locales = PUBLIC_LOCALES.map((locale) => locale.code);
    return (await readPageTranslationCoverage([candidate], locales)).filter(isServedInLocale).map((row) => row.locale);
  },
  ["translation-page-served-locales-v1"],
  { revalidate: INDEXABLE_PAGES_REVALIDATE_SECONDS, tags: pageCoverageTags },
);

export function servedLocalesForPage(kind: TranslationRecordKind, slug: string): Promise<string[]> {
  return readServedLocalesForPage(kind, slug);
}
