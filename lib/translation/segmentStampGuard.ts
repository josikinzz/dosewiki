import "server-only";

import { getPostgresClient } from "@server/postgres/runtime/backend";
import { glossaryUses } from "../../scripts/translation/glossary-use.mjs";
import { LOCALES, resolveLocale } from "../../scripts/translation/locales.mjs";
import { approvedStyleGuide } from "./approvedStyleGuide";
import { glossaryDetailsOfRow } from "./glossaryDetails";
import { SegmentStampUpgradeError } from "./reviewStore";
import type { ReviewEntry } from "./reviewTypes";
import { localesWithUnstampedSegments, unstampedCurrentSegmentsExist, type SegmentQueryable } from "./segmentStore";
import { STYLE_GUIDE_SOURCE_ID } from "./styleGuideTypes";

type ApprovedRow = { term: string; target: string; kind: string; status: string; variants: unknown; usage_note: string | null; reference: string | null; label_only: boolean | null };

const settled = new WeakMap<object, Set<string>>();

const clientQueryable = (): SegmentQueryable => ({
  query: async (sql, params) => ({ rows: await getPostgresClient().sql<Record<string, unknown>>(sql, params ?? []) }),
});

export async function languageVersionWithin(executor: SegmentQueryable, locale: string): Promise<string> {
  const rows = (await executor.query(
    'SELECT "term", "target", "kind", "status", "variants", "usage_note", "reference", "label_only" FROM "translationGlossary" WHERE "locale" = $1 AND "status" = \'approved\'',
    [locale],
  )).rows as ApprovedRow[];
  const glossRows = (await executor.query('SELECT "term", "gloss" FROM "translationGlossaryTerms"')).rows as Array<{ term: string; gloss: string }>;
  const guide = (await executor.query(
    'SELECT "approved" FROM "translationReviewEntries" WHERE "locale" = $1 AND "scope" = \'style-guide\' AND "source_id" = $2',
    [locale, STYLE_GUIDE_SOURCE_ID],
  )).rows[0] as Pick<ReviewEntry, "approved"> | undefined;
  const approved = rows.map((row) => {
    const details = glossaryDetailsOfRow(row);
    return { ...row, variants: details.variants, usage_note: details.usageNote, reference: details.reference, label_only: details.labelOnly };
  });
  const { promptVersionFor } = await import("./liveTranslation");
  return promptVersionFor(
    resolveLocale(locale),
    Object.fromEntries(approved.map((row) => [row.term, row.target])),
    Object.fromEntries(glossRows.map((row) => [row.term, row.gloss])),
    approvedStyleGuide(guide ?? null),
    glossaryUses(approved),
  );
}

export async function unsettledStampLocales(executor: SegmentQueryable | null, locales?: readonly string[]): Promise<string[]> {
  const on = executor ?? clientQueryable();
  const known = new Set(Object.keys(LOCALES));
  const candidates = locales ?? await localesWithUnstampedSegments(on);
  const unsettled: string[] = [];
  for (const locale of [...new Set(candidates)].filter((code) => known.has(code))) {
    if (await unstampedCurrentSegmentsExist(on, locale, await languageVersionWithin(on, locale))) unsettled.push(locale);
  }
  return unsettled;
}

export async function assertSegmentStampsSettled(executor: SegmentQueryable | null, locales?: readonly string[]): Promise<void> {
  const done = executor ? settled.get(executor) : undefined;
  const wanted = locales?.filter((locale) => !done?.has(locale));
  if (wanted && wanted.length === 0) return;
  const unsettled = await unsettledStampLocales(executor, wanted);
  if (unsettled.length > 0) throw new SegmentStampUpgradeError(unsettled);
  if (executor && wanted) settled.set(executor, new Set([...(done ?? []), ...wanted]));
}
