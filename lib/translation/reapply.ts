import "server-only";

import { randomUUID } from "node:crypto";

import type { PublicDataReadAdapter } from "../data/publicData.reads";
import {
  readTranslationRecord,
  recordHumanCoverage,
  segmentsOf,
  translationJobSlug,
  TRANSLATION_RECORD_KINDS,
  type TranslationRecordKind,
} from "./liveTranslation";
import { readLockedPages } from "./pageReviewStore";
import { readReviewEntries } from "./reviewStore";
import { enqueueTranslationJobs, markSegmentsForReapply } from "./segmentStore";
import { getCoverageInventory } from "./translationCoverage";
import { segmentHash } from "../../scripts/translation/segment-manifest.mjs";

export type ReapplyScope =
  | { kind: "record"; recordKind: TranslationRecordKind; slug: string }
  | { kind: "kind"; recordKind: TranslationRecordKind }
  | { kind: "all" };

export type ReapplyPlan = { records: string[]; hashes: string[]; skippedLocked: string[]; includeLocked: boolean };

export type ReapplyOutcome = { runId: string | null; pages: number; segments: number; skippedLocked: number };

export class ReapplyRecordMissingError extends Error {
  constructor(kind: TranslationRecordKind, slug: string) {
    super(`No public ${kind} is published at "${slug}".`);
    this.name = "ReapplyRecordMissingError";
  }
}

export function describeReapplyScope(scope: ReapplyScope): string {
  if (scope.kind === "record") return `${scope.recordKind} "${scope.slug}"`;
  if (scope.kind === "kind") return `every ${scope.recordKind}`;
  return `every kind (${TRANSLATION_RECORD_KINDS.join(", ")})`;
}

function recordOfContext(context: string): string | null {
  try {
    const value = JSON.parse(context) as { kind?: unknown; slug?: unknown };
    return typeof value.kind === "string" && typeof value.slug === "string"
      ? translationJobSlug(value.kind as TranslationRecordKind, value.slug)
      : null;
  } catch {
    return null;
  }
}

async function approvedHashesByRecord(locale: string): Promise<Map<string, Set<string>>> {
  const byRecord = new Map<string, Set<string>>();
  for (const entry of await readReviewEntries(locale, "narrative")) {
    if (!entry.approved) continue;
    const record = recordOfContext(entry.approved.context);
    if (!record) continue;
    const hashes = byRecord.get(record) ?? new Set<string>();
    hashes.add(segmentHash(entry.approved.source));
    byRecord.set(record, hashes);
  }
  return byRecord;
}

export async function planReapply(
  reads: PublicDataReadAdapter,
  locale: string,
  scope: ReapplyScope,
  options: { includeLocked?: boolean } = {},
): Promise<ReapplyPlan> {
  const includeLocked = options.includeLocked === true;
  const locked = new Set((await readLockedPages(locale)).map((page) => translationJobSlug(page.kind as TranslationRecordKind, page.slug)));
  if (scope.kind === "record") {
    const record = await readTranslationRecord(reads, scope.recordKind, scope.slug);
    if (!record) throw new ReapplyRecordMissingError(scope.recordKind, scope.slug);
    const jobSlug = translationJobSlug(scope.recordKind, scope.slug);
    if (locked.has(jobSlug) && !includeLocked) return { records: [], hashes: [], skippedLocked: [jobSlug], includeLocked };
    const segments = segmentsOf({ ...(record as Record<string, unknown>), slug: scope.slug }, scope.recordKind);
    const { covered } = await recordHumanCoverage(locale, scope.recordKind, scope.slug, segments);
    return {
      records: [jobSlug],
      hashes: [...new Set(segments.map((segment) => segment.hash))].filter((hash) => !covered.has(hash)),
      skippedLocked: [],
      includeLocked,
    };
  }
  const [inventory, approved] = await Promise.all([getCoverageInventory(reads), approvedHashesByRecord(locale)]);
  const chosen = inventory.records.filter((record) => scope.kind === "all" || record.kind === scope.recordKind);
  const skippedLocked: string[] = [];
  const records: string[] = [];
  const hashes = new Set<string>();
  for (const record of chosen) {
    const jobSlug = translationJobSlug(record.kind, record.slug);
    if (locked.has(jobSlug) && !includeLocked) {
      skippedLocked.push(jobSlug);
      continue;
    }
    records.push(jobSlug);
    const human = approved.get(jobSlug);
    for (const unit of record.units) if (!human?.has(unit.hash)) hashes.add(unit.hash);
  }
  return { records, hashes: [...hashes], skippedLocked, includeLocked };
}

export async function applyReapply(locale: string, plan: ReapplyPlan): Promise<ReapplyOutcome> {
  const segments = await markSegmentsForReapply(locale, plan.hashes);
  if (plan.records.length === 0) return { runId: null, pages: 0, segments, skippedLocked: plan.skippedLocked.length };
  const runId = randomUUID();
  const queued = await enqueueTranslationJobs([locale], plan.records, { run: { id: runId, mode: "bulk" }, includeLocked: plan.includeLocked });
  return { runId, pages: queued.queued, segments, skippedLocked: plan.skippedLocked.length + queued.skippedLocked };
}
