import "server-only";

import { createHash } from "node:crypto";

import { parseRawVCodeContent } from "../../src/features/effects/vcode/normalize";
import { CORPORA, type CorpusDescriptor } from "../../scripts/translation/corpora.mjs";
import { DEFAULT_MODEL, planBatches, translateBatchWithRetries, type SegmentVerdict, type WorkUnit } from "../../scripts/translation/engine.mjs";
import { LOCALES, resolveLocale, type TranslationLocale } from "../../scripts/translation/locales.mjs";
import { assembleLocaleDataset, buildWorkUnits, extractSegments, type Segment } from "../../scripts/translation/segment-manifest.mjs";
import { isBlocking } from "../../scripts/translation/validate.mjs";
import { glossaryUses, glossaryUsesDigestInput, termApplies, type GlossaryUses } from "../../scripts/translation/glossary-use.mjs";
import { glossaryDigestInput, readGlossaryRows, type Glossary, type TranslationGlossaryRow } from "./glossary";
import { glossDigestInput, loadGlosses } from "./glossaryGloss";
import { loadApprovedStyleGuide } from "./approvedStyleGuide";
import type { StyleGuide } from "./styleGuideTypes";
import {
  clearTranslationRejections,
  readSegmentStamps,
  readTranslations,
  replaceRecordSegments,
  STALE_MARK,
  writeTranslationRejections,
  type RecordLinkFence,
  type TranslationSegmentRow,
} from "./segmentStore";
import { createSegmentStamper, isSegmentCurrent, type SegmentStamper } from "./segmentStamp";
import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { LIBRARY_TRANSLATION_CORPUS } from "./publicationIndexProjection";
import {
  applyNarrativeOverlay,
  humanCoveredHashes,
  narrativeOverlayApplicable,
  readPageApprovals,
  withoutNarrativeOverlay,
  type NarrativeOverlayDecision,
} from "./narrativeOverlay";
import { readPageLock } from "./pageReviewStore";
import { isFullyReviewed, pageReviewState, type PageReviewState } from "./pageReview";
import { getPublicReviewerCredits, pageReviewerNames } from "./reviewerCredits";
import { publicDataCache, PUBLIC_DATA_CACHE_REVALIDATE_SECONDS } from "../data/publicData.cache";
import {
  PUBLIC_DATA_CACHE_TAGS,
  PUBLIC_TRANSLATIONS_TAG,
  publicEffectTag,
  publicReplicationTranslationTag,
  publicSubstanceTag,
  publicSubstanceTranslationTag,
} from "../data/publicData.cacheTags";
import { isBuildCorpusSnapshotMode } from "../postgres/runtime/buildSnapshotMode";
import { isPublishableReplication } from "../../src/types/replications";
import { createTranslationRequestPool, type TranslationRequestPool } from "./requestPool";
import { soloClaim, type TranslationWave } from "./translationWave";
import { englishFallbackPointers, fallbackSources, noteEnglishFallback, type FallbackPointer } from "./englishFallback";
import { localizeMeasurementUnitsInProse } from "../../src/i18n/measurementUnits";

function localizeDisplayTranslations(
  localeCode: string,
  translations: Map<string, string>,
): Map<string, string> {
  if (localeCode === "en") return translations;
  const localized = new Map<string, string>();
  for (const [key, value] of translations) {
    localized.set(key, localizeMeasurementUnitsInProse(localeCode, value));
  }
  return localized;
}

function localizeOptionalField(localeCode: string, value: unknown): unknown {
  return typeof value === "string" && value.length > 0
    ? localizeMeasurementUnitsInProse(localeCode, value)
    : value;
}

