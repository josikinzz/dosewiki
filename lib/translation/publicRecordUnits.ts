import "server-only";

import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { parseTranslationJobSlug, readTranslationRecord, segmentsOf, workUnitsOf, type TranslationRecordKind } from "./liveTranslation";
import { compareLinkedRecords, readLinkedInventory, type LinkedRecord } from "./linkedInventory";
import { readPublicRecordCensus, unitDigest, type PublicRecordCounts } from "./publicRecordCensus";

export const UNLINKED_READ_LIMIT = 300;
const READ_CONCURRENCY = 2;

export type RecordUnits = Pick<LinkedRecord, "kind" | "slug" | "jobSlug" | "hashes">;

export type PublicRecordLinks = {
  generatedAt: number;
  counts: PublicRecordCounts;
  current: readonly LinkedRecord[];
  unlinked: readonly string[];
  outdated: readonly string[];
};

const linkedDigests = new WeakMap<LinkedRecord, string>();

function digestOf(record: LinkedRecord): string {
  let digest = linkedDigests.get(record);
  if (digest === undefined) {
    digest = unitDigest(record.hashes);
    linkedDigests.set(record, digest);
  }
  return digest;
}

function canonicalSlug(record: object, fallback: string): string {
  return "slug" in record && typeof record.slug === "string" ? record.slug : fallback;
}

export async function readRecordUnits(reads: PublicDataReadAdapter, jobSlugs: readonly string[]): Promise<Map<string, string[]>> {
  const found = new Map<string, string[]>();
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(READ_CONCURRENCY, jobSlugs.length) }, async () => {
    while (cursor < jobSlugs.length) {
      const jobSlug = jobSlugs[cursor];
      cursor += 1;
      const { kind, slug } = parseTranslationJobSlug(jobSlug);
      const record = await readTranslationRecord(reads, kind, slug);
      if (!record) continue;
      const segments = segmentsOf({ ...(record as Record<string, unknown>), slug: canonicalSlug(record, slug) }, kind);
      found.set(jobSlug, [...new Set(workUnitsOf(segments, kind).map((unit) => unit.hash))]);
    }
  }));
  return found;
}

export async function classifyPublicRecordLinks(reads: PublicDataReadAdapter, kinds: readonly TranslationRecordKind[]): Promise<PublicRecordLinks> {
  const [census, linked] = await Promise.all([readPublicRecordCensus(reads), readLinkedInventory()]);
  const wanted = new Set(kinds);
  const byJob = new Map(linked.records.map((record) => [record.jobSlug, record]));
  const current: LinkedRecord[] = [];
  const unlinked: string[] = [];
  const outdated: string[] = [];
  for (const [jobSlug, digest] of Object.entries(census.units)) {
    if (!wanted.has(parseTranslationJobSlug(jobSlug).kind)) continue;
    const record = byJob.get(jobSlug);
    if (!record) unlinked.push(jobSlug);
    else if (digestOf(record) !== digest) outdated.push(jobSlug);
    else current.push(record);
  }
  return { generatedAt: Math.min(census.generatedAt, linked.generatedAt), counts: census.counts, current, unlinked: unlinked.sort(), outdated: outdated.sort() };
}

export async function readPublicRecordUnits(
  reads: PublicDataReadAdapter,
  kinds: readonly TranslationRecordKind[],
): Promise<{ generatedAt: number; counts: PublicRecordCounts; records: RecordUnits[]; read: number } | null> {
  const links = await classifyPublicRecordLinks(reads, kinds);
  const pending = [...links.unlinked, ...links.outdated];
  if (pending.length > UNLINKED_READ_LIMIT) return null;
  const read = pending.length ? await readRecordUnits(reads, pending) : new Map<string, string[]>();
  const records: RecordUnits[] = [...links.current];
  for (const [jobSlug, hashes] of read) {
    if (!hashes.length) continue;
    const { kind, slug } = parseTranslationJobSlug(jobSlug);
    records.push({ kind, slug, jobSlug, hashes });
  }
  records.sort(compareLinkedRecords);
  return { generatedAt: links.generatedAt, counts: links.counts, records, read: pending.length };
}
