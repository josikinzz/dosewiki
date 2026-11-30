import "server-only";

import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { kindInContext } from "../../scripts/translation/locales.mjs";
import { carriesRendering } from "../../scripts/translation/glossary-use.mjs";
import { findLeftoverLatin, findRepeatedPunctuation } from "../../scripts/translation/validate.mjs";
import {
  parseTranslationJobSlug, publicRecords, segmentsOf, translationJobSlug, workUnitsOf, TRANSLATION_RECORD_KINDS,
  type TranslationContext, type TranslationRecordKind,
} from "./liveTranslation";
import { readLockedPages } from "./pageReviewStore";
import { coveragePagePath } from "./pageReview";
import { localeSegmentsLinked, readRecordsOfSegments, readTranslationRejections, translationQueueCoverage } from "./segmentStore";
import type { CoverageCounts, TranslationCoverageResponse } from "./translationCoverageTypes";
import type { Segment } from "../../scripts/translation/segment-manifest.mjs";
import { readReviewEntries } from "./reviewStore";
import { summarizeTranslationProgress } from "./translationProgress";
import type { TranslationProgress } from "./translationCoverageTypes";
import { compareLinkedRecords } from "./linkedInventory";
import { readLocaleSegmentRows } from "./localeSegmentRows";
import { readPublicArticleSlugs, type PublicRecordCounts } from "./publicRecordCensus";
import { readPublicRecordUnits, type RecordUnits } from "./publicRecordUnits";
import { readSegmentTermIndex } from "./segmentCurrency";
import { isSegmentCurrent } from "./segmentStamp";

export type CoverageSourceRecord = {
  kind: TranslationRecordKind;
  slug: string;
  units: Array<{ hash: string; source: string }>;
  segments: Segment[];
  priority: string | null;
};
export type CoverageInventory = { generatedAt: number; records: CoverageSourceRecord[] };
export type CoverageStoredUnit = { hash: string; target: string; prompt_version: string; segment_version?: string | null };
const INVENTORY_TTL_MS = 5 * 60_000;
const MAX_INVENTORY_UNITS = 500_000;
const PAGES_LIMIT = 200;
const inventoryCache = new WeakMap<PublicDataReadAdapter, { value?: CoverageInventory; pending?: Promise<CoverageInventory> }>();

export async function buildCoverageInventory(reads: PublicDataReadAdapter): Promise<CoverageInventory> {
  const records: CoverageSourceRecord[] = [];
  let units = 0;
  for (const kind of TRANSLATION_RECORD_KINDS) {
    const sources = kind === "article" && reads.getPublicTranslationSubstanceDocuments
      ? await reads.getPublicTranslationSubstanceDocuments()
      : kind === "effect" && reads.getPublicEffectArticles
        ? await reads.getPublicEffectArticles()
        : await publicRecords(reads, kind);
    for (const source of sources) {
      const segments = segmentsOf(source, kind);
      const recordUnits = workUnitsOf(segments, kind).map(({ hash, source: text }) => ({ hash, source: text }));
      units += recordUnits.length;
      if (units > MAX_INVENTORY_UNITS) throw new Error("Translation inventory exceeds the interactive audit limit. Run the offline coverage audit.");
      const priority = (source as { priority?: unknown }).priority;
      records.push({ kind, slug: source.slug, units: recordUnits, segments, priority: typeof priority === "string" ? priority : null });
    }
  }
  return { generatedAt: Date.now(), records };
}

export async function getCoverageInventory(reads: PublicDataReadAdapter): Promise<CoverageInventory> {
  let entry = inventoryCache.get(reads);
  if (!entry) { entry = {}; inventoryCache.set(reads, entry); }
  if (entry.value && Date.now() - entry.value.generatedAt < INVENTORY_TTL_MS) return entry.value;
  if (!entry.pending) {
    entry.pending = buildCoverageInventory(reads).then((value) => { entry.value = value; return value; })
      .finally(() => { entry.pending = undefined; });
  }
  return entry.pending;
}

export { coveragePagePath } from "./pageReview";
export type TranslationHashUsage = {
  pages: Array<{ label: string; href: string; kind: TranslationRecordKind; slug: string }>;
  total: number;
};