export function localizeArticleMeasurementFields<T>(
  record: T,
  localeCode: string,
  kind: TranslationRecordKind,
  fallbackKeys?: ReadonlySet<string>,
): T {
  if (localeCode === "en" || kind !== "article" || !record || typeof record !== "object") {
    return record;
  }
  const source = record as Record<string, unknown>;
  let next: Record<string, unknown> | null = null;
  const localizeIfTranslated = (pathKey: string, value: unknown) =>
    fallbackKeys?.has(pathKey) ? value : localizeOptionalField(localeCode, value);

  const tolerance = source.tolerance;
  if (tolerance && typeof tolerance === "object") {
    const tol = tolerance as Record<string, unknown>;
    const full = localizeIfTranslated("tolerance.full_tolerance", tol.full_tolerance);
    const half = localizeIfTranslated("tolerance.half_tolerance", tol.half_tolerance);
    const baseline = localizeIfTranslated("tolerance.baseline_tolerance", tol.baseline_tolerance);
    if (full !== tol.full_tolerance || half !== tol.half_tolerance || baseline !== tol.baseline_tolerance) {
      next ??= { ...source };
      next.tolerance = { ...tol, full_tolerance: full, half_tolerance: half, baseline_tolerance: baseline };
    }
  }

  const pharmacology = source.pharmacology;
  if (pharmacology && typeof pharmacology === "object") {
    const pharm = pharmacology as Record<string, unknown>;
    const halfLife = localizeIfTranslated("pharmacology.half_life", pharm.half_life);
    const routes = pharm.route_half_life;
    let localizedRoutes: Record<string, unknown> | undefined;
    if (routes && typeof routes === "object") {
      for (const [route, value] of Object.entries(routes)) {
        const localized = localizeIfTranslated(`pharmacology.route_half_life.${route}`, value);
        if (localized !== value) {
          localizedRoutes ??= { ...routes };
          localizedRoutes[route] = localized;
        }
      }
    }
    if (halfLife !== pharm.half_life || localizedRoutes) {
      next ??= { ...source };
      next.pharmacology = { ...pharm, half_life: halfLife, ...(localizedRoutes && { route_half_life: localizedRoutes }) };
    }
  }

  const duration = source.duration;
  if (duration && typeof duration === "object") {
    const dur = duration as Record<string, unknown>;
    if (Array.isArray(dur.routes)) {
      let routesChanged = false;
      const routes = dur.routes.map((route, index) => {
        if (!route || typeof route !== "object") return route;
        const r = route as Record<string, unknown>;
        const halfLife = localizeIfTranslated(`duration.routes.${index}.half_life`, r.half_life);
        const notes = localizeIfTranslated(`duration.routes.${index}.half_life_notes`, r.half_life_notes);
        if (halfLife === r.half_life && notes === r.half_life_notes) return route;
        routesChanged = true;
        return { ...r, half_life: halfLife, half_life_notes: notes };
      });
      if (routesChanged) {
        next ??= { ...source };
        next.duration = { ...dur, routes };
      }
    }
  }

  return (next ?? record) as T;
}

export { createTranslationWave, type TranslationWave } from "./translationWave";

export type TranslationRecordKind = "article" | "effect" | "report" | "library" | "replication" | "profile";

export const TRANSLATION_RECORD_KINDS: readonly TranslationRecordKind[] = [
  "article",
  "effect",
  "report",
  "library",
  "replication",
  "profile",
];

const LIVE_SUBSTANCE_CORPUS = {
  ...CORPORA.substances,
  excludedKeys: [...CORPORA.substances.excludedKeys, "publicRevision", "section_gaps", "editorial_review", "review_state", "reviewed_revision"],
};

const LIVE_PROFILE_CORPUS = {
  id: "profiles",
  label: "Contributor profiles",
  dataset: "ContributorProfiles",
  itemKey: "slug",
  excludedGroups: [],
  excludedKeys: ["slug"],
  conditionalKeys: {},
  safetyGroups: [],
  markupFields: {},
};

const LIVE_CORPORA: Record<TranslationRecordKind, CorpusDescriptor> = {
  article: LIVE_SUBSTANCE_CORPUS,
  effect: { ...CORPORA.effects, excludedKeys: [...CORPORA.effects.excludedKeys] },
  report: { ...CORPORA.reports, excludedKeys: [...CORPORA.reports.excludedKeys] },
  library: LIBRARY_TRANSLATION_CORPUS,
  replication: { ...CORPORA.replications, excludedKeys: [...CORPORA.replications.excludedKeys] },
  profile: LIVE_PROFILE_CORPUS,
};

const CORPUS_PARSE: Partial<Record<TranslationRecordKind, NonNullable<NonNullable<Parameters<typeof assembleLocaleDataset>[3]>["parse"]>>> = {
  effect: parseRawVCodeContent,
  library: parseRawVCodeContent,
};

const PREFIXED_KINDS = ["effect", "report", "library", "replication", "profile"] as const;

