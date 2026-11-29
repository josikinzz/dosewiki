import "server-only";

import { PUBLIC_LOCALES } from "../../src/i18n/localeRegistry.mjs";
import { publicDataCache } from "../data/publicData.cache";
import { PUBLIC_TRANSLATION_INDEXING_TAG } from "../data/publicData.cacheTags";
import { getPostgresClient } from "../postgres/runtime/backend";
import type { TranslationRecordKind } from "./liveTranslation";
import { getLocalizedPublicSubstanceBySlug } from "./localizedSubstance";
import { isFullyReviewed } from "./pageReview";

export type TranslatedPage = { kind: TranslationRecordKind; slug: string; locale: string };

const PAGE_PREFIX: Readonly<Record<TranslationRecordKind, string>> = {
  article: "", effect: "/effects", report: "/reports", library: "/articles", replication: "/replications", profile: "/contributors",
};

export function translatedPagePath(kind: TranslationRecordKind, slug: string): string {
  return `${PAGE_PREFIX[kind]}/${kind === "profile" ? slug.toLowerCase() : slug}`;
}

export async function isTranslatedPageFullyReviewed(
  kind: TranslationRecordKind,
  slug: string,
  locale: string,
): Promise<boolean> {
  if (!PUBLIC_LOCALES.some((entry) => entry.code === locale)) return false;
  switch (kind) {
    case "article": {
      const localized = await getLocalizedPublicSubstanceBySlug(slug, locale);
      return localized ? isFullyReviewed(localized.review) : false;
    }
    default:
      return false;
  }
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

export const getIndexableTranslatedPages = publicDataCache(
  async (): Promise<TranslatedPage[]> => {
    const locales = PUBLIC_LOCALES.map((locale) => locale.code);
    const rows = await getPostgresClient().sql<{ locale: string; context: string | null }>(
      `SELECT DISTINCT "locale", "approved"->>'context' AS "context" FROM "translationReviewEntries"
        WHERE "scope" = 'narrative' AND "approved" IS NOT NULL AND "locale" = ANY($1::text[])`,
      [locales],
    );
    const candidates = new Map<string, TranslatedPage>();
    for (const row of rows) {
      const candidate = candidateOf(row.locale, row.context);
      if (candidate) candidates.set(`${candidate.locale}\u0000${candidate.kind}\u0000${candidate.slug}`, candidate);
    }
    const pages: TranslatedPage[] = [];
    for (const candidate of candidates.values()) {
      if (await isTranslatedPageFullyReviewed(candidate.kind, candidate.slug, candidate.locale)) pages.push(candidate);
    }
    return pages.sort((a, b) => a.locale.localeCompare(b.locale) || a.kind.localeCompare(b.kind) || a.slug.localeCompare(b.slug));
  },
  ["translation-indexable-pages-v1"],
  { revalidate: 3600, tags: [PUBLIC_TRANSLATION_INDEXING_TAG] },
);

export async function indexableLocalesFor(kind: TranslationRecordKind, slug: string): Promise<string[]> {
  return (await getIndexableTranslatedPages())
    .filter((page) => page.kind === kind && page.slug === slug)
    .map((page) => page.locale);
}
