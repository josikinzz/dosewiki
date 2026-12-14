import "server-only";

import { getPostgresClient } from "../postgres/runtime/backend";
import { PUBLIC_DATA_CACHE_REVALIDATE_SECONDS, publicDataCache } from "../data/publicData.cache";
import { PUBLIC_DATA_CACHE_TAGS, PUBLIC_TRANSLATIONS_TAG } from "../data/publicData.cacheTags";
import { segmentsOf, type TranslationRecordKind } from "./liveTranslation";
import { narrativePageKey, resolvePageNarratives } from "./narrativeIdentity";
import { narrativeOverlayApplies, type ReviewSnapshot } from "./reviewTypes";

export type TitledKind = Extract<TranslationRecordKind, "effect" | "report" | "library" | "replication">;

const TITLE_FIELD: Record<TitledKind, string> = { effect: "name", report: "title", library: "title", replication: "title" };

const KIND_TAG: Record<TitledKind, string> = {
  effect: PUBLIC_DATA_CACHE_TAGS.effects,
  report: PUBLIC_DATA_CACHE_TAGS.reports,
  library: PUBLIC_DATA_CACHE_TAGS.articles,
  replication: PUBLIC_DATA_CACHE_TAGS.replications,
};

type TitleEntry = [sourceId: string, approved: Pick<ReviewSnapshot, "source" | "target" | "context">];

function titleFieldOf(context: string): string | null {
  try {
    const value = JSON.parse(context) as { field?: unknown };
    return typeof value.field === "string" ? value.field : null;
  } catch {
    return null;
  }
}

export async function readApprovedTitleEntries(locale: string, kind: TitledKind): Promise<TitleEntry[]> {
  const prefix = narrativePageKey(kind, "").slice(0, -2);
  const rows = await getPostgresClient().sql<{ source_id: string; approved: ReviewSnapshot | null }>(
    `SELECT "source_id", "approved" FROM "translationReviewEntries"
     WHERE "locale" = $1 AND "scope" = 'narrative' AND "approved" IS NOT NULL AND starts_with("approved"->>'context', $2)
     ORDER BY "source_id"`,
    [locale, prefix],
  );
  const field = TITLE_FIELD[kind];
  return rows.flatMap((row) => {
    const approved = row.approved;
    if (!approved || typeof approved.context !== "string" || typeof approved.target !== "string" || titleFieldOf(approved.context) !== field) return [];
    return [[row.source_id, { source: approved.source, target: approved.target, context: approved.context }] satisfies TitleEntry];
  });
}

const cachedTitleEntries = publicDataCache(readApprovedTitleEntries, ["public-approved-titles-v1"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: (_locale: string, kind: TitledKind) => [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_TRANSLATIONS_TAG, KIND_TAG[kind]],
});

export async function approvedTitles(
  locale: string,
  kind: TitledKind,
  items: ReadonlyArray<{ slug: string; title: string }>,
): Promise<Map<string, string>> {
  const resolved = new Map<string, string>();
  if (locale === "en" || items.length === 0) return resolved;
  const entries = await cachedTitleEntries(locale, kind);
  if (entries.length === 0) return resolved;
  const approved = new Map(entries);
  const field = TITLE_FIELD[kind];
  for (const item of items) {
    const segments = segmentsOf({ slug: item.slug, [field]: item.title }, kind);
    for (const narrative of resolvePageNarratives(kind, segments, approved)) {
      if (narrative.approved && narrativeOverlayApplies(narrative.decision)) resolved.set(item.slug, narrative.approved.target);
    }
  }
  return resolved;
}