export function parseTranslationJobSlug(jobSlug: string): { kind: TranslationRecordKind; slug: string } {
  for (const kind of PREFIXED_KINDS) {
    const prefix = `${kind}/`;
    if (jobSlug.startsWith(prefix)) return { kind, slug: jobSlug.slice(prefix.length) };
  }
  return { kind: "article", slug: jobSlug };
}

export function translationJobSlug(kind: TranslationRecordKind, slug: string): string {
  return kind === "article" ? slug : `${kind}/${slug}`;
}

export async function recordsMentioning(
  reads: PublicDataReadAdapter,
  terms: readonly string[],
  uses: GlossaryUses = {},
  termKinds: Readonly<Record<string, string>> = {},
): Promise<Array<{ kind: TranslationRecordKind; slug: string }>> {
  const hits: Array<{ kind: TranslationRecordKind; slug: string }> = [];
  for (const kind of TRANSLATION_RECORD_KINDS) {
    for (const record of await publicRecords(reads, kind)) {
      const segments = segmentsOf(record, kind);
      if (segments.some((segment) => terms.some((term) => termApplies(segment.source, term, uses[term], termKinds[term])))) hits.push({ kind, slug: record.slug });
    }
  }
  return hits;
}

export async function readTranslationRecord(
  reads: PublicDataReadAdapter,
  kind: TranslationRecordKind,
  slug: string,
): Promise<object | null> {
  switch (kind) {
    case "article":
      return reads.getPublicSubstanceBySlug(slug);
    case "effect":
      return reads.getPublicEffectBySlug(slug);
    case "report":
      return reads.getPublicTripReportBySlug(slug);
    case "library": {
      const article = await reads.getPublicEffectIndexArticleBySlug(slug);
      return article && article.kind !== "blog" ? article : null;
    }
    case "replication": {
      const replication = await reads.getPublicReplicationBySlug(slug);
      return replication && isPublishableReplication(replication) ? replication : null;
    }
    case "profile": {
      const profile = (await reads.getPublicContributorProfiles()).find(
        (candidate) => candidate.key.trim().toUpperCase() === slug.trim().toUpperCase(),
      );
      return profile ? { slug: profile.key, bio: profile.bio } : null;
    }
  }
}

export async function publicRecordSlugs(reads: PublicDataReadAdapter, kind: TranslationRecordKind): Promise<string[]> {
  switch (kind) {
    case "article":
      return reads.getPublicSubstanceSlugs();
    case "effect":
      return (await reads.getPublicEffects()).map(({ slug }) => slug);
    case "report":
      return (await reads.getPublicTripReportRecords()).map(({ slug }) => slug);
    case "library":
      return (await reads.getPublishedEffectIndexArticles())
        .filter((article) => article.kind !== "blog")
        .map(({ slug }) => slug);
    case "replication":
      return reads.getPublicTranslationReplications
        ? (await reads.getPublicTranslationReplications()).map(({ slug }) => slug)
        : (await reads.getPublicReplications())
          .filter((replication) => isPublishableReplication(replication))
          .map(({ slug }) => slug);
    case "profile":
      return (await reads.getPublicContributorProfiles()).map(({ key }) => key);
  }
}

const RECORD_READ_CONCURRENCY = 2;

export async function publicRecords(
  reads: PublicDataReadAdapter,
  kind: TranslationRecordKind,
): Promise<Array<{ slug: string } & Record<string, unknown>>> {
  type PublicRecord = { slug: string } & Record<string, unknown>;
  switch (kind) {
    case "profile":
      return (await reads.getPublicContributorProfiles()).map((profile) => ({
        slug: profile.key,
        bio: profile.bio,
      })) as PublicRecord[];
    case "report":
      return (await reads.getPublicTripReportRecords()) as unknown as PublicRecord[];
    case "library":
      return (await reads.getPublishedEffectIndexArticles())
        .filter((article) => article.kind !== "blog") as unknown as PublicRecord[];
    case "replication":
      return reads.getPublicTranslationReplications
        ? (await reads.getPublicTranslationReplications()) as unknown as PublicRecord[]
        : (await reads.getPublicReplications())
          .filter((replication) => isPublishableReplication(replication)) as unknown as PublicRecord[];
    case "article":
    case "effect": {
      const slugs = await publicRecordSlugs(reads, kind);
      const records: PublicRecord[] = [];
      let cursor = 0;
      await Promise.all(Array.from({ length: RECORD_READ_CONCURRENCY }, async () => {
        while (cursor < slugs.length) {
          const slug = slugs[cursor];
          cursor += 1;
          const record = await readTranslationRecord(reads, kind, slug);
          if (record) records.push({ ...(record as Record<string, unknown>), slug });
        }
      }));
      return records;
    }
  }
}

