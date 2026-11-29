import "server-only";

import { randomUUID } from "node:crypto";

import { glossaryUseOf, termApplies } from "../../scripts/translation/glossary-use.mjs";
import { markRetranslationRequested, readApprovedRowsOfTerm, readGlossaryRows, type TranslationGlossaryRow } from "./glossary";
import { glossaryDetailsOfSnapshot } from "./glossaryDetails";
import { loadGlosses } from "./glossaryGloss";
import { readReviewEntries } from "./reviewStore";
import type { TranslationContext } from "./liveTranslation";
import { glossaryRowDigest, glossaryRowPrompt, isSegmentCurrent, type GlossaryRowPrompt } from "./segmentStamp";
import {
  enqueueTranslationJobs,
  readRecordsOfSegments,
  readSegmentsListingTerms,
  recordSegmentsPopulated,
  scanSegmentsMentioning,
  type SegmentScanRow,
} from "./segmentStore";

export type GlossaryChange = { term: string; previous: GlossaryRowPrompt | null; next: GlossaryRowPrompt | null };

export type TermImpact = { segments: number; pages: number };

export type GlossaryImpact = {
  linked: boolean;
  total: TermImpact;
  unlinked: number;
  terms: Record<string, TermImpact>;
  hashes: string[];
  records: string[];
};

export type GlossaryQueueOutcome =
  | { status: "queued"; runId: string | null; pages: number; segments: number; lockedPages?: number }
  | { status: "pending"; reason: string };

type PromptSource = Pick<TranslationGlossaryRow, "term" | "target" | "kind" | "variants" | "usage_note" | "label_only">;

export function glossaryPromptOf(row: PromptSource, glosses: Readonly<Record<string, string>>): GlossaryRowPrompt {
  return glossaryRowPrompt(row.term, row.target, row.kind, glossaryUseOf(row), glosses[row.term]);
}

const digestOf = (prompt: GlossaryRowPrompt | null) => (prompt ? glossaryRowDigest(prompt) : null);

export async function glossaryChangeImpact(locale: string, changes: readonly GlossaryChange[]): Promise<GlossaryImpact> {
  const effective = changes.filter((change) => digestOf(change.previous) !== digestOf(change.next));
  const affected = new Map<string, Set<string>>(changes.map((change) => [change.term, new Set<string>()]));
  if (effective.length > 0) {
    const nextDigest = new Map(effective.map((change) => [change.term, digestOf(change.next)]));
    const gaining = effective.filter((change) => change.next && (!change.previous || change.previous.labelOnly !== change.next.labelOnly));
    const gainingTerms = new Set(gaining.map((change) => change.term));
    const settled = effective.filter((change) => !gainingTerms.has(change.term));
    const [listed, rematched, unstamped] = await Promise.all([
      readSegmentsListingTerms(locale, effective.map((change) => change.term)),
      scanSegmentsMentioning(locale, gaining.map((change) => change.term)),
      scanSegmentsMentioning(locale, settled.map((change) => change.term), { unstampedOnly: true }),
    ]);
    for (const row of listed) {
      for (const change of effective) {
        const stored = row.glossary_terms?.[change.term];
        if (stored !== undefined && stored !== nextDigest.get(change.term)) affected.get(change.term)!.add(row.hash);
      }
    }
    for (const row of rematched) {
      for (const change of gaining) {
        if (!termApplies(row.source, change.term, { labelOnly: change.next!.labelOnly })) continue;
        if (!row.segment_version || row.glossary_terms?.[change.term] !== nextDigest.get(change.term)) affected.get(change.term)!.add(row.hash);
      }
    }
    for (const row of unstamped) {
      for (const change of settled) {
        const definition = change.next ?? change.previous!;
        if (termApplies(row.source, change.term, { labelOnly: definition.labelOnly })) affected.get(change.term)!.add(row.hash);
      }
    }
  }
  const hashes = [...new Set([...affected.values()].flatMap((set) => [...set]))];
  const linked = hashes.length === 0 ? true : await recordSegmentsPopulated();
  const recordsByHash = new Map<string, Set<string>>();
  if (linked && hashes.length > 0) {
    for (const { slug, hash } of await readRecordsOfSegments(hashes)) {
      const slugs = recordsByHash.get(hash) ?? new Set<string>();
      slugs.add(slug);
      recordsByHash.set(hash, slugs);
    }
  }
  const impactOf = (set: Iterable<string>): TermImpact => {
    let segments = 0;
    const pages = new Set<string>();
    for (const hash of set) {
      const slugs = recordsByHash.get(hash);
      if (!linked) {
        segments += 1;
        continue;
      }
      if (!slugs) continue;
      segments += 1;
      for (const slug of slugs) pages.add(slug);
    }
    return { segments, pages: pages.size };
  };
  const records = [...new Set([...recordsByHash.values()].flatMap((slugs) => [...slugs]))].sort();
  return {
    linked,
    total: impactOf(hashes),
    unlinked: linked ? hashes.filter((hash) => !recordsByHash.has(hash)).length : hashes.length,
    terms: Object.fromEntries([...affected].map(([term, set]) => [term, impactOf(set)])),
    hashes,
    records,
  };
}

