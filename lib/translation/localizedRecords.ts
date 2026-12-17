import "server-only";

import { createHash } from "node:crypto";
import { cache } from "react";

import type { PublicEffectIndexArticle } from "@server/data/publicData.shared";
import {
  getEffectArticlesByContributor,
  getPublicEffectBySlug,
  getPublicContributorByKey,
  getPublicContributorProfiles,
  getPublicReportDetailsByContributor,
  getPublicContributorIdentities,
  getReportsByContributor,
  getPublicEffectIndexArticleBySlug,
  getPublicEffects,
  getPublicGalleryReplicationBySlug,
  getPublicGalleryReplications,
  getPublicReplicationBySlug,
  getPublicReportBySlug,
  getPublicReports,
  type PublicEffectPreview,
  type PublicReportPreview,
  type SubjectiveEffectDetailRecord,
  type TripReportDetailRecord,
} from "@server/data/publicData";
import { profileMatchesName } from "../contributorProfileIdentity";
import { projectPublicReportPreviews } from "../data/publicData.reportProfileProjection";
import type { NormalizedUserProfile } from "../../src/data/userProfiles";
import type { ContributorEffectCredit } from "../../src/types/effectCredits";
import { getTripReportExcerpt } from "../../src/types/tripReport";
import { segmentHash } from "../../scripts/translation/segment-manifest.mjs";
import type { PublicGalleryReplicationPreview, ReplicationWithUrl } from "../../src/types/replications";
import { localizeRecord, localizeRecords } from "./liveTranslation";
import type { PageReviewState } from "./pageReview";
import { readTranslations } from "./segmentStore";
import type { ArticleIndexEntry } from "../../src/features/articles/domain/articlesIndex";
import { getPostgresClient } from "../postgres/runtime/backend";
import { activeBuildCorpusSnapshot } from "../postgres/runtime/buildCorpusSnapshot";
import { readLocalizedPublicationIndexWithSources } from "./publicationIndexStore";
import { approvedTitles } from "./approvedTitles";

export async function getLocalizedLeaves(
  values: readonly string[],
  locale: string,
): Promise<Map<string, string>> {
  const unique = [...new Set(values.filter((value) => value.trim().length > 0))];
  if (locale === "en" || unique.length === 0) {
    return new Map(unique.map((value) => [value, value]));
  }
  const hashes = unique.map((value) => segmentHash(value));
  const translations = await readTranslations(locale, hashes);
  return new Map(
    unique.map((value, index) => [value, translations.get(hashes[index]) ?? value]),
  );
}

const LEAVES_REVISION_TTL_MS = 60_000;
const leavesRevisions = new Map<string, { expiresAt: number; revision: Promise<string> }>();

export function computeLocalizedLeavesRevision(entries: Iterable<readonly [hash: string, target: string]>): string {
  const sorted = [...entries].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  if (sorted.length === 0) return "empty";
  const payload = sorted.map(([hash, target]) => `${hash}\x1f${target}`).join("\x1e");
  return createHash("md5").update(payload, "utf8").digest("hex");
}

async function readLocalizedLeavesRevision(locale: string, hashes: readonly string[]): Promise<string> {
  const snapshot = activeBuildCorpusSnapshot();
  if (snapshot) {
    return computeLocalizedLeavesRevision(snapshot.lookupTranslations(locale, hashes));
  }
  const rows = await getPostgresClient().sql<{ revision: string | null }>(
    `SELECT md5(string_agg("hash" || E'\\x1f' || "target", E'\\x1e' ORDER BY "hash" COLLATE "C")) AS revision FROM "translationSegments" WHERE "locale" = $1 AND "hash" = ANY($2::text[])`,
    [locale, hashes],
  );
  return rows[0]?.revision ?? "empty";
}

export function getLocalizedLeavesRevision(locale: string, hashes: readonly string[]): Promise<string> {
  if (hashes.length === 0 || locale === "en") return Promise.resolve("empty");
  const now = Date.now();
  const key = `${locale}:${createHash("sha256").update(hashes.join("\n")).digest("hex")}`;
  const memo = leavesRevisions.get(key);
  if (memo && memo.expiresAt > now) return memo.revision;
  for (const [entryKey, entry] of leavesRevisions) {
    if (entry.expiresAt <= now) leavesRevisions.delete(entryKey);
  }
  const entry = { expiresAt: now + LEAVES_REVISION_TTL_MS, revision: readLocalizedLeavesRevision(locale, hashes) };
  leavesRevisions.set(key, entry);
  entry.revision.catch(() => {
    if (leavesRevisions.get(key) === entry) leavesRevisions.delete(key);
  });
  return entry.revision;
}