export const TRANSLATION_MODEL = DEFAULT_MODEL;

export const TRANSLATION_LOCALE_CODES: readonly string[] = Object.keys(LOCALES);

const REFRESH_CONCURRENCY = 8;

export type TranslationExecutionOptions = {
  signal?: AbortSignal;
  requestPool?: TranslationRequestPool;
  wave?: TranslationWave;
  onUsage?: (usage: { prompt: number; completion: number }) => void;
  onStored?: (count: number) => void;
  onSent?: (count: number) => void;
  linkFence?: RecordLinkFence;
  generation?: number;
  deadline?: number;
};

export type TranslationContext = {
  locale: TranslationLocale;
  glossary: Glossary;
  kinds: Readonly<Record<string, string>>;
  glosses: Readonly<Record<string, string>>;
  uses: GlossaryUses;
  styleGuide?: StyleGuide | null;
  promptVersion: string;
  stamper: SegmentStamper;
};

export function promptVersionFor(
  locale: TranslationLocale,
  glossary: Glossary,
  glosses: Readonly<Record<string, string>>,
  styleGuide: Pick<StyleGuide, "revision"> | null = null,
  uses: GlossaryUses = {},
): string {
  const hash = createHash("sha256")
    .update(TRANSLATION_MODEL)
    .update("\u0000")
    .update(locale.systemPrompt)
    .update("\u0000")
    .update(glossaryDigestInput(glossary))
    .update("\u0000")
    .update(glossDigestInput(glosses));
  if (styleGuide?.revision) hash.update("\u0000style-guide\u0000").update(styleGuide.revision);
  const usesDigest = glossaryUsesDigestInput(uses);
  if (usesDigest) hash.update("\u0000glossary-uses\u0000").update(usesDigest);
  return hash.digest("hex").slice(0, 16);
}

export type GlossaryRowDetails = { variants?: unknown; usage_note?: string | null; label_only?: boolean | null };

export function translationContextFromRows(
  localeCode: string,
  rows: readonly (Pick<TranslationGlossaryRow, "term" | "target" | "kind" | "status"> & GlossaryRowDetails)[],
  glosses: Readonly<Record<string, string>>,
  styleGuide: StyleGuide | null = null,
): TranslationContext {
  const locale = resolveLocale(localeCode);
  const approved = rows.filter((row) => row.status === "approved");
  const glossary: Glossary = Object.fromEntries(approved.map((row) => [row.term, row.target]));
  const kinds = Object.fromEntries(approved.map((row) => [row.term, row.kind]));
  const uses = glossaryUses(approved);
  return {
    locale,
    glossary,
    kinds,
    glosses,
    uses,
    styleGuide,
    promptVersion: promptVersionFor(locale, glossary, glosses, styleGuide, uses),
    stamper: createSegmentStamper({ locale, model: TRANSLATION_MODEL, styleGuideRevision: styleGuide?.revision, glossary, kinds, uses, glosses }),
  };
}

export async function loadTranslationContext(localeCode: string): Promise<TranslationContext> {
  const [rows, glosses, styleGuide] = await Promise.all([
    readGlossaryRows(localeCode, { status: "approved" }),
    loadGlosses(),
    loadApprovedStyleGuide(localeCode),
  ]);
  return translationContextFromRows(localeCode, rows, glosses, styleGuide);
}

export function segmentsOf(record: { slug: string }, kind: TranslationRecordKind = "article"): Segment[] {
  return extractSegments({ items: [record as unknown as Record<string, unknown>] }, LIVE_CORPORA[kind]).segments;
}

const RECORD_TITLE_FIELD: Record<TranslationRecordKind, string> = {
  article: "title",
  effect: "name",
  report: "title",
  library: "title",
  replication: "title",
  profile: "slug",
};

export function recordTitle(record: object, kind: TranslationRecordKind): string {
  const value = (record as Record<string, unknown>)[RECORD_TITLE_FIELD[kind]];
  return typeof value === "string" ? value : "";
}

