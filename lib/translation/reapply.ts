import "server-only";

import { randomUUID } from "node:crypto";

import type { PublicDataReadAdapter } from "../data/publicData.reads";
import {
  publicRecords,
  readTranslationRecord,
  segmentsOf,
  translationJobSlug,
  TRANSLATION_RECORD_KINDS,
  type TranslationRecordKind,
} from "./liveTranslation";
import { readLockedPages } from "./pageReviewStore";
import { readReviewEntries } from "./reviewStore";
import { enqueueTranslationJobs, markSegmentsForReapply } from "./segmentStore";
import { getCoverageInventory } from "./translationCoverage";
import { humanCoveredHashes } from "./narrativeOverlay";
import type { ReviewSnapshot } from "./reviewTypes";

export type ReapplyScope =
  | { kind: "record"; recordKind: TranslationRecordKind; slug: string }
  | { kind: "kind"; recordKind: TranslationRecordKind }
  | { kind: "all" };

export type ReapplyPlan = { records: string[]; hashes: string[]; skippedLocked: string[]; includeLocked: boolean; heldForLocked: number };

export type ReapplyOutcome = { runId: string | null; pages: number; segments: number; skippedLocked: number; heldForLocked: number };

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

export function recordOfContext(context: string): string | null {
  try {
    const value = JSON.parse(context) as { kind?: unknown; slug?: unknown };
    return typeof value.kind === "string" && typeof value.slug === "string"
      ? translationJobSlug(value.kind as TranslationRecordKind, value.slug)
      : null;
  } catch {
    return null;
  }
}

async function approvalsByRecord(locale: string): Promise<{ all: Map<string, ReviewSnapshot>; records: Set<string> }> {
  const all = new Map<string, ReviewSnapshot>();
  const records = new Set<string>();
  for (const entry of await readReviewEntries(locale, "narrative")) {
    if (!entry.approved || typeof entry.approved !== "object") continue;
    all.set(entry.sourceId, entry.approved);
    const record = recordOfContext(entry.approved.context);
    if (record) records.add(record);
  }
  return { all, records };
}

export type MachineDemand = { needed: Set<string>; humanOnly: number; lockedOnly: number };

export async function machineDemand(reads: PublicDataReadAdapter, locale: string): Promise<MachineDemand> {
  const approved = new Map<string, Map<string, ReviewSnapshot>>();
  for (const entry of await readReviewEntries(locale, "narrative")) {
    if (!entry.approved || typeof entry.approved !== "object") continue;
    const record = recordOfContext(entry.approved.context);
    if (!record) continue;
    const byId = approved.get(record) ?? new Map<string, ReviewSnapshot>();
    byId.set(entry.sourceId, entry.approved);
    approved.set(record, byId);
  }
  const locked = new Set((await readLockedPages(locale)).map((page) => translationJobSlug(page.kind as TranslationRecordKind, page.slug)));
  const needed = new Set<string>();
  const seen = new Set<string>();
  const onLocked = new Set<string>();
  for (const kind of TRANSLATION_RECORD_KINDS) {
    for (const record of await publicRecords(reads, kind)) {
      const jobSlug = translationJobSlug(kind, record.slug);
      const segments = segmentsOf(record, kind);
      const covered = humanCoveredHashes(kind, segments, approved.get(jobSlug) ?? new Map());
      for (const segment of segments) {
        seen.add(segment.hash);
        if (covered.has(segment.hash)) continue;
        if (locked.has(jobSlug)) onLocked.add(segment.hash);
        else needed.add(segment.hash);
      }
    }
  }
  let humanOnly = 0;
  let lockedOnly = 0;
  for (const hash of seen) {
    if (needed.has(hash)) continue;
    if (onLocked.has(hash)) lockedOnly += 1;
    else humanOnly += 1;
  }
  return { needed, humanOnly, lockedOnly };
}

function canonicalSlugOf(record: object, fallback: string): string {
  return "slug" in record && typeof record.slug === "string" ? record.slug : fallback;
}

