import "server-only";

import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { kindInContext } from "../../scripts/translation/locales.mjs";
import { carriesRendering } from "../../scripts/translation/glossary-use.mjs";
import { findLeftoverLatin, findRepeatedPunctuation } from "../../scripts/translation/validate.mjs";
import {
  publicRecords, readTranslationRecord, segmentsOf, workUnitsOf, TRANSLATION_RECORD_KINDS,
  type TranslationContext, type TranslationRecordKind,
} from "./liveTranslation";
import { getPublicDataReadAdapter } from "../data/publicData.reads";
import { resolvePageNarratives } from "./narrativeIdentity";
import { readPageApprovals } from "./narrativeOverlay";
import { readLockedPages } from "./pageReviewStore";
import { coveragePagePath, isFullyReviewed, pageReviewState } from "./pageReview";
import {
  readTranslationCoverageRows, readTranslationRejections, translationQueueCoverage,
  type TranslationRejectionRow,
} from "./segmentStore";
import { isSegmentCurrent } from "./segmentStamp";
import type { CoverageCounts, TranslationCoverageResponse, TranslationQueueCoverage } from "./translationCoverageTypes";
import type { Segment } from "../../scripts/translation/segment-manifest.mjs";
import { readReviewEntries } from "./reviewStore";
import { summarizeTranslationProgress } from "./translationProgress";
import type { ReviewEntry } from "./reviewTypes";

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
  reads: PublicDataReadAdapter,
  hashes: readonly string[],
  pageLimit = 20,
): Promise<Record<string, TranslationHashUsage>> {
  const selected = new Set(hashes);
  if (selected.size > 200) throw new Error("Inspect at most 200 translation hashes at once.");
  const result: Record<string, TranslationHashUsage> = Object.fromEntries([...selected].map((hash) => [hash, { pages: [], total: 0 }]));
  if (!selected.size) return result;
  const limit = Number.isFinite(pageLimit) ? Math.max(1, Math.min(50, Math.floor(pageLimit))) : 20;
  const inventory = await getCoverageInventory(reads);
  for (const record of inventory.records) {
    for (const hash of new Set(record.units.map((unit) => unit.hash))) {
      if (!selected.has(hash)) continue;
      const usage = result[hash];
      usage.total += 1;
      if (usage.pages.length < limit) usage.pages.push({
        label: record.slug, href: coveragePagePath(record.kind, record.slug), kind: record.kind, slug: record.slug,
      });
    }
  }
  return result;
}

const emptyCounts = (): CoverageCounts => ({ records: 0, units: 0, current: 0, missing: 0, stale: 0, rejected: 0, glossaryMisses: 0, repeatedPunctuation: 0, leftoverLatin: 0, locked: 0 });

export const lockedPageKey = (kind: string, slug: string) => `${kind}\u0000${slug}`;

