import "server-only";

import { segmentHash } from "../../scripts/translation/segment-manifest.mjs";
import type { PublicDataReadAdapter } from "../data/publicData.reads";
import {
  publicRecords,
  publicRecordSlugs,
  readTranslationRecord,
  segmentsOf,
  translationJobSlug,
  TRANSLATION_RECORD_KINDS,
  workUnitsOf,
  type TranslationContext,
  type TranslationRecordKind,
} from "./liveTranslation";
import { readLockedPages } from "./pageReviewStore";
import { ReapplyRecordMissingError, recordOfContext, type ReapplyScope } from "./reapply";
import { readReviewEntries } from "./reviewStore";
import { readSegmentCurrency } from "./segmentCurrency";
import { countSegmentDemand, localeSegmentsLinked, type SegmentDemandQuery } from "./segmentStore";
import { classifyPublicRecordLinks, readRecordUnits, UNLINKED_READ_LIMIT } from "./publicRecordUnits";

export type LockedPagesRule = SegmentDemandQuery["lockedPages"];

export type SegmentDemand = {
  machine: number;
  due: number;
  countedFrom: "record links" | "public records" | "re-apply plan";
  recordsRead: number;
  dueHashes?: string[];
};

const CORPUS_MEMO_MS = 10 * 60 * 1000;

type Pairs = { slugs: string[]; hashes: string[] };

const corpusMemo = new Map<string, { at: number; pairs: Promise<Pairs> }>();

function unitPairs(target: Pairs, jobSlug: string, kind: TranslationRecordKind, record: { slug: string }): void {
  for (const unit of workUnitsOf(segmentsOf(record, kind), kind)) {
    target.slugs.push(jobSlug);
    target.hashes.push(unit.hash);
  }
}

function canonicalSlug(record: object, fallback: string): string {
  return "slug" in record && typeof record.slug === "string" ? record.slug : fallback;
}

async function corpusPairs(reads: PublicDataReadAdapter, kinds: readonly TranslationRecordKind[], now: number): Promise<Pairs> {
  const key = [...kinds].sort().join(",");
  const memo = corpusMemo.get(key);
  if (memo && now - memo.at < CORPUS_MEMO_MS) return memo.pairs;
  const pairs = (async () => {
    const found: Pairs = { slugs: [], hashes: [] };
    for (const kind of kinds) {
      for (const record of await publicRecords(reads, kind)) unitPairs(found, translationJobSlug(kind, record.slug), kind, record);
    }
    return found;
  })();
  corpusMemo.set(key, { at: now, pairs });
  pairs.catch(() => corpusMemo.delete(key));
  return pairs;
}

async function readRecordPairs(reads: PublicDataReadAdapter, jobSlugs: readonly string[]): Promise<Pairs> {
  const found: Pairs = { slugs: [], hashes: [] };
  for (const [jobSlug, hashes] of await readRecordUnits(reads, jobSlugs)) {
    for (const hash of hashes) {
      found.slugs.push(jobSlug);
      found.hashes.push(hash);
    }
  }
  return found;
}

async function approvedPairs(locale: string): Promise<Pairs> {
  const pairs: Pairs = { slugs: [], hashes: [] };
  for (const entry of await readReviewEntries(locale, "narrative")) {
    if (!entry.approved || typeof entry.approved !== "object") continue;
    const record = recordOfContext(entry.approved.context);
    if (!record) continue;
    pairs.slugs.push(record);
    pairs.hashes.push(segmentHash(entry.approved.source));
  }
  return pairs;
}