export async function pendingDraftChanges(locale: string, terms?: readonly string[]): Promise<GlossaryChange[]> {
  const [rows, entries, glosses] = await Promise.all([readGlossaryRows(locale), readReviewEntries(locale, "glossary"), loadGlosses()]);
  const base = new Map(rows.map((row) => [row.term, row]));
  const wanted = terms ? new Set(terms) : null;
  const changes: GlossaryChange[] = [];
  for (const entry of entries) {
    if (!entry.draft || (wanted && !wanted.has(entry.sourceId))) continue;
    const row = base.get(entry.sourceId);
    if (!row) continue;
    const details = glossaryDetailsOfSnapshot(entry.draft);
    changes.push({
      term: row.term,
      previous: row.status === "approved" ? glossaryPromptOf(row, glosses) : null,
      next: glossaryPromptOf(
        { term: row.term, target: entry.draft.target, kind: entry.draft.context, variants: details.variants, usage_note: details.usageNote, label_only: details.labelOnly },
        glosses,
      ),
    });
  }
  for (const row of rows) {
    if (row.status !== "draft" || (wanted && !wanted.has(row.term)) || changes.some((change) => change.term === row.term)) continue;
    changes.push({ term: row.term, previous: null, next: glossaryPromptOf(row, glosses) });
  }
  return changes;
}

export function approvedChanges(
  before: readonly TranslationGlossaryRow[],
  after: readonly TranslationGlossaryRow[],
  terms: readonly string[],
  glosses: Readonly<Record<string, string>>,
): GlossaryChange[] {
  const previous = new Map(before.filter((row) => row.status === "approved").map((row) => [row.term, row]));
  const next = new Map(after.filter((row) => row.status === "approved").map((row) => [row.term, row]));
  return [...new Set(terms)].map((term) => {
    const was = previous.get(term);
    const now = next.get(term);
    return { term, previous: was ? glossaryPromptOf(was, glosses) : null, next: now ? glossaryPromptOf(now, glosses) : null };
  });
}

export async function queueGlossaryChanges(locale: string, changes: readonly GlossaryChange[]): Promise<GlossaryQueueOutcome> {
  const impact = await glossaryChangeImpact(locale, changes);
  if (!impact.linked) {
    return { status: "pending", reason: "Stored translations are not yet linked to their pages; use Retranslate in Runs." };
  }
  let runId: string | null = null;
  let queued = { queued: 0, skippedLocked: 0 };
  if (impact.records.length > 0) {
    runId = randomUUID();
    queued = await enqueueTranslationJobs([locale], impact.records, { run: { id: runId, mode: "bulk" } });
  }
  const approved = changes.filter((change) => change.next).map((change) => change.term);
  if (approved.length > 0) await markRetranslationRequested(locale, approved, Date.now() + 1);
  return { status: "queued", runId, pages: queued.queued, segments: impact.total.segments, lockedPages: queued.skippedLocked };
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function queueApprovedTerms(locale: string, before: readonly TranslationGlossaryRow[], terms: readonly string[]): Promise<GlossaryQueueOutcome> {
  try {
    const [after, glosses] = await Promise.all([readGlossaryRows(locale), loadGlosses()]);
    return await queueGlossaryChanges(locale, approvedChanges(before, after, terms, glosses));
  } catch (error) {
    console.error("[glossary] retranslation:not-queued", { locale, terms: terms.length, message: errorText(error) });
    return { status: "pending", reason: "The approval was saved, but its retranslation was not queued; use Retranslate in Runs." };
  }
}

export async function queueGlossChange(term: string, previousGloss: string, nextGloss: string): Promise<GlossaryQueueOutcome[]> {
  if (previousGloss === nextGloss) return [];
  try {
    const outcomes: GlossaryQueueOutcome[] = [];
    for (const row of await readApprovedRowsOfTerm(term)) {
      const prompt = glossaryPromptOf(row, {});
      outcomes.push(await queueGlossaryChanges(row.locale, [{ term: row.term, previous: { ...prompt, gloss: previousGloss }, next: { ...prompt, gloss: nextGloss } }]));
    }
    return outcomes;
  } catch (error) {
    console.error("[glossary] retranslation:not-queued", { term, message: errorText(error) });
    return [{ status: "pending", reason: "The definition was saved, but its retranslation was not queued; use Retranslate in Runs." }];
  }
}

export type StaleMentions = { segments: number; records: string[]; rescanned: boolean };

export async function staleRecordsMentioning(
  context: TranslationContext,
  terms: readonly string[],
  rescan: () => Promise<string[]>,
): Promise<StaleMentions> {
  const locale = context.locale.code;
  const [listed, scanned] = await Promise.all([readSegmentsListingTerms(locale, terms), scanSegmentsMentioning(locale, terms)]);
  const candidates = new Map<string, SegmentScanRow>();
  for (const row of listed) candidates.set(row.hash, row);
  for (const row of scanned) {
    if (terms.some((term) => termApplies(row.source, term, context.uses[term]))) candidates.set(row.hash, row);
  }
  const stale = [...candidates.values()]
    .filter((row) => !isSegmentCurrent(row, context.stamper.stamp(row.source).version, context.promptVersion))
    .map((row) => row.hash);
  if (!(await recordSegmentsPopulated())) return { segments: stale.length, records: await rescan(), rescanned: true };
  const records = new Set((await readRecordsOfSegments(stale)).map((row) => row.slug));
  return { segments: stale.length, records: [...records].sort(), rescanned: false };
}
