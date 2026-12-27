import "server-only";

import { cache } from "react";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import { activeBuildCorpusSnapshot, type BuildCorpusSnapshot } from "@server/postgres/runtime/buildCorpusSnapshot";
import { PUBLIC_LOCALES } from "../../src/i18n/localeRegistry.mjs";
import { segmentHash } from "../../scripts/translation/segment-manifest.mjs";
import { isPublishableReplication } from "../../src/types/replications";
import {
  getPublicEffectBySlug,
  getPublicEffectIndexArticleBySlug,
  getPublicReplicationBySlug,
  getPublicReportBySlug,
} from "../data/publicData";
import { PUBLIC_DATA_CACHE_REVALIDATE_SECONDS, publicDataCache } from "../data/publicData.cache";
import { getPublicSubstanceBySlug } from "../data/publicData.substances";
import {
  PUBLIC_DATA_CACHE_TAGS,
  PUBLIC_TRANSLATED_PAGE_INDEX_TAG,
  publicEffectTag,
  publicReplicationTranslationTag,
  publicSubstanceTranslationTag,
} from "../data/publicData.cacheTags";
import type { PublicRoutePlan, PublicRouteSource } from "../next/publicRoutePlan";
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

const INDEXABLE_PAGES_REVALIDATE_SECONDS = 3600;