export async function getTranslationHashUsages(
  hashes: readonly string[],
  pageLimit = 20,
): Promise<Record<string, TranslationHashUsage>> {
  const selected = new Set(hashes);
  if (selected.size > 200) throw new Error("Inspect at most 200 translation hashes at once.");
  const result: Record<string, TranslationHashUsage> = Object.fromEntries([...selected].map((hash) => [hash, { pages: [], total: 0 }]));
  if (!selected.size) return result;
  const limit = Number.isFinite(pageLimit) ? Math.max(1, Math.min(50, Math.floor(pageLimit))) : 20;
  const records = (await readRecordsOfSegments([...selected]))
    .map((row) => ({ ...parseTranslationJobSlug(row.slug), hash: row.hash }))
    .sort((a, b) => compareLinkedRecords(a, b));
  for (const record of records) {
    const usage = result[record.hash];
    if (!usage) continue;
    usage.total += 1;
    if (usage.pages.length < limit) usage.pages.push({
      label: record.slug, href: coveragePagePath(record.kind, record.slug), kind: record.kind, slug: record.slug,
    });
  }
  return result;
}

const COVERAGE_EXCLUSIONS = [
  "This inventory covers the six runtime record corpora, not every rendered page or UI string.",
  "Source identity, URLs, numeric fields, citation metadata, attribution, and other corpus-excluded fields remain canonical by design.",
  "Blog publications, unpublished records, and non-publishable replications are outside these public translation corpora.",
  "Copy blocks, About content, warning datasets, UI catalogs, and generated labels need separate catalog or rendered-page verification.",
  "Current means the stored translation's own stamp matches the glossary rows its English uses today, or, for a row without a stamp (not yet backfilled), that its language digest equals today's. It does not mean human-reviewed, linguistically correct, or verified live.",
  "Locked counts pages a translator approved and locked. Their machine rows are no longer refreshed automatically. Under a paragraph with an approval that applies, a stale count describes the hidden machine layer; a paragraph whose English changed or that is new shows readers its machine translation, so a stale count there is visible.",
  "Glossary disagreements are advisory and may need a contextual exception; they overlap storage states.",
  "Doubled punctuation and leftover English count stored targets and overlap storage states. Doubled punctuation blocks new output; leftover English is a review finding.",
];

const emptyCounts = (): CoverageCounts => ({ records: 0, units: 0, current: 0, missing: 0, stale: 0, rejected: 0, glossaryMisses: 0, repeatedPunctuation: 0, leftoverLatin: 0, locked: 0 });

export const lockedPageKey = (kind: string, slug: string) => `${kind}\u0000${slug}`;

export async function getTranslationProgress(reads: PublicDataReadAdapter, locale: string): Promise<TranslationProgress> {
  const [inventory, { rows }, rejections, lockedPages, reviews] = await Promise.all([
    getCoverageInventory(reads), readLocaleSegmentRows(locale), readTranslationRejections(locale), readLockedPages(locale), readReviewEntries(locale, "narrative"),
  ]);
  const stored = new Set<string>();
  for (const row of rows.values()) if (row.target.trim()) stored.add(row.hash);
  return summarizeTranslationProgress({
    locale,
    records: inventory.records.map((record) => ({ kind: record.kind, slug: record.slug, priority: record.priority, href: coveragePagePath(record.kind, record.slug), segments: record.segments })),
    stored,
    rejected: new Set(rejections.keys()),
    reviews,
    locked: new Set(lockedPages.map((page) => lockedPageKey(page.kind, page.slug))),
  });
}

export type TranslationCoverageCounts = Omit<TranslationCoverageResponse, "progress">;

type UnitFacts = { repeatedPunctuation: boolean; leftoverLatin: boolean };

type CoverageRecords = { generatedAt: number; counts: PublicRecordCounts; records: readonly RecordUnits[] };

async function readCoverageRecords(reads: PublicDataReadAdapter, locale: string): Promise<CoverageRecords> {
  if (await localeSegmentsLinked(locale)) {
    const linked = await readPublicRecordUnits(reads, TRANSLATION_RECORD_KINDS);
    if (linked) return linked;
  }
  const inventory = await getCoverageInventory(reads);
  const counts = Object.fromEntries(TRANSLATION_RECORD_KINDS.map((kind) => [kind, 0])) as PublicRecordCounts;
  const records: RecordUnits[] = [];
  for (const record of inventory.records) {
    counts[record.kind] += 1;
    if (record.units.length) records.push({ kind: record.kind, slug: record.slug, jobSlug: translationJobSlug(record.kind, record.slug), hashes: record.units.map((unit) => unit.hash) });
  }
  records.sort(compareLinkedRecords);
  return { generatedAt: inventory.generatedAt, counts, records };
}