export function summarizeTranslationCoverage(input: {
  inventory: CoverageInventory;
  context: TranslationContext;
  stored: ReadonlyMap<string, CoverageStoredUnit>;
  rejections: ReadonlyMap<string, TranslationRejectionRow>;
  queue: TranslationQueueCoverage;
  locked?: ReadonlySet<string>;
  reviews?: readonly ReviewEntry[];
}): TranslationCoverageResponse {
  const { inventory, context, stored, rejections, queue } = input;
  const locked = input.locked ?? new Set<string>();
  const uses = context.uses ?? {};
  const latinNames = inventory.records.filter((record) => record.kind === "article").map((record) => record.slug);
  const chinese = context.locale.scriptGate === "simplified";
  const summary = emptyCounts();
  const byKind = TRANSLATION_RECORD_KINDS.map((kind) => ({ kind, ...emptyCounts() }));
  const pages: TranslationCoverageResponse["pages"] = [];
  let affectedPagesTotal = 0;
  for (const record of inventory.records) {
    const counts = emptyCounts();
    counts.records = 1;
    if (locked.has(lockedPageKey(record.kind, record.slug))) counts.locked = 1;
    const kinds = new Set([record.kind]);
    for (const unit of record.units) {
      counts.units += 1;
      const row = stored.get(unit.hash);
      if (rejections.has(unit.hash)) counts.rejected += 1;
      else if (!row || !row.target.trim()) counts.missing += 1;
      else if (!isSegmentCurrent({ segment_version: row.segment_version ?? null, prompt_version: row.prompt_version }, context.stamper.stamp(unit.source).version, context.promptVersion)) counts.stale += 1;
      else counts.current += 1;
      if (row && context.stamper.matchedTerms(unit.source).some((term) => kindInContext(context.kinds[term] ?? "", kinds) && !carriesRendering(row.target, context.glossary[term], uses[term]))) counts.glossaryMisses += 1;
      if (row?.target.trim() && findRepeatedPunctuation(unit.source, row.target).length > 0) counts.repeatedPunctuation += 1;
      if (chinese && row?.target.trim() && findLeftoverLatin({ source: unit.source, target: row.target, glossary: context.glossary, glossaryUses: uses, latinNames }).length > 0) counts.leftoverLatin += 1;
    }
    const kindCounts = byKind.find((entry) => entry.kind === record.kind)!;
    for (const key of Object.keys(counts) as Array<keyof CoverageCounts>) { summary[key] += counts[key]; kindCounts[key] += counts[key]; }
    if (counts.missing + counts.stale + counts.rejected + counts.glossaryMisses + counts.repeatedPunctuation + counts.leftoverLatin > 0) {
      affectedPagesTotal += 1;
      if (pages.length < PAGES_LIMIT) pages.push({ ...counts, kind: record.kind, slug: record.slug, href: coveragePagePath(record.kind, record.slug) });
    }
  }
  return {
    ok: true, locale: context.locale.code, generatedAt: Date.now(), inventoryGeneratedAt: inventory.generatedAt,
    progress: summarizeTranslationProgress({
      locale: context.locale.code,
      records: inventory.records.map((record) => ({ kind: record.kind, slug: record.slug, priority: record.priority, href: coveragePagePath(record.kind, record.slug), segments: record.segments })),
      stored: new Set([...stored.values()].filter((row) => row.target.trim()).map((row) => row.hash)),
      rejected: new Set(rejections.keys()),
      reviews: input.reviews ?? [],
      locked,
    }),
    scope: "public-records", uniqueHashes: new Set(inventory.records.flatMap((record) => record.units.map((unit) => unit.hash))).size, summary, byKind, pages, affectedPagesTotal, pagesLimit: PAGES_LIMIT, queue,
    exclusions: [
      "This inventory covers the six runtime record corpora, not every rendered page or UI string.",
      "Source identity, URLs, numeric fields, citation metadata, attribution, and other corpus-excluded fields remain canonical by design.",
      "Blog publications, unpublished records, and non-publishable replications are outside these public translation corpora.",
      "Copy blocks, About content, warning datasets, UI catalogs, and generated labels need separate catalog or rendered-page verification.",
      "Current means the stored translation's own stamp matches the glossary rows its English uses today, or, for a row without a stamp (not yet backfilled), that its language digest equals today's. It does not mean human-reviewed, linguistically correct, or verified live.",
      "Locked counts pages a translator approved and locked. Their machine rows are no longer refreshed automatically, so stale counts on a locked page describe the hidden machine layer, not what readers see.",
      "Glossary disagreements are advisory and may need a contextual exception; they overlap storage states.",
      "Doubled punctuation and leftover English count stored targets and overlap storage states. Doubled punctuation blocks new output; leftover English is a review finding.",
    ],
    publication: { status: "unverified", message: "Stored coverage and completed jobs do not establish what is deployed or rendered. Verify the public mirror separately." },
  };
}

export async function getTranslationCoverage(reads: PublicDataReadAdapter, context: TranslationContext): Promise<TranslationCoverageResponse> {
  const inventory = await getCoverageInventory(reads);
  const hashes = [...new Set(inventory.records.flatMap((record) => record.units.map((unit) => unit.hash)))];
  const stored = new Map<string, CoverageStoredUnit>();
  const rejections = new Map<string, TranslationRejectionRow>();
  for (let start = 0; start < hashes.length; start += 1000) {
    const batch = hashes.slice(start, start + 1000);
    const [rows, rejected] = await Promise.all([
      readTranslationCoverageRows(context.locale.code, batch), readTranslationRejections(context.locale.code, batch),
    ]);
    for (const row of rows) stored.set(row.hash, row);
    for (const [hash, row] of rejected) rejections.set(hash, row);
  }
  const [queue, lockedPages, reviews] = await Promise.all([
    translationQueueCoverage(context.locale.code), readLockedPages(context.locale.code), readReviewEntries(context.locale.code, "narrative"),
  ]);
  const locked = new Set(lockedPages.map((page) => lockedPageKey(page.kind, page.slug)));
  return summarizeTranslationCoverage({ inventory, context, stored, rejections, queue, locked, reviews });
}