const PAGE_SERVED_LOCALES_REVALIDATE_SECONDS = PUBLIC_DATA_CACHE_REVALIDATE_SECONDS;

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
  ), rows AS (
    SELECT p.job_slug, p.title_hash, r."hash", COUNT(*) OVER (PARTITION BY p.job_slug) AS "rowCount"
      FROM pages p
      JOIN "translationRecordSegments" r ON r."slug" = p.job_slug
  )
  SELECT l.locale, x.job_slug AS "jobSlug",
         COUNT(*) FILTER (WHERE x."rowCount" = 1 OR x."hash" <> x.title_hash)::int AS "total",
         COUNT(s."hash") FILTER (WHERE x."rowCount" = 1 OR x."hash" <> x.title_hash)::int AS "translated",
         COALESCE(BOOL_OR(x."hash" = x.title_hash AND s."hash" IS NULL), false) AS "titleMissing"
    FROM rows x
    CROSS JOIN UNNEST($3::text[]) AS l(locale)
    LEFT JOIN "translationSegments" s ON s."locale" = l.locale AND s."hash" = x."hash"
   GROUP BY l.locale, x.job_slug`;

function titleHashOf(candidate: Pick<IndexCandidate, "title">): string {
  return candidate.title ? segmentHash(candidate.title) : "";
}

export function coverageFromSnapshot(
  snapshot: Pick<BuildCorpusSnapshot, "recordSegments" | "segments">,
  jobSlugs: readonly string[],
  titleHashes: readonly string[],
  locales: readonly string[],
): PageTranslationCoverage[] {
  const recordSegments = snapshot.recordSegments();
  const rowsBySlug = new Map<string, Array<{ hash: string; titleHash: string }>>();
  jobSlugs.forEach((jobSlug, index) => {
    const hashes = recordSegments.get(jobSlug);
    if (!hashes?.length) return;
    const rows = rowsBySlug.get(jobSlug) ?? [];
    for (const hash of hashes) rows.push({ hash, titleHash: titleHashes[index] ?? "" });
    rowsBySlug.set(jobSlug, rows);
  });
  return locales.flatMap((locale) => {
    const segments = snapshot.segments(locale);
    return [...rowsBySlug].map(([jobSlug, rows]) => {
      let total = 0;
      let translated = 0;
      let titleMissing = false;
      for (const row of rows) {
        const stored = segments.has(row.hash);
        if (rows.length === 1 || row.hash !== row.titleHash) {
          total += 1;
          if (stored) translated += 1;
        }
        if (row.hash === row.titleHash && !stored) titleMissing = true;
      }
      return { locale, jobSlug, total, translated, titleMissing };
    });
  });
}

async function readServedRows(jobSlugs: readonly string[], titleHashes: readonly string[]): Promise<PageTranslationCoverage[]> {
  const locales = PUBLIC_LOCALES.map((locale) => locale.code);
  if (jobSlugs.length === 0) return [];
  const snapshot = activeBuildCorpusSnapshot();
  const coverage = snapshot
    ? coverageFromSnapshot(snapshot, jobSlugs, titleHashes, locales)
    : await getPostgresClient().sql<PageTranslationCoverage>(COVERAGE_SQL, [[...jobSlugs], [...titleHashes], locales]);
  return coverage.filter(isServedInLocale);
}

type TranslatedTitles = Partial<Record<IndexedKind, ReadonlyMap<string, string>>>;

function translatedTitles({ effects, reports, articles, replications }: PublicRouteSource["records"]): TranslatedTitles {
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

function indexCandidatesFrom(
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

type IndexablePageSet = { jobSlugs: string[]; listed: string; locales: Record<string, string> };

const INDEXABLE_PAGE_SET_TAGS = [
  PUBLIC_DATA_CACHE_TAGS.all,
  PUBLIC_TRANSLATED_PAGE_INDEX_TAG,
  PUBLIC_DATA_CACHE_TAGS.effects,
  PUBLIC_DATA_CACHE_TAGS.reports,
  PUBLIC_DATA_CACHE_TAGS.articles,
  PUBLIC_DATA_CACHE_TAGS.replications,
];

const readServedFlags = publicDataCache(
  async (jobSlugs: string[], titleHashes: string[]): Promise<Record<string, string>> => {
    const served = new Set((await readServedRows(jobSlugs, titleHashes)).map((row) => `${row.locale}\u0000${row.jobSlug}`));
    return Object.fromEntries(PUBLIC_LOCALES.map(({ code }) => [
      code,
      jobSlugs.map((jobSlug) => (served.has(`${code}\u0000${jobSlug}`) ? "1" : "0")).join(""),
    ]));
  },
  ["translation-indexable-pages-v5"],
  { revalidate: INDEXABLE_PAGES_REVALIDATE_SECONDS, tags: INDEXABLE_PAGE_SET_TAGS },
);

async function readIndexablePageSet(source: PublicRouteSource): Promise<IndexablePageSet> {
  const candidates = indexCandidatesFrom(source.plan, translatedTitles(source.records));
  const jobSlugs = candidates.map((candidate) => translationJobSlug(candidate.kind, candidate.slug));
  return {
    jobSlugs,
    listed: candidates.map((candidate) => (candidate.listed ? "1" : "0")).join(""),
    locales: await readServedFlags(jobSlugs, candidates.map(titleHashOf)),
  };
}

export type IndexableTranslatedPage = TranslatedPage & { listed: boolean };

export async function getIndexableTranslatedPages(source: PublicRouteSource): Promise<IndexableTranslatedPage[]> {
  const set = await readIndexablePageSet(source);
  return PUBLIC_LOCALES.flatMap((locale) => {
    const flags = set.locales[locale.code] ?? "";
    return set.jobSlugs.flatMap((jobSlug, index) => {
      if (flags[index] !== "1") return [];
      const { kind, slug } = parseTranslationJobSlug(jobSlug);
      return [{ kind, slug, locale: locale.code, listed: set.listed[index] === "1" }];
    });
  });
}

function isIndexedKind(kind: TranslationRecordKind): kind is IndexedKind {
  return kind in INDEXED_ROUTE_FAMILIES;
}

function pageCoverageTags(kind: TranslationRecordKind, slug: string): string[] {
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

const PAGE_SOURCE_TITLE: Readonly<Record<IndexedKind, (slug: string) => Promise<string | null>>> = {
  article: async (slug) => ((await getPublicSubstanceBySlug(slug)) ? "" : null),
  effect: async (slug) => {
    const effect = await getPublicEffectBySlug(slug);
    return effect ? effect.name ?? "" : null;
  },
  report: async (slug) => {
    const report = await getPublicReportBySlug(slug);
    return report ? report.title ?? "" : null;
  },
  library: async (slug) => {
    const article = await getPublicEffectIndexArticleBySlug(slug);
    return article && article.kind !== "blog" && article.publication_status === "published" ? article.title ?? "" : null;
  },
  replication: async (slug) => {
    const replication = await getPublicReplicationBySlug(slug);
    return replication?.url && isPublishableReplication(replication) ? replication.title ?? "" : null;
  },
};

const readServedLocalesForPage = publicDataCache(
  async (kind: IndexedKind, slug: string, titleHash: string): Promise<string[]> => {
    return (await readServedRows([translationJobSlug(kind, slug)], [titleHash])).map((row) => row.locale);
  },
  ["translation-page-served-locales-v2"],
  {
    revalidate: PAGE_SERVED_LOCALES_REVALIDATE_SECONDS,
    tags: (kind, slug) => [PUBLIC_DATA_CACHE_TAGS.all, ...pageCoverageTags(kind, slug)],
  },
);

export const servedLocalesForPage = cache(async (kind: TranslationRecordKind, slug: string): Promise<string[]> => {
  if (!isIndexedKind(kind)) return [];
  const title = await PAGE_SOURCE_TITLE[kind](slug);
  if (title === null) return [];
  return readServedLocalesForPage(kind, slug, title ? segmentHash(title) : "");
});