function recordPage(record: Record<string, unknown>, kind: TranslationRecordKind) {
  const title = recordTitle(record, kind);
  const metadata: Record<string, string> = {};
  if (kind === "report") {
    const subject = record.subject as { gender?: unknown } | undefined;
    const gender = subject?.gender ?? record.gender;
    if (typeof gender === "string" && gender) metadata.gender = gender;
  }
  if (kind === "replication") {
    for (const key of ["artist", "effect_slug", "viewing_mode"]) {
      const value = record[key];
      if (typeof value === "string" && value) metadata[key] = value;
    }
    const substances = record.substances ?? record.title_drugs;
    if (Array.isArray(substances)) {
      const names = substances.map((item) => typeof item === "string" ? item : item?.name ?? item?.slug).filter(Boolean);
      if (names.length) metadata.substances = names.join(", ");
    } else if (typeof substances === "string") metadata.substances = substances;
  }
  return Object.keys(metadata).length ? { title, metadata } : { title };
}

export function workUnitsOf(segments: readonly Segment[], kind: TranslationRecordKind, page?: { title: string; metadata?: Record<string, string> }): WorkUnit[] {
  const pageOf = page ? () => ({ kind, ...page }) : undefined;
  return buildWorkUnits(segments, { pageOf }).map((unit) => ({ ...unit, contextKind: kind }));
}

// `fallback` holds the pointers of plain (non-markup) leaves that render
// their English source. Pointers, not text, keep cached entries small.
// Entries cached before this field existed carry no `fallback`.
export type LocalizedRecord<T> = {
  record: T;
  applied: number;
  missing: number;
  fallback?: readonly FallbackPointer[];
  review: PageReviewState;
};

// Machine translations and the page's approved narratives are independent
// reads, so they run together; the overlay needs both.
async function readReviewedTranslations(localeCode: string, kind: TranslationRecordKind, segments: readonly Segment[]) {
  const hashes = [...new Set<string>(segments.map((segment) => segment.hash))];
  const overlay = narrativeOverlayApplicable(localeCode, segments);
  const [translations, approvals] = await Promise.all([
    readTranslations(localeCode, hashes),
    overlay ? readPageApprovals(localeCode, kind, segments) : null,
  ]);
  return {
    translations,
    reviewed: approvals ? applyNarrativeOverlay(kind, segments, translations, approvals) : withoutNarrativeOverlay(segments, translations),
  };
}

const KIND_DATA_TAG: Record<TranslationRecordKind, (slug: string) => string> = {
  article: (slug) => (slug ? publicSubstanceTag(slug) : PUBLIC_DATA_CACHE_TAGS.substances),
  effect: (slug) => (slug ? publicEffectTag(slug) : PUBLIC_DATA_CACHE_TAGS.effects),
  report: () => PUBLIC_DATA_CACHE_TAGS.reports,
  library: () => PUBLIC_DATA_CACHE_TAGS.articles,
  replication: () => PUBLIC_DATA_CACHE_TAGS.replications,
  profile: () => PUBLIC_DATA_CACHE_TAGS.contributors,
};

// Substance and replication translations publish per-record tags; every
// other kind refreshes on the mirror page's own revalidation window.
const PER_RECORD_TRANSLATION_TAG: Partial<Record<TranslationRecordKind, (locale: string, slug: string) => string>> = {
  article: publicSubstanceTranslationTag,
  replication: publicReplicationTranslationTag,
};

// Only Next's server runtime has the data cache; scripts and tests read
// directly, and the build snapshot is already in memory.
function shouldCacheLocalization(localeCode: string): boolean {
  return localeCode !== "en" && Boolean(process.env.NEXT_RUNTIME) && !isBuildCorpusSnapshotMode();
}

function localizedRecordTags(localeCode: string, kind: TranslationRecordKind, slug: string): string[] {
  const translationTag = PER_RECORD_TRANSLATION_TAG[kind]?.(localeCode, slug);
  return [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_TRANSLATIONS_TAG, KIND_DATA_TAG[kind](slug), ...(translationTag ? [translationTag] : [])];
}

