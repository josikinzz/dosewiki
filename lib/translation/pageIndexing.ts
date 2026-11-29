import "server-only";

import { PUBLIC_LOCALES } from "../../src/i18n/localeRegistry.mjs";
import {
  getPublicEffectBySlug,
  getPublicEffectIndexArticleBySlug,
  getPublicReplicationBySlug,
  getPublicReportBySlug,
} from "../data/publicData";
import { publicDataCache } from "../data/publicData.cache";
import { getPublicSubstanceBySlug } from "../data/publicData.substances";
import { segmentsOf, type TranslationRecordKind } from "./liveTranslation";
import {
  getLocalizedPublicArticlePage,
  getLocalizedPublicEffectPage,
  getLocalizedPublicReplicationPage,
  getLocalizedPublicReportPage,
} from "./localizedRecords";
import { getLocalizedPublicSubstanceBySlug } from "./localizedSubstance";
import { applyNarrativeOverlay, readLocaleApprovedNarratives, type ApprovedNarratives } from "./narrativeOverlay";
import { isFullyReviewed, pageReviewState, type PageReviewState } from "./pageReview";

export type TranslatedPage = { kind: TranslationRecordKind; slug: string; locale: string };

type ReviewablePage = {
  renderedReview: (slug: string, locale: string) => Promise<PageReviewState | null>;
  sourceRecord: (slug: string) => Promise<{ slug: string } | null>;
};

const withSlug = <T extends object>(slug: string, record: T | null): (T & { slug: string }) | null => (record ? { ...record, slug } : null);

const REVIEWABLE_PAGES: Partial<Record<TranslationRecordKind, ReviewablePage>> = {
  article: {
    renderedReview: async (slug, locale) => (await getLocalizedPublicSubstanceBySlug(slug, locale))?.review ?? null,
    sourceRecord: async (slug) => withSlug(slug, await getPublicSubstanceBySlug(slug)),
  },
  effect: {
    renderedReview: async (slug, locale) => (await getLocalizedPublicEffectPage(slug, locale))?.review ?? null,
    sourceRecord: async (slug) => withSlug(slug, await getPublicEffectBySlug(slug)),
  },
  report: {
    renderedReview: async (slug, locale) => (await getLocalizedPublicReportPage(slug, locale))?.review ?? null,
    sourceRecord: async (slug) => withSlug(slug, await getPublicReportBySlug(slug)),
  },
  library: {
    renderedReview: async (slug, locale) => (await getLocalizedPublicArticlePage(slug, locale))?.review ?? null,
    sourceRecord: async (slug) => withSlug(slug, await getPublicEffectIndexArticleBySlug(slug)),
  },
  replication: {
    renderedReview: async (slug, locale) => (await getLocalizedPublicReplicationPage(slug, locale))?.review ?? null,
    sourceRecord: async (slug) => getPublicReplicationBySlug(slug),
  },
};

const PAGE_PREFIX: Readonly<Record<TranslationRecordKind, string>> = {
  article: "", effect: "/effects", report: "/reports", library: "/articles", replication: "/replications", profile: "/contributors",
};

const CANDIDATE_CONCURRENCY = 8;

export function translatedPagePath(kind: TranslationRecordKind, slug: string): string {
  return `${PAGE_PREFIX[kind]}/${kind === "profile" ? slug.toLowerCase() : slug}`;
}

function isPublicLocale(locale: string): boolean {
  return PUBLIC_LOCALES.some((entry) => entry.code === locale);
}

export async function isTranslatedPageFullyReviewed(
  kind: TranslationRecordKind,
  slug: string,
  locale: string,
): Promise<boolean> {
  const reviewable = REVIEWABLE_PAGES[kind];
  if (!reviewable || !isPublicLocale(locale)) return false;
  const review = await reviewable.renderedReview(slug, locale);
  return review ? isFullyReviewed(review) : false;
}

function sourceReviewState(kind: TranslationRecordKind, record: { slug: string }, read: ApprovedNarratives): PageReviewState {
  const overlay = applyNarrativeOverlay(kind, segmentsOf(record, kind), new Map(), read);
  return pageReviewState(overlay.decisions, overlay.approvedAt);
}

async function isSourceFullyReviewed(page: TranslatedPage, read: ApprovedNarratives): Promise<boolean> {
  const reviewable = REVIEWABLE_PAGES[page.kind];
  const record = reviewable ? await reviewable.sourceRecord(page.slug) : null;
  if (!record) return false;
  return isFullyReviewed(sourceReviewState(page.kind, record, read));
}

const TRANSLATION_KINDS: ReadonlySet<string> = new Set<TranslationRecordKind>([
  "article", "effect", "report", "library", "replication", "profile",
]);

function candidateOf(locale: string, context: unknown): TranslatedPage | null {
  if (typeof context !== "string") return null;
  try {
    const parsed: unknown = JSON.parse(context);
    if (!parsed || typeof parsed !== "object") return null;
    const { kind, slug } = parsed as { kind?: unknown; slug?: unknown };
    if (typeof kind !== "string" || !TRANSLATION_KINDS.has(kind) || typeof slug !== "string" || !slug) return null;
    return { kind: kind as TranslationRecordKind, slug, locale };
  } catch {
    return null;
  }
}

async function indexablePagesForLocale(locale: string): Promise<TranslatedPage[]> {
  const read = await readLocaleApprovedNarratives(locale);
  const candidates = new Map<string, TranslatedPage>();
  for (const snapshot of read.approved.values()) {
    const candidate = candidateOf(locale, snapshot.context);
    if (candidate && REVIEWABLE_PAGES[candidate.kind]) candidates.set(`${candidate.kind}\u0000${candidate.slug}`, candidate);
  }
  const queue = [...candidates.values()];
  const pages: TranslatedPage[] = [];
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(CANDIDATE_CONCURRENCY, queue.length) }, async () => {
    while (cursor < queue.length) {
      const candidate = queue[cursor];
      cursor += 1;
      if (await isSourceFullyReviewed(candidate, read)) pages.push(candidate);
    }
  }));
  return pages;
}

export const getIndexableTranslatedPages = publicDataCache(
  async (): Promise<TranslatedPage[]> => {
    const pages = (await Promise.all(PUBLIC_LOCALES.map((locale) => indexablePagesForLocale(locale.code)))).flat();
    return pages.sort((a, b) => a.locale.localeCompare(b.locale) || a.kind.localeCompare(b.kind) || a.slug.localeCompare(b.slug));
  },
  ["translation-indexable-pages-v3"],
  { revalidate: 3600 },
);

const MIRROR_SITEMAP_REVALIDATE_SECONDS = 300;

export const getMirrorSitemapIndexablePages = publicDataCache(
  async (locale: string): Promise<TranslatedPage[]> => {
    if (!isPublicLocale(locale)) return [];
    const pages = await indexablePagesForLocale(locale);
    return pages.sort((a, b) => a.kind.localeCompare(b.kind) || a.slug.localeCompare(b.slug));
  },
  ["translation-mirror-sitemap-pages-v1"],
  { revalidate: MIRROR_SITEMAP_REVALIDATE_SECONDS },
);

export async function indexableLocalesFor(kind: TranslationRecordKind, slug: string): Promise<string[]> {
  return (await getIndexableTranslatedPages())
    .filter((page) => page.kind === kind && page.slug === slug)
    .map((page) => page.locale);
}
