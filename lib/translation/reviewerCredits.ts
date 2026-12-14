import "server-only";
import { cache } from "react";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import { publicDataCache, PUBLIC_DATA_CACHE_REVALIDATE_SECONDS } from "../data/publicData.cache";
import { PUBLIC_DATA_CACHE_TAGS, PUBLIC_TRANSLATION_CREDITS_TAG } from "../data/publicData.cacheTags";

export type ReviewerCreditIndex = { names: string[]; bySource: Record<string, number> };

const SOURCE_KEY_LENGTH = 16;
const COMMUNITY_LIMIT = 200;
const CREDITS_UNAVAILABLE = new Set(["42P01", "42501", "42703"]);
const warned = new Set<string>();

export function reviewerSourceKey(sourceId: string): string {
  return sourceId.slice(0, SOURCE_KEY_LENGTH);
}

export async function unlessCreditsUnavailable<T>(label: string, read: () => Promise<T>, empty: T): Promise<T> {
  try {
    return await read();
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    if (typeof code !== "string" || !CREDITS_UNAVAILABLE.has(code)) throw error;
    if (!warned.has(label)) {
      warned.add(label);
      console.warn(`translation-credit: ${label} unavailable (${code}); rendering without names until the table and its SELECT grant exist`);
    }
    return empty;
  }
}

export function indexReviewerCredits(rows: readonly { source_id: string; display_name: string }[]): ReviewerCreditIndex {
  const names: string[] = [];
  const position = new Map<string, number>();
  const bySource: Record<string, number> = {};
  for (const row of rows) {
    let at = position.get(row.display_name);
    if (at === undefined) {
      at = names.length;
      names.push(row.display_name);
      position.set(row.display_name, at);
    }
    bySource[reviewerSourceKey(row.source_id)] = at;
  }
  return { names, bySource };
}

async function readReviewerCreditIndex(locale: string): Promise<ReviewerCreditIndex> {
  return unlessCreditsUnavailable("reviewer names", async () => indexReviewerCredits(await getPostgresClient().sql<{ source_id: string; display_name: string }>(
    `SELECT e."source_id", c."display_name" FROM "translationReviewEntries" e
       JOIN "translationCreditNames" c ON c."membership_id" = e."approved_by" AND c."locales" ? e."locale"
      WHERE e."locale" = $1 AND e."scope" = 'narrative' AND e."approved" IS NOT NULL`,
    [locale],
  )), { names: [], bySource: {} });
}

async function readCommunityCredits(locale: string): Promise<string[]> {
  return unlessCreditsUnavailable("community credits", async () => (await getPostgresClient().sql<{ display_name: string }>(
    `SELECT "display_name" FROM "translationCreditNames" WHERE "locales" ? $1 ORDER BY "display_name" LIMIT ${COMMUNITY_LIMIT}`,
    [locale],
  )).map((row) => row.display_name), []);
}

const CREDIT_TAGS = [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_TRANSLATION_CREDITS_TAG];

export const getPublicReviewerCredits = cache(publicDataCache(readReviewerCreditIndex, ["data-public-translation-reviewer-credits-v1"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: CREDIT_TAGS,
}));

export const getPublicCommunityTranslationCredits = cache(publicDataCache(readCommunityCredits, ["data-public-community-translation-credits-v2"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: [...CREDIT_TAGS, PUBLIC_DATA_CACHE_TAGS.about],
}));

export function reviewerNames(index: ReviewerCreditIndex, sourceIds: readonly (string | null)[]): string[] {
  const names = new Set<string>();
  for (const id of sourceIds) {
    if (!id) continue;
    const key = reviewerSourceKey(id);
    if (Object.prototype.hasOwnProperty.call(index.bySource, key)) names.add(index.names[index.bySource[key]]);
  }
  return [...names].sort((left, right) => left.localeCompare(right));
}

export async function pageReviewerNames(
  locale: string,
  sourceIds: readonly (string | null)[],
  credits?: Promise<ReviewerCreditIndex>,
): Promise<string[]> {
  if (!sourceIds.some(Boolean)) return [];
  return reviewerNames(await (credits ?? getPublicReviewerCredits(locale)), sourceIds);
}