async function localizeRecordUncached<T extends { slug: string }>(
  record: T,
  localeCode: string,
  kind: TranslationRecordKind,
): Promise<LocalizedRecord<T>> {
  const corpus = LIVE_CORPORA[kind];
  const segments = segmentsOf(record, kind);
  const credits = localeCode === "en" ? null : getPublicReviewerCredits(localeCode);
  void credits?.catch(() => undefined);
  const { translations, reviewed } = await readReviewedTranslations(localeCode, kind, segments);
  const assembled = assembleLocaleDataset(
    { items: [record] },
    reviewed.segments,
    localizeDisplayTranslations(localeCode, reviewed.translations),
    {
      locale: localeCode,
      corpus,
      parse: CORPUS_PARSE[kind] ?? null,
    },
  );
  const review = pageReviewState(reviewed.decisions, reviewed.approvedAt, segments.map((segment) => translations.has(segment.hash)));
  const reviewers = isFullyReviewed(review) ? await pageReviewerNames(localeCode, reviewed.approvedIds, credits ?? undefined) : [];
  const fallback = englishFallbackPointers(assembled.fallback);
  const fallbackKeys = new Set(fallback.map((pointer) => pointer.join(".")));
  return {
    record: localizeArticleMeasurementFields(assembled.dataset.items[0], localeCode, kind, fallbackKeys),
    applied: assembled.applied,
    missing: assembled.missing,
    fallback,
    review: reviewers.length ? { ...review, reviewers } : review,
  };
}

// The source record is part of the cache key, so an English edit can never
// serve an older localization; translation tags let publication drop entries.
const localizeRecordCached = publicDataCache(
  (record: { slug: string }, localeCode: string, kind: TranslationRecordKind) =>
    localizeRecordUncached(record, localeCode, kind),
  ["public-localized-record-v1"],
  {
    revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
    tags: (record, localeCode, kind) => localizedRecordTags(localeCode, kind, record.slug),
  },
);

export async function localizeRecord<T extends { slug: string }>(
  record: T,
  localeCode: string,
  kind: TranslationRecordKind = "article",
): Promise<LocalizedRecord<T>> {
  const localized = shouldCacheLocalization(localeCode)
    ? await localizeRecordCached(record, localeCode, kind) as LocalizedRecord<T>
    : await localizeRecordUncached(record, localeCode, kind);
  if (localeCode !== "en") noteEnglishFallback(localeCode, fallbackSources(record, localized.fallback));
  return localized;
}

type LocalizedRecords<T> = { records: T[]; applied: number; missing: number; reviews: Map<string, PageReviewState> };

async function localizeRecordsUncached<T extends { slug: string }>(
  records: readonly T[],
  localeCode: string,
  kind: TranslationRecordKind,
): Promise<LocalizedRecords<T>> {
  const corpus = LIVE_CORPORA[kind];
  const items = records as unknown as Record<string, unknown>[];
  const segments: Segment[] = extractSegments({ items }, corpus).segments;
  const { translations, reviewed } = await readReviewedTranslations(localeCode, kind, segments);
  const assembled = assembleLocaleDataset(
    { items },
    reviewed.segments,
    localizeDisplayTranslations(localeCode, reviewed.translations),
    {
      locale: localeCode,
      corpus,
      parse: CORPUS_PARSE[kind] ?? null,
    },
  );
  const fallbackKeysBySlug = new Map<string, Set<string>>();
  for (const entry of assembled.fallback as readonly { slug?: string; pointer: readonly (string | number)[]; markup?: true }[]) {
    if (entry.markup || !entry.slug) continue;
    let keys = fallbackKeysBySlug.get(entry.slug);
    if (!keys) {
      keys = new Set<string>();
      fallbackKeysBySlug.set(entry.slug, keys);
    }
    keys.add(entry.pointer.join("."));
  }
  return {
    records: (assembled.dataset.items as T[]).map((item) =>
      localizeArticleMeasurementFields(item, localeCode, kind, fallbackKeysBySlug.get(item.slug)),
    ),
    applied: assembled.applied,
    missing: assembled.missing,
    reviews: reviewsBySlug(segments, reviewed.decisions, reviewed.approvedAt, translations),
  };
}

const localizeRecordsCached = publicDataCache(
  async (records: readonly { slug: string }[], localeCode: string, kind: TranslationRecordKind) => {
    const localized = await localizeRecordsUncached(records, localeCode, kind);
    return { ...localized, reviews: [...localized.reviews] };
  },
  ["public-localized-records-v1"],
  {
    revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
    tags: (_records, _localeCode, kind) => [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_TRANSLATIONS_TAG, KIND_DATA_TAG[kind]("")],
  },
);