export async function getTranslationCoverageCounts(reads: PublicDataReadAdapter, context: TranslationContext): Promise<TranslationCoverageCounts> {
  const locale = context.locale.code;
  const [inventory, latinNames, termIndex, { rows }, rejections, queue, lockedPages] = await Promise.all([
    readCoverageRecords(reads, locale), readPublicArticleSlugs(reads), readSegmentTermIndex(context, { maxAgeMs: 5000 }),
    readLocaleSegmentRows(locale), readTranslationRejections(locale), translationQueueCoverage(locale), readLockedPages(locale),
  ]);
  const { counts } = inventory;
  const locked = new Set(lockedPages.map((page) => lockedPageKey(page.kind, page.slug)));
  const uses = context.uses ?? {};
  const chinese = context.locale.scriptGate === "simplified";
  const summary = emptyCounts();
  const byKind = TRANSLATION_RECORD_KINDS.map((kind) => ({ kind, ...emptyCounts() }));
  for (const entry of byKind) {
    entry.records = counts[entry.kind] ?? 0;
    summary.records += entry.records;
  }
  const facts = new Map<string, UnitFacts>();
  const factsOf = (hash: string, source: string, target: string): UnitFacts => {
    let known = facts.get(hash);
    if (!known) {
      const shown = target.trim().length > 0;
      known = {
        repeatedPunctuation: shown && findRepeatedPunctuation(source, target).length > 0,
        leftoverLatin: chinese && shown && findLeftoverLatin({ source, target, glossary: context.glossary, glossaryUses: uses, latinNames }).length > 0,
      };
      facts.set(hash, known);
    }
    return known;
  };
  const pages: TranslationCoverageResponse["pages"] = [];
  const unique = new Set<string>();
  let affectedPagesTotal = 0;
  for (const record of inventory.records) {
    const recordCounts = emptyCounts();
    if (locked.has(lockedPageKey(record.kind, record.slug))) recordCounts.locked = 1;
    const kinds = new Set([record.kind]);
    for (const hash of record.hashes) {
      unique.add(hash);
      recordCounts.units += 1;
      const row = rows.get(hash);
      const matched = row ? termIndex.matched.get(hash) ?? context.stamper.matchedTerms(row.source) : [];
      if (rejections.has(hash)) recordCounts.rejected += 1;
      else if (!row || !row.target.trim()) recordCounts.missing += 1;
      else if (!isSegmentCurrent(row, context.stamper.stampOfTerms(matched).version, context.promptVersion)) recordCounts.stale += 1;
      else recordCounts.current += 1;
      if (!row) continue;
      if (matched.some((term) => kindInContext(context.kinds[term] ?? "", kinds) && !carriesRendering(row.target, context.glossary[term], uses[term], { locale: context.locale.code }))) recordCounts.glossaryMisses += 1;
      const unit = factsOf(hash, row.source, row.target);
      if (unit.repeatedPunctuation) recordCounts.repeatedPunctuation += 1;
      if (unit.leftoverLatin) recordCounts.leftoverLatin += 1;
    }
    const kindCounts = byKind.find((entry) => entry.kind === record.kind)!;
    for (const key of Object.keys(recordCounts) as Array<keyof CoverageCounts>) {
      if (key === "records") continue;
      summary[key] += recordCounts[key];
      kindCounts[key] += recordCounts[key];
    }
    if (recordCounts.missing + recordCounts.stale + recordCounts.rejected + recordCounts.glossaryMisses + recordCounts.repeatedPunctuation + recordCounts.leftoverLatin > 0) {
      affectedPagesTotal += 1;
      if (pages.length < PAGES_LIMIT) pages.push({ ...recordCounts, records: 1, kind: record.kind, slug: record.slug, href: coveragePagePath(record.kind, record.slug) });
    }
  }
  return {
    ok: true, locale, generatedAt: Date.now(), inventoryGeneratedAt: inventory.generatedAt,
    scope: "public-records", uniqueHashes: unique.size, summary, byKind, pages, affectedPagesTotal, pagesLimit: PAGES_LIMIT, queue,
    exclusions: COVERAGE_EXCLUSIONS,
    publication: { status: "unverified", message: "Stored coverage and completed jobs do not establish what is deployed or rendered. Verify the public mirror separately." },
  };
}

export async function getTranslationCoverage(reads: PublicDataReadAdapter, context: TranslationContext): Promise<TranslationCoverageResponse> {
  const counts = await getTranslationCoverageCounts(reads, context);
  return { ...counts, progress: await getTranslationProgress(reads, context.locale.code) };
}
