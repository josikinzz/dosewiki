import "server-only";

import { randomUUID } from "node:crypto";

import { glossaryUseOf, termApplies } from "../../scripts/translation/glossary-use.mjs";
import { kindMatching } from "../../scripts/translation/term-match.mjs";
import { formatUsd } from "../../scripts/translation/model-pricing.mjs";
import { getPublicDataReadAdapter } from "../data/publicData.reads";
import { markRetranslationDeferred, markRetranslationRequested, readApprovedRowsOfTerms, readGlossaryRows, type TranslationGlossaryRow } from "./glossary";
import { glossaryDetailsOfSnapshot } from "./glossaryDetails";
import { loadGlosses } from "./glossaryGloss";
import { readReviewEntries } from "./reviewStore";
import {
  loadTranslationContext,
  publicRecords,
  recordsMentioning,
  segmentsOf,
  translationJobSlug,
  workUnitsOf,
  TRANSLATION_MODEL,
  TRANSLATION_RECORD_KINDS,
  type TranslationContext,
} from "./liveTranslation";
import { glossaryRowDigest, glossaryRowPrompt, isSegmentCurrent, type GlossaryRowPrompt } from "./segmentStamp";
import {
  enqueueTranslationJobs,
  localeSegmentsLinked,
  readRecordsOfSegments,
  readSegmentsListingTerms,
  scanSegmentsMentioning,
  type SegmentScanRow,
} from "./segmentStore";
import { gateAutomaticQueue } from "./translationSpend";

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

type PromptSource = Pick<TranslationGlossaryRow, "term" | "target" | "kind" | "variants" | "usage_note" | "label_only"> & Partial<Pick<TranslationGlossaryRow, "match_case">>;

export function glossaryPromptOf(row: PromptSource, glosses: Readonly<Record<string, string>>): GlossaryRowPrompt {
  return glossaryRowPrompt(row.term, row.target, row.kind, glossaryUseOf(row), glosses[row.term]);
}

const digestOf = (prompt: GlossaryRowPrompt | null) => (prompt ? glossaryRowDigest(prompt) : null);

async function rescanRecordsRendering(hashes: ReadonlySet<string>): Promise<Array<{ slug: string; hash: string }>> {
  const reads = getPublicDataReadAdapter();
  const found: Array<{ slug: string; hash: string }> = [];
  for (const kind of TRANSLATION_RECORD_KINDS) {
    for (const record of await publicRecords(reads, kind)) {
      const slug = translationJobSlug(kind, record.slug);
      for (const hash of new Set(workUnitsOf(segmentsOf(record, kind), kind).map((unit) => unit.hash))) {
        if (hashes.has(hash)) found.push({ slug, hash });
      }
    }
  }
  return found;
}

export type SegmentPages = { linked: boolean; rows: Array<{ slug: string; hash: string }> };

export async function readPagesOfSegments(locale: string, hashes: readonly string[]): Promise<SegmentPages> {
  const linked = await localeSegmentsLinked(locale);
  if (hashes.length === 0) return { linked, rows: [] };
  const rows = await readRecordsOfSegments(hashes);
  if (linked) return { linked, rows };
  const pairs = new Map(rows.map((row) => [`${row.slug}\u0000${row.hash}`, row]));
  for (const row of await rescanRecordsRendering(new Set(hashes))) pairs.set(`${row.slug}\u0000${row.hash}`, row);
  return { linked, rows: [...pairs.values()] };
}

const matchingOf = (prompt: GlossaryRowPrompt | null) => (prompt ? `${prompt.labelOnly}\u0000${prompt.matchCase}\u0000${kindMatching(prompt.kind)}` : null);

const matchingUseOf = (prompt: GlossaryRowPrompt) => ({ labelOnly: prompt.labelOnly, matchCase: prompt.matchCase });

const appliesTo = (source: string, term: string, prompt: GlossaryRowPrompt) => termApplies(source, term, matchingUseOf(prompt), prompt.kind);

