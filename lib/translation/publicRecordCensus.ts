import "server-only";

import { createHash } from "node:crypto";

import { getPublicDataReadAdapter, type PublicDataReadAdapter } from "../data/publicData.reads";
import { memoizedEditorRead, sharedEditorRead } from "./editorReadCache";
import { translationJobSlug, TRANSLATION_RECORD_KINDS, type TranslationRecordKind } from "./liveTranslation";
import { getCoverageInventory } from "./translationCoverage";

export type PublicRecordCounts = Record<TranslationRecordKind, number>;

export type PublicRecordCensus = {
  generatedAt: number;
  counts: PublicRecordCounts;
  units: Record<string, string>;
};

const CENSUS_REVALIDATE_SECONDS = 300;

export function unitDigest(hashes: readonly string[]): string {
  return createHash("md5").update([...new Set(hashes)].sort().join(",")).digest("hex").slice(0, 12);
}

async function takeCensus(reads: PublicDataReadAdapter): Promise<PublicRecordCensus> {
  const inventory = await getCoverageInventory(reads);
  const counts = Object.fromEntries(TRANSLATION_RECORD_KINDS.map((kind) => [kind, 0])) as PublicRecordCounts;
  const units: Record<string, string> = {};
  for (const record of inventory.records) {
    counts[record.kind] += 1;
    if (record.units.length) units[translationJobSlug(record.kind, record.slug)] = unitDigest(record.units.map((unit) => unit.hash));
  }
  return { generatedAt: inventory.generatedAt, counts, units };
}

const cachedArticleSlugs = sharedEditorRead(
  async () => getPublicDataReadAdapter().getPublicSubstanceSlugs(),
  ["dev-translation-article-slugs-v1"],
  CENSUS_REVALIDATE_SECONDS,
);

const cachedCensus = sharedEditorRead(
  async () => takeCensus(getPublicDataReadAdapter()),
  ["dev-translation-record-census-v2"],
  CENSUS_REVALIDATE_SECONDS,
);

const sharedArticleSlugs = memoizedEditorRead(() => cachedArticleSlugs());
const sharedCensus = memoizedEditorRead(() => cachedCensus());

export function readPublicArticleSlugs(reads: PublicDataReadAdapter): Promise<string[]> {
  return reads === getPublicDataReadAdapter() ? sharedArticleSlugs() : reads.getPublicSubstanceSlugs();
}

export function readPublicRecordCensus(reads: PublicDataReadAdapter): Promise<PublicRecordCensus> {
  return reads === getPublicDataReadAdapter() ? sharedCensus() : takeCensus(reads);
}
