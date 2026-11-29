import "server-only";

import { PUBLIC_LOCALES } from "../../src/i18n/localeRegistry.mjs";
import { publicDataCache } from "../data/publicData.cache";
import { getPublicSubstanceBySlug } from "../data/publicData.substances";
import { segmentsOf, type TranslationRecordKind } from "./liveTranslation";
import { getLocalizedPublicSubstanceBySlug } from "./localizedSubstance";
import { applyNarrativeOverlay, readApprovedNarrative, type ApprovedNarrative } from "./narrativeOverlay";
import { isFullyReviewed, pageReviewState, type PageReviewState } from "./pageReview";

export type TranslatedPage = { kind: TranslationRecordKind; slug: string; locale: string };

type ReviewablePage = {
  renderedReview: (slug: string, locale: string) => Promise<PageReviewState | null>;
  sourceRecord: (slug: string) => Promise<{ slug: string } | null>;
};

const REVIEWABLE_PAGES: Partial<Record<TranslationRecordKind, ReviewablePage>> = {
  article: {
    renderedReview: async (slug, locale) => (await getLocalizedPublicSubstanceBySlug(slug, locale))?.review ?? null,
    sourceRecord: async (slug) => {
      const substance = await getPublicSubstanceBySlug(slug);
      return substance ? { ...substance, slug } : null;
    },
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

async function isSourceFullyReviewed(page: TranslatedPage, approved: ApprovedNarrative): Promise<boolean> {
  const reviewable = REVIEWABLE_PAGES[page.kind];
  const record = reviewable ? await reviewable.sourceRecord(page.slug) : null;
  if (!record) return false;
  const overlay = applyNarrativeOverlay(page.kind, segmentsOf(record, page.kind), new Map(), approved);
  return isFullyReviewed(pageReviewState(overlay.decisions, overlay.approvedAt));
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
  const approved = await readApprovedNarrative(locale);
  const candidates = new Map<string, TranslatedPage>();
  for (const { snapshot } of approved.values()) {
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
      if (await isSourceFullyReviewed(candidate, approved)) pages.push(candidate);
    }
  }));
  return pages;
}

export const getIndexableTranslatedPages = publicDataCache(
  async (): Promise<TranslatedPage[]> => {
    const pages = (await Promise.all(PUBLIC_LOCALES.map((locale) => indexablePagesForLocale(locale.code)))).flat();
    return pages.sort((a, b) => a.locale.localeCompare(b.locale) || a.kind.localeCompare(b.kind) || a.slug.localeCompare(b.slug));
  },
  ["translation-indexable-pages-v2"],
  { revalidate: 3600 },
);

export async function indexableLocalesFor(kind: TranslationRecordKind, slug: string): Promise<string[]> {
  return (await getIndexableTranslatedPages())
    .filter((page) => page.kind === kind && page.slug === slug)
    .map((page) => page.locale);
}