export async function localizeRecords<T extends { slug: string }>(
  records: readonly T[],
  localeCode: string,
  kind: TranslationRecordKind,
): Promise<LocalizedRecords<T>> {
  if (!shouldCacheLocalization(localeCode) || PER_RECORD_TRANSLATION_TAG[kind]) {
    return localizeRecordsUncached(records, localeCode, kind);
  }
  const cached = await localizeRecordsCached(records, localeCode, kind);
  return { ...cached, records: cached.records as T[], reviews: new Map(cached.reviews) };
}

function reviewsBySlug(
  segments: readonly Segment[],
  decisions: readonly (NarrativeOverlayDecision | null)[],
  approvedAt: readonly (number | null)[],
  translations: ReadonlyMap<string, string>,
): Map<string, PageReviewState> {
  const grouped = new Map<string, { decisions: (NarrativeOverlayDecision | null)[]; approvedAt: (number | null)[]; machine: boolean[] }>();
  segments.forEach((segment, index) => {
    let entry = grouped.get(segment.slug);
    if (!entry) {
      entry = { decisions: [], approvedAt: [], machine: [] };
      grouped.set(segment.slug, entry);
    }
    entry.decisions.push(decisions[index] ?? null);
    entry.approvedAt.push(approvedAt[index] ?? null);
    entry.machine.push(translations.has(segment.hash));
  });
  return new Map([...grouped].map(([slug, entry]) => [slug, pageReviewState(entry.decisions, entry.approvedAt, entry.machine)]));
}

export async function localizeDataset<T extends Record<string, unknown>>(
  dataset: { items: readonly T[] },
  corpus: CorpusDescriptor,
  localeCode: string,
): Promise<{ dataset: { items: T[] }; applied: number; missing: number }> {
  const items = dataset.items as T[];
  const segments = extractSegments({ items }, corpus).segments;
  const translations = await readTranslations(
    localeCode,
    [...new Set<string>(segments.map((segment: Segment) => segment.hash))],
  );
  const assembled = assembleLocaleDataset({ items }, segments, translations, {
    locale: localeCode,
    corpus,
  });
  return {
    dataset: assembled.dataset as { items: T[] },
    applied: assembled.applied,
    missing: assembled.missing,
  };
}

export type RefreshOutcome = {
  slug: string;
  locale: string;
  segments: number;
  requested: number;
  skippedApproved: number;
  locked: boolean;
  stored: number;
  rejected: { hash: string; defects: string[] }[];
  deferred: number;
  usage: { prompt: number; completion: number; requests: number };
};