export async function countSegmentsToSend(input: {
  reads: PublicDataReadAdapter;
  context: TranslationContext;
  kinds: readonly TranslationRecordKind[];
  slugs: readonly string[];
  outdated?: readonly string[];
  lockedPages: LockedPagesRule;
  forced: boolean;
  alsoDue?: readonly string[];
  listDue?: boolean;
  now?: number;
}): Promise<SegmentDemand> {
  const locale = input.context.locale.code;
  const [linked, locked, covered, currency] = await Promise.all([
    localeSegmentsLinked(locale),
    readLockedPages(locale),
    approvedPairs(locale),
    input.forced ? Promise.resolve(null) : readSegmentCurrency(input.context, { maxAgeMs: 5000 }),
  ]);
  const base = {
    locale,
    slugs: input.slugs,
    locked: locked.map((page) => translationJobSlug(page.kind as TranslationRecordKind, page.slug)),
    covered,
    stale: [...(currency?.staleHashes ?? []), ...(input.alsoDue ?? [])],
    lockedPages: input.lockedPages,
    forced: input.forced,
    listDue: input.listDue,
  };
  const listed = (counted: { dueHashes?: string[] }) => (counted.dueHashes ? { dueHashes: counted.dueHashes } : {});
  if (linked) {
    const outdated = input.outdated ?? [];
    const first = await countSegmentDemand({ ...base, extra: { slugs: [], hashes: [] }, useLinks: true });
    if (first.unlinked.length === 0 && outdated.length === 0) return { machine: first.machine, due: first.due, countedFrom: "record links", recordsRead: 0, ...listed(first) };
    const pending = [...new Set([...first.unlinked, ...outdated])];
    if (pending.length <= UNLINKED_READ_LIMIT) {
      const extra = await readRecordPairs(input.reads, pending);
      const counted = await countSegmentDemand({ ...base, extra, useLinks: true, replaced: outdated });
      return { machine: counted.machine, due: counted.due, countedFrom: "record links", recordsRead: pending.length, ...listed(counted) };
    }
  }
  const extra = await corpusPairs(input.reads, input.kinds, input.now ?? Date.now());
  const counted = await countSegmentDemand({ ...base, extra, useLinks: false });
  return { machine: counted.machine, due: counted.due, countedFrom: "public records", recordsRead: new Set(extra.slugs).size, ...listed(counted) };
}

export async function publicJobSlugs(
  reads: PublicDataReadAdapter,
  kinds: readonly TranslationRecordKind[],
): Promise<{ slugs: string[]; jobs: Partial<Record<TranslationRecordKind, number>> }> {
  const jobs: Partial<Record<TranslationRecordKind, number>> = {};
  const slugs: string[] = [];
  for (const kind of kinds) {
    const bare = await publicRecordSlugs(reads, kind);
    jobs[kind] = bare.length;
    for (const slug of bare) slugs.push(translationJobSlug(kind, slug));
  }
  return { slugs, jobs };
}

export async function reapplyJobSlugs(reads: PublicDataReadAdapter, scope: ReapplyScope): Promise<string[]> {
  if (scope.kind === "all") return (await publicJobSlugs(reads, TRANSLATION_RECORD_KINDS)).slugs;
  if (scope.kind === "kind") return (await publicJobSlugs(reads, [scope.recordKind])).slugs;
  const record = await readTranslationRecord(reads, scope.recordKind, scope.slug);
  if (!record) throw new ReapplyRecordMissingError(scope.recordKind, scope.slug);
  return [translationJobSlug(scope.recordKind, canonicalSlug(record, scope.slug))];
}

export type ReapplyEstimatePages = { slugs: string[]; outdated: string[] };

export async function reapplyEstimateSlugs(reads: PublicDataReadAdapter, locale: string, scope: ReapplyScope): Promise<ReapplyEstimatePages> {
  if (scope.kind === "record" || !(await localeSegmentsLinked(locale))) return { slugs: await reapplyJobSlugs(reads, scope), outdated: [] };
  const links = await classifyPublicRecordLinks(reads, scope.kind === "all" ? TRANSLATION_RECORD_KINDS : [scope.recordKind]);
  if (links.unlinked.length + links.outdated.length > UNLINKED_READ_LIMIT) return { slugs: await reapplyJobSlugs(reads, scope), outdated: [] };
  return { slugs: [...links.current.map((record) => record.jobSlug), ...links.unlinked, ...links.outdated], outdated: [...links.outdated] };
}