export async function glossaryChangeImpact(locale: string, changes: readonly GlossaryChange[]): Promise<GlossaryImpact> {
  const effective = changes.filter((change) => digestOf(change.previous) !== digestOf(change.next) || matchingOf(change.previous) !== matchingOf(change.next));
  const affected = new Map<string, Set<string>>(changes.map((change) => [change.term, new Set<string>()]));
  if (effective.length > 0) {
    const nextDigest = new Map(effective.map((change) => [change.term, digestOf(change.next)]));
    const gaining = effective.filter((change) => change.next && matchingOf(change.previous) !== matchingOf(change.next));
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
        if (stored === undefined) continue;
        if (stored !== nextDigest.get(change.term) || (change.next && !appliesTo(row.source, change.term, change.next))) affected.get(change.term)!.add(row.hash);
      }
    }
    for (const row of rematched) {
      for (const change of gaining) {
        if (!appliesTo(row.source, change.term, change.next!)) continue;
        if (!row.segment_version || row.glossary_terms?.[change.term] !== nextDigest.get(change.term)) affected.get(change.term)!.add(row.hash);
      }
    }
    for (const row of unstamped) {
      for (const change of settled) {
        const definition = change.next ?? change.previous!;
        if (appliesTo(row.source, change.term, definition)) affected.get(change.term)!.add(row.hash);
      }
    }
  }
  const hashes = [...new Set([...affected.values()].flatMap((set) => [...set]))];
  const { linked, rows } = await readPagesOfSegments(locale, hashes);
  const recordsByHash = new Map<string, Set<string>>();
  for (const { slug, hash } of rows) {
    const slugs = recordsByHash.get(hash) ?? new Set<string>();
    slugs.add(slug);
    recordsByHash.set(hash, slugs);
  }
  const impactOf = (set: Iterable<string>): TermImpact => {
    let segments = 0;
    const pages = new Set<string>();
    for (const hash of set) {
      const slugs = recordsByHash.get(hash);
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
    unlinked: hashes.filter((hash) => !recordsByHash.has(hash)).length,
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
        { term: row.term, target: entry.draft.target, kind: entry.draft.context, variants: details.variants, usage_note: details.usageNote, label_only: details.labelOnly, match_case: details.matchCase },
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

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

async function deferUnaffordable(locale: string, terms: readonly string[], impact: TermImpact): Promise<GlossaryQueueOutcome | null> {
  const gate = await gateAutomaticQueue({ model: TRANSLATION_MODEL, segments: impact.segments, apiKey: process.env.OPENROUTER_API_KEY });
  if (gate.allowed) return null;
  await markRetranslationDeferred(locale, terms);
  console.warn("[glossary] retranslation:deferred", { locale, terms: terms.length, segments: impact.segments, estimateUsd: gate.estimateUsd, reason: gate.reason });
  return {
    status: "pending",
    reason: `The change is saved, but retranslating ${plural(impact.segments, "paragraph")} on ${plural(impact.pages, "page")} (about ${formatUsd(gate.estimateUsd)}) was not queued because ${gate.reason}. An admin can queue it with Retranslate in Runs.`,
  };
}

export async function queueGlossaryChanges(locale: string, changes: readonly GlossaryChange[]): Promise<GlossaryQueueOutcome> {
  const impact = await glossaryChangeImpact(locale, changes);
  const approved = changes.filter((change) => change.next).map((change) => change.term);
  let runId: string | null = null;
  let queued = { queued: 0, skippedLocked: 0 };
  if (impact.records.length > 0) {
    const deferred = await deferUnaffordable(locale, approved, impact.total);
    if (deferred) return deferred;
    runId = randomUUID();
    queued = await enqueueTranslationJobs([locale], impact.records, { run: { id: runId, mode: "bulk" } });
  }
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

export type GlossEdit = { term: string; previousGloss: string; nextGloss: string };

export async function glossChangesByLocale(edits: readonly GlossEdit[]): Promise<Map<string, GlossaryChange[]>> {
  const byTerm = new Map(edits.filter((edit) => edit.previousGloss !== edit.nextGloss).map((edit) => [edit.term, edit]));
  const byLocale = new Map<string, GlossaryChange[]>();
  if (byTerm.size === 0) return byLocale;
  for (const row of await readApprovedRowsOfTerms([...byTerm.keys()])) {
    const edit = byTerm.get(row.term);
    if (!edit) continue;
    const prompt = glossaryPromptOf(row, {});
    const changes = byLocale.get(row.locale) ?? [];
    changes.push({ term: row.term, previous: { ...prompt, gloss: edit.previousGloss }, next: { ...prompt, gloss: edit.nextGloss } });
    byLocale.set(row.locale, changes);
  }
  return byLocale;
}

export type LocaleQueueOutcome = GlossaryQueueOutcome & { locale: string };

export async function queueGlossChanges(edits: readonly GlossEdit[]): Promise<LocaleQueueOutcome[]> {
  try {
    const outcomes: LocaleQueueOutcome[] = [];
    for (const [locale, changes] of await glossChangesByLocale(edits)) outcomes.push({ locale, ...await queueGlossaryChanges(locale, changes) });
    return outcomes;
  } catch (error) {
    console.error("[glossary] retranslation:not-queued", { terms: edits.length, message: errorText(error) });
    return [{ locale: "", status: "pending", reason: "The definition was saved, but its retranslation was not queued; use Retranslate in Runs." }];
  }
}

async function requeueStaleMentions(term: string): Promise<GlossaryQueueOutcome[]> {
  try {
    const outcomes: GlossaryQueueOutcome[] = [];
    for (const row of await readApprovedRowsOfTerms([term])) {
      const context = await loadTranslationContext(row.locale);
      const stale = await staleRecordsMentioning(context, [row.term], async () =>
        (await recordsMentioning(getPublicDataReadAdapter(), [row.term], context.uses, context.kinds)).map((record) => translationJobSlug(record.kind, record.slug)));
      if (stale.records.length === 0) {
        outcomes.push({ status: "queued", runId: null, pages: 0, segments: 0 });
        continue;
      }
      const deferred = await deferUnaffordable(row.locale, [row.term], { segments: stale.segments, pages: stale.records.length });
      if (deferred) {
        outcomes.push(deferred);
        continue;
      }
      const runId = randomUUID();
      await enqueueTranslationJobs([row.locale], stale.records, { run: { id: runId, mode: "bulk" } });
      outcomes.push({ status: "queued", runId, pages: stale.records.length, segments: stale.segments });
    }
    return outcomes;
  } catch (error) {
    console.error("[glossary] retranslation:not-queued", { term, message: errorText(error) });
    return [{ status: "pending", reason: "The definition is unchanged, and retrying its retranslation failed; use Retranslate in Runs." }];
  }
}

export async function queueGlossChange(term: string, previousGloss: string, nextGloss: string): Promise<GlossaryQueueOutcome[]> {
  if (previousGloss === nextGloss) return requeueStaleMentions(term);
  return (await queueGlossChanges([{ term, previousGloss, nextGloss }])).map(({ locale: _locale, ...outcome }) => outcome);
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
    if (terms.some((term) => termApplies(row.source, term, context.uses[term], context.kinds[term]))) candidates.set(row.hash, row);
  }
  const stale = [...candidates.values()]
    .filter((row) => !isSegmentCurrent(row, context.stamper.stamp(row.source).version, context.promptVersion))
    .map((row) => row.hash);
  if (!(await localeSegmentsLinked(locale))) return { segments: stale.length, records: await rescan(), rescanned: true };
  const records = new Set((await readRecordsOfSegments(stale)).map((row) => row.slug));
  return { segments: stale.length, records: [...records].sort(), rescanned: false };
}