export type LocalizedPage<T> = { record: T; review: PageReviewState };

export const getLocalizedPublicEffectPage = cache(async (
  effectSlug: string,
  locale: string,
): Promise<LocalizedPage<SubjectiveEffectDetailRecord> | null> => {
  const effect = await getPublicEffectBySlug(effectSlug);
  if (!effect) return null;
  const localized = await localizeRecord({ ...effect, slug: effectSlug }, locale, "effect");
  return { record: localized.record, review: localized.review };
});

export const getLocalizedPublicEffectBySlug = cache(async (
  effectSlug: string,
  locale: string,
): Promise<SubjectiveEffectDetailRecord | null> => (await getLocalizedPublicEffectPage(effectSlug, locale))?.record ?? null);

export const getLocalizedPublicReportPage = cache(async (
  slug: string,
  locale: string,
): Promise<LocalizedPage<TripReportDetailRecord> | null> => {
  const report = await getPublicReportBySlug(slug);
  if (!report) return null;
  const localized = await localizeRecord({ ...report, slug }, locale, "report");
  return { record: localized.record, review: localized.review };
});

export const getLocalizedPublicReportBySlug = cache(async (
  slug: string,
  locale: string,
): Promise<TripReportDetailRecord | null> => (await getLocalizedPublicReportPage(slug, locale))?.record ?? null);

export const getLocalizedPublicContributorByKey = cache(async (
  key: string,
  locale: string,
): Promise<NormalizedUserProfile | null> => {
  const profile = await getPublicContributorByKey(key);
  if (!profile) return null;
  const localized = await localizeRecord(
    { slug: profile.key, bio: profile.bio },
    locale,
    "profile",
  );
  return { ...profile, bio: localized.record.bio };
});

export const getLocalizedPublicContributorProfiles = cache(async (
  locale: string,
): Promise<NormalizedUserProfile[]> => {
  const profiles = await getPublicContributorProfiles();
  if (profiles.length === 0) return profiles;
  const localized = await localizeRecords(
    profiles.map((profile) => ({ slug: profile.key, bio: profile.bio })),
    locale,
    "profile",
  );
  const bioByKey = new Map(localized.records.map(({ slug, bio }) => [slug, bio]));
  return profiles.map((profile) => ({
    ...profile,
    bio: bioByKey.get(profile.key) ?? profile.bio,
  }));
});

export const getLocalizedPublicReports = cache(async (
  locale: string,
): Promise<PublicReportPreview[]> => {
  const reports = await getPublicReports();
  if (reports.length === 0) return reports;
  const localized = await localizeRecords(reports, locale, "report");
  return localized.records;
});

export const getLocalizedPublicEffects = cache(async (
  locale: string,
): Promise<PublicEffectPreview[]> => {
  const effects = await getPublicEffects();
  if (effects.length === 0) return effects;
  const localized = await localizeRecords(effects, locale, "effect");
  return localized.records;
});

export const getLocalizedPublicArticlePage = cache(async (
  slug: string,
  locale: string,
): Promise<LocalizedPage<PublicEffectIndexArticle> | null> => {
  const article = await getPublicEffectIndexArticleBySlug(slug);
  if (!article) return null;
  const localized = await localizeRecord({ ...article, slug }, locale, "library");
  return { record: localized.record, review: localized.review };
});

export const getLocalizedPublicArticleBySlug = cache(async (
  slug: string,
  locale: string,
): Promise<PublicEffectIndexArticle | null> => (await getLocalizedPublicArticlePage(slug, locale))?.record ?? null);

export const getLocalizedPublicArticles = cache(async (
  locale: string,
): Promise<ArticleIndexEntry[]> => {
  const { entries, sourceTitles } = await getPostgresClient().sqlTransaction((client) => readLocalizedPublicationIndexWithSources(client, locale));
  const approved = await approvedTitles(locale, "library", entries.map((entry) => ({ slug: entry.slug, title: sourceTitles.get(entry.slug) ?? "" })));
  return approved.size === 0 ? entries : entries.map((entry) => ({ ...entry, title: approved.get(entry.slug) ?? entry.title }));
});

