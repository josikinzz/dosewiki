import "server-only";

import { randomUUID } from "node:crypto";

import type { PublicDataReadAdapter } from "../data/publicData.reads";
import {
  readTranslationRecord,
  segmentsOf,
  translationJobSlug,
  TRANSLATION_RECORD_KINDS,
  type TranslationRecordKind,
} from "./liveTranslation";
import { enqueueTranslationJobs, markSegmentsForReapply } from "./segmentStore";
import { getCoverageInventory } from "./translationCoverage";

export type ReapplyScope =
  | { kind: "record"; recordKind: TranslationRecordKind; slug: string }
  | { kind: "kind"; recordKind: TranslationRecordKind }
  | { kind: "all" };

export type ReapplyPlan = { records: string[]; hashes: string[] };

export type ReapplyOutcome = { runId: string | null; pages: number; segments: number };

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

export async function planReapply(reads: PublicDataReadAdapter, scope: ReapplyScope): Promise<ReapplyPlan> {
  if (scope.kind === "record") {
    const record = await readTranslationRecord(reads, scope.recordKind, scope.slug);
    if (!record) throw new ReapplyRecordMissingError(scope.recordKind, scope.slug);
    const segments = segmentsOf({ ...(record as Record<string, unknown>), slug: scope.slug }, scope.recordKind);
    return { records: [translationJobSlug(scope.recordKind, scope.slug)], hashes: [...new Set(segments.map((segment) => segment.hash))] };
  }
  const inventory = await getCoverageInventory(reads);
  const chosen = inventory.records.filter((record) => scope.kind === "all" || record.kind === scope.recordKind);
  return {
    records: chosen.map((record) => translationJobSlug(record.kind, record.slug)),
    hashes: [...new Set(chosen.flatMap((record) => record.units.map((unit) => unit.hash)))],
  };
}

export async function applyReapply(locale: string, plan: ReapplyPlan): Promise<ReapplyOutcome> {
  const segments = await markSegmentsForReapply(locale, plan.hashes);
  if (plan.records.length === 0) return { runId: null, pages: 0, segments };
  const runId = randomUUID();
  await enqueueTranslationJobs([locale], plan.records, { run: { id: runId, mode: "bulk" } });
  return { runId, pages: plan.records.length, segments };
}