export async function translateUnits(
  units: readonly WorkUnit[],
  context: TranslationContext,
  apiKey: string,
  options: TranslationExecutionOptions = {},
): Promise<Pick<RefreshOutcome, "stored" | "rejected" | "deferred" | "usage">> {
  const { signal, wave } = options;
  const requestPool = options.requestPool ?? createTranslationRequestPool(REFRESH_CONCURRENCY);
  const { locale, glossary, kinds, glosses, uses, styleGuide, promptVersion, stamper } = context;
  const localeCode = locale.code;
  const usage = { prompt: 0, completion: 0, requests: 0 };
  const rows: TranslationSegmentRow[] = [];
  const rejected: RefreshOutcome["rejected"] = [];
  let deferred = 0;
  const generation = options.generation === undefined ? "" : `\u0000${options.generation}`;
  const claim = wave ? wave.claim(localeCode, units, (unit) => `${stamper.stamp(unit.source).version}${generation}`) : soloClaim(units);

  const batches = planBatches(claim.owned);
  const settled = new Set<string>();
  const settle = async (batch: readonly WorkUnit[], verdicts: readonly SegmentVerdict[]) => {
    const fresh = verdicts.filter((verdict) => !settled.has(verdict.unit.hash));
    if (fresh.length === 0) return;
    for (const verdict of fresh) settled.add(verdict.unit.hash);
    const batchRows: TranslationSegmentRow[] = [];
    const batchRejected: RefreshOutcome["rejected"] = [];
    for (const verdict of fresh) {
      if (isBlocking(verdict.defects) || verdict.target.length === 0) {
        batchRejected.push({ hash: verdict.unit.hash, defects: verdict.defects });
        continue;
      }
      const stamp = stamper.stamp(verdict.unit.source);
      batchRows.push({
        locale: localeCode,
        hash: verdict.unit.hash,
        source: verdict.unit.source,
        target: verdict.target,
        model: TRANSLATION_MODEL,
        prompt_version: promptVersion,
        segment_version: stamp.version,
        glossary_terms: stamp.terms,
      });
    }
    options.onSent?.(fresh.length);
    await claim.settle(batchRows, batchRejected);
    if (batchRows.length > 0) options.onStored?.(batchRows.length);
    await Promise.all([
      clearTranslationRejections(localeCode, batchRows.map((row) => row.hash)),
      writeTranslationRejections(batchRejected.map((entry) => ({
        locale: localeCode,
        hash: entry.hash,
        source: batch.find((unit) => unit.hash === entry.hash)?.source ?? "",
        defects: entry.defects,
      }))),
    ]);
    rows.push(...batchRows);
    rejected.push(...batchRejected);
  };
  let cursor = 0;
  const results = await Promise.allSettled(
    Array.from({ length: Math.min(requestPool.limit, batches.length) }, async () => {
      while (cursor < batches.length) {
        signal?.throwIfAborted();
        const batch = batches[cursor];
        cursor += 1;
        const verdicts = await translateBatchWithRetries({
          units: batch,
          locale,
          glossary,
          kinds,
          glosses,
          uses,
          styleGuide,
          model: TRANSLATION_MODEL,
          apiKey,
          signal,
          deadline: options.deadline,
          schedule: (task) => requestPool.run(task),
          onSettled: (done) => settle(batch, done),
          onUsage: (used) => {
            usage.prompt += used.prompt;
            usage.completion += used.completion;
            usage.requests += 1;
            options.onUsage?.(used);
          },
        });
        const cut = verdicts.filter((verdict) => verdict.deferred);
        claim.defer(cut.map((verdict) => verdict.unit.hash));
        deferred += cut.length;
        await settle(batch, verdicts.filter((verdict) => !verdict.deferred));
      }
    }),
  );

  const failure = results.find((result) => result.status === "rejected");
  claim.abandon(failure?.status === "rejected" ? failure.reason : new Error("Translation segment was never answered"));
  if (failure?.status === "rejected") throw failure.reason;
  signal?.throwIfAborted();
  const shared = await claim.shared();
  return { stored: rows.length + shared.stored, rejected: [...rejected, ...shared.rejected], deferred: deferred + shared.deferred, usage };
}

export async function dueTranslationUnits(units: readonly WorkUnit[], context: TranslationContext, page: { locked?: boolean } = {}): Promise<WorkUnit[]> {
  const stored = await readSegmentStamps(context.locale.code, [...new Set(units.map((unit) => unit.hash))]);
  return units.filter((unit) => {
    const row = stored.get(unit.hash);
    if (!row) return true;
    if (page.locked) return row.prompt_version === STALE_MARK;
    return !isSegmentCurrent(row, context.stamper.stamp(unit.source).version, context.promptVersion);
  });
}

export async function recordHumanCoverage(
  localeCode: string,
  kind: TranslationRecordKind,
  slug: string,
  segments: readonly Segment[],
): Promise<{ covered: Set<string>; locked: boolean }> {
  const [{ approved }, lock] = await Promise.all([
    readPageApprovals(localeCode, kind, segments),
    readPageLock(localeCode, kind, slug),
  ]);
  return { covered: humanCoveredHashes(kind, segments, approved), locked: lock.locked };
}

export async function refreshRecordTranslations(
  record: { slug: string },
  context: TranslationContext,
  kind: TranslationRecordKind,
  apiKey: string,
  options: TranslationExecutionOptions = {},
): Promise<RefreshOutcome> {
  const { signal } = options;
  signal?.throwIfAborted();
  const localeCode = context.locale.code;
  const segments = segmentsOf(record, kind);
  const units = workUnitsOf(segments, kind, recordPage(record, kind));
  await replaceRecordSegments(translationJobSlug(kind, record.slug), units.map((unit) => unit.hash), options.linkFence);
  const human = await recordHumanCoverage(localeCode, kind, record.slug, segments);
  const machineUnits = units.filter((unit) => !human.covered.has(unit.hash));
  const due = await dueTranslationUnits(machineUnits, context, { locked: human.locked });
  const result = due.length > 0
    ? await translateUnits(due, context, apiKey, options)
    : { stored: 0, rejected: [], deferred: 0, usage: { prompt: 0, completion: 0, requests: 0 } };
  return {
    slug: record.slug, locale: localeCode, segments: segments.length, requested: due.length,
    skippedApproved: units.length - machineUnits.length, locked: human.locked, ...result,
  };
}