export const getLocalizedPublicGalleryReplications = cache(async (
  locale: string,
): Promise<PublicGalleryReplicationPreview[]> => {
  const replications = await getPublicGalleryReplications();
  if (replications.length === 0) return replications;
  const localized = await localizeRecords(replications, locale, "replication");
  return localized.records;
});

export const getLocalizedPublicGalleryReplicationBySlug = cache(async (
  slug: string,
  locale: string,
): Promise<PublicGalleryReplicationPreview | null> => {
  const replication = await getPublicGalleryReplicationBySlug(slug);
  if (!replication) return null;
  const localized = await localizeRecord(replication, locale, "replication");
  return localized.record;
});

export const getLocalizedPublicReplicationPage = cache(async (
  slug: string,
  locale: string,
): Promise<LocalizedPage<ReplicationWithUrl> | null> => {
  const replication = await getPublicReplicationBySlug(slug);
  if (!replication) return null;
  const localized = await localizeRecord(replication, locale, "replication");
  return { record: localized.record, review: localized.review };
});

export const getLocalizedPublicReplicationBySlug = cache(async (
  slug: string,
  locale: string,
): Promise<ReplicationWithUrl | null> => (await getLocalizedPublicReplicationPage(slug, locale))?.record ?? null);

export async function localizeContributorReplications(
  replications: readonly ReplicationWithUrl[],
  locale: string,
): Promise<ReplicationWithUrl[]> {
  if (replications.length === 0) return [];
  const localized = await localizeRecords([...replications], locale, "replication");
  return localized.records;
}

export const getLocalizedReportsByContributor = cache(async (
  profile: NormalizedUserProfile,
  locale: string,
): Promise<PublicReportPreview[]> => {
  const [reports, profiles, previews] = await Promise.all([
    getPublicReportDetailsByContributor(profile),
    getPublicContributorIdentities(),
    getReportsByContributor(profile),
  ]);
  const joined = reports.filter((report) => {
    const reportProfileKey = report.subject.profile_key?.trim().toUpperCase() ?? "";
    if (reportProfileKey && reportProfileKey === profile.key.trim().toUpperCase()) return true;
    return !report.attribution_locked && profileMatchesName(profile, report.subject.name);
  });
  if (joined.length === 0) return [];
  const localized = await localizeRecords(joined, locale, "report");
  const publishedAtBySlug = new Map(previews.map((preview) => [preview.slug, preview.publishedAt]));
  return projectPublicReportPreviews(
    localized.records.map((report) => ({
      ...report,
      excerpt: getTripReportExcerpt(report),
      published_at: publishedAtBySlug.get(report.slug),
    })),
    profiles,
    { fallbackAuthorProfileKey: profile.key },
  );
});

export const getLocalizedEffectArticlesByContributor = cache(async (
  profile: NormalizedUserProfile,
  locale: string,
): Promise<ContributorEffectCredit[]> => {
  const joined = await getEffectArticlesByContributor(profile);
  if (joined.length === 0) return [];
  const localized = await localizeRecords(joined, locale, "effect");
  return localized.records
    .map((effect) => ({ slug: effect.slug, name: effect.name }))
    .sort((left, right) => left.name.localeCompare(right.name));
});

export async function getLocalizedEffectNames(
  names: readonly string[],
  locale: string,
): Promise<Map<string, string>> {
  const unique = [...new Set(names)];
  if (locale === "en" || unique.length === 0) return new Map(unique.map((name) => [name, name]));
  const hashes = unique.map((name) => segmentHash(name));
  const wanted = new Set(unique);
  const [translations, effects] = await Promise.all([readTranslations(locale, hashes), getPublicEffects()]);
  const named = effects.filter((effect) => wanted.has(effect.name)).map((effect) => ({ slug: effect.slug, title: effect.name }));
  const approved = await approvedTitles(locale, "effect", named);
  const approvedByName = new Map(named.flatMap((effect) => {
    const title = approved.get(effect.slug);
    return title === undefined ? [] : [[effect.title, title] as const];
  }));
  return new Map(unique.map((name, index) => [name, approvedByName.get(name) ?? translations.get(hashes[index]) ?? name]));
}
