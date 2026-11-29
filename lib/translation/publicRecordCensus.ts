import "server-only";

import { getPublicDataReadAdapter, type PublicDataReadAdapter } from "../data/publicData.reads";
import { memoizedEditorRead, sharedEditorRead } from "./editorReadCache";
import { TRANSLATION_RECORD_KINDS, type TranslationRecordKind } from "./liveTranslation";
import { getCoverageInventory } from "./translationCoverage";

export type PublicRecordCounts = Record<TranslationRecordKind, number>;

const CENSUS_REVALIDATE_SECONDS = 300;

async function countRecords(reads: PublicDataReadAdapter): Promise<PublicRecordCounts> {
  const counts = Object.fromEntries(TRANSLATION_RECORD_KINDS.map((kind) => [kind, 0])) as PublicRecordCounts;
  for (const record of (await getCoverageInventory(reads)).records) counts[record.kind] += 1;
  return counts;
}

const cachedArticleSlugs = sharedEditorRead(
  async () => getPublicDataReadAdapter().getPublicSubstanceSlugs(),
  ["dev-translation-article-slugs-v1"],
  CENSUS_REVALIDATE_SECONDS,
);

const cachedRecordCounts = sharedEditorRead(
  async () => countRecords(getPublicDataReadAdapter()),
  ["dev-translation-record-counts-v1"],
  CENSUS_REVALIDATE_SECONDS,
);

const sharedArticleSlugs = memoizedEditorRead(() => cachedArticleSlugs());
const sharedRecordCounts = memoizedEditorRead(() => cachedRecordCounts());

export function readPublicArticleSlugs(reads: PublicDataReadAdapter): Promise<string[]> {
  return reads === getPublicDataReadAdapter() ? sharedArticleSlugs() : reads.getPublicSubstanceSlugs();
}

export function readPublicRecordCounts(reads: PublicDataReadAdapter): Promise<PublicRecordCounts> {
  return reads === getPublicDataReadAdapter() ? sharedRecordCounts() : countRecords(reads);
}