async function machineShownOnLockedPages(
  reads: PublicDataReadAdapter,
  pages: ReadonlyArray<{ kind: string; slug: string }>,
  approved: ReadonlyMap<string, ReviewSnapshot>,
): Promise<Set<string>> {
  const held = new Set<string>();
  for (const page of pages) {
    const kind = page.kind as TranslationRecordKind;
    const record = await readTranslationRecord(reads, kind, page.slug);
    if (!record) continue;
    const segments = segmentsOf({ ...(record as Record<string, unknown>), slug: canonicalSlugOf(record, page.slug) }, kind);
    const covered = humanCoveredHashes(kind, segments, approved);
    for (const segment of segments) if (!covered.has(segment.hash)) held.add(segment.hash);
  }
  return held;
}

function withoutHeld(hashes: Iterable<string>, held: ReadonlySet<string>): { hashes: string[]; heldForLocked: number } {
  const unique = [...new Set(hashes)];
  const kept = unique.filter((hash) => !held.has(hash));
  return { hashes: kept, heldForLocked: unique.length - kept.length };
}

export async function planReapply(
  reads: PublicDataReadAdapter,
  locale: string,
  scope: ReapplyScope,
  options: { includeLocked?: boolean } = {},
): Promise<ReapplyPlan> {
  const includeLocked = options.includeLocked === true;
  const lockedPages = await readLockedPages(locale);
  const locked = new Set(lockedPages.map((page) => translationJobSlug(page.kind as TranslationRecordKind, page.slug)));
  const approved = await approvalsByRecord(locale);
  const held = includeLocked || lockedPages.length === 0 ? new Set<string>() : await machineShownOnLockedPages(reads, lockedPages, approved.all);
  if (scope.kind === "record") {
    const record = await readTranslationRecord(reads, scope.recordKind, scope.slug);
    if (!record) throw new ReapplyRecordMissingError(scope.recordKind, scope.slug);
    const slug = canonicalSlugOf(record, scope.slug);
    const jobSlug = translationJobSlug(scope.recordKind, slug);
    if (locked.has(jobSlug) && !includeLocked) return { records: [], hashes: [], skippedLocked: [jobSlug], includeLocked, heldForLocked: 0 };
    const segments = segmentsOf({ ...(record as Record<string, unknown>), slug }, scope.recordKind);
    const covered = humanCoveredHashes(scope.recordKind, segments, approved.all);
    return {
      records: [jobSlug],
      ...withoutHeld(segments.map((segment) => segment.hash).filter((hash) => !covered.has(hash)), held),
      skippedLocked: [],
      includeLocked,
    };
  }
  const inventory = await getCoverageInventory(reads);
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
    let covered = new Set<string>();
    if (approved.records.has(jobSlug)) {
      const source = await readTranslationRecord(reads, record.kind, record.slug);
      if (source) covered = humanCoveredHashes(record.kind, segmentsOf({ ...(source as Record<string, unknown>), slug: record.slug }, record.kind), approved.all);
    }
    for (const unit of record.units) if (!covered.has(unit.hash)) hashes.add(unit.hash);
  }
  return { records, ...withoutHeld(hashes, held), skippedLocked, includeLocked };
}

export async function applyReapply(locale: string, plan: ReapplyPlan): Promise<ReapplyOutcome> {
  const segments = await markSegmentsForReapply(locale, plan.hashes);
  if (plan.records.length === 0) return { runId: null, pages: 0, segments, skippedLocked: plan.skippedLocked.length, heldForLocked: plan.heldForLocked };
  const runId = randomUUID();
  const queued = await enqueueTranslationJobs([locale], plan.records, { run: { id: runId, mode: "bulk" }, includeLocked: plan.includeLocked });
  return { runId, pages: queued.queued, segments, skippedLocked: plan.skippedLocked.length + queued.skippedLocked, heldForLocked: plan.heldForLocked };
}
