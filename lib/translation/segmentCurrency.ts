import "server-only";

import { createHash } from "node:crypto";

import { termApplies } from "../../scripts/translation/glossary-use.mjs";
import type { TranslationContext } from "./liveTranslation";
import { readLocaleSegmentRows } from "./localeSegmentRows";
import { isSegmentCurrent } from "./segmentStamp";
import { scanSegmentsMentioning } from "./segmentStore";

export type SegmentCurrency = {
  total: number;
  current: number;
  stale: number;
  stamped: number;
  legacyCurrent: number;
};

export type SegmentCurrencyReport = SegmentCurrency & { staleHashes: string[] };

type Definitions = Map<string, boolean>;
type LocaleIndex = { definitions: Definitions; matched: Map<string, readonly string[]> };

type CachedReport = { key: string; at: number; report: SegmentCurrencyReport };

const DELTA_LIMIT = 40;
const REPORT_TTL_MS = 5000;

const indexes = new Map<string, LocaleIndex>();
const reports = new Map<string, CachedReport>();
const queues = new Map<string, Promise<unknown>>();

function contextKey(context: TranslationContext): string {
  const digests = Object.entries(context.stamper.digests).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return createHash("sha256").update(JSON.stringify([context.promptVersion, context.stamper.base, digests])).digest("hex");
}

function definitionsOf(context: TranslationContext): Definitions {
  return new Map(Object.keys(context.glossary).map((term) => [term, context.uses[term]?.labelOnly === true]));
}

function changedTerms(before: Definitions, after: Definitions): { dropped: Set<string>; added: string[] } {
  const dropped = new Set<string>();
  const added: string[] = [];
  for (const [term, labelOnly] of before) if (after.get(term) !== labelOnly) dropped.add(term);
  for (const [term, labelOnly] of after) if (before.get(term) !== labelOnly) added.push(term);
  return { dropped, added };
}

async function refreshIndex(context: TranslationContext, index: LocaleIndex | undefined): Promise<LocaleIndex> {
  const definitions = definitionsOf(context);
  if (!index) return { definitions, matched: new Map() };
  const { dropped, added } = changedTerms(index.definitions, definitions);
  if (dropped.size === 0 && added.length === 0) return index;
  if (dropped.size + added.length > DELTA_LIMIT) return { definitions, matched: new Map() };
  const matched = new Map<string, readonly string[]>();
  for (const [hash, terms] of index.matched) matched.set(hash, dropped.size ? terms.filter((term) => !dropped.has(term)) : terms);
  if (added.length > 0) {
    for (const row of await scanSegmentsMentioning(context.locale.code, added)) {
      const known = matched.get(row.hash);
      if (!known) continue;
      const gained = added.filter((term) => termApplies(row.source, term, context.uses[term]));
      if (gained.length) matched.set(row.hash, [...known, ...gained]);
    }
  }
  return { definitions, matched };
}

async function computeCurrency(context: TranslationContext, maxAgeMs: number): Promise<{ report: SegmentCurrencyReport; matched: ReadonlyMap<string, readonly string[]> }> {
  const locale = context.locale.code;
  const key = contextKey(context);
  const cached = reports.get(locale);
  const known = indexes.get(locale);
  if (cached && known && cached.key === key && Date.now() - cached.at < maxAgeMs) return { report: cached.report, matched: known.matched };
  const index = await refreshIndex(context, known);
  const stored = await readLocaleSegmentRows(locale);
  for (const row of stored.rows.values()) {
    if (!index.matched.has(row.hash)) index.matched.set(row.hash, context.stamper.matchedTerms(row.source));
  }
  const report: SegmentCurrencyReport = { total: stored.rows.size, current: 0, stale: 0, stamped: 0, legacyCurrent: 0, staleHashes: [] };
  for (const row of stored.rows.values()) {
    const expected = context.stamper.stampOfTerms(index.matched.get(row.hash) ?? []).version;
    if (row.segment_version) report.stamped += 1;
    if (isSegmentCurrent(row, expected, context.promptVersion)) {
      report.current += 1;
      if (!row.segment_version) report.legacyCurrent += 1;
    } else {
      report.stale += 1;
      report.staleHashes.push(row.hash);
    }
  }
  if (index.matched.size > stored.rows.size * 1.2) {
    for (const hash of [...index.matched.keys()]) if (!stored.rows.has(hash)) index.matched.delete(hash);
  }
  indexes.set(locale, index);
  reports.set(locale, { key, at: Date.now(), report });
  return { report, matched: index.matched };
}

function queued<T>(locale: string, run: () => Promise<T>): Promise<T> {
  const previous = queues.get(locale) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(run);
  queues.set(locale, next);
  next.catch(() => undefined).finally(() => {
    if (queues.get(locale) === next) queues.delete(locale);
  });
  return next;
}

export type SegmentTermIndex = { report: SegmentCurrencyReport; matched: ReadonlyMap<string, readonly string[]> };

export function readSegmentTermIndex(context: TranslationContext, options: { maxAgeMs?: number } = {}): Promise<SegmentTermIndex> {
  return queued(context.locale.code, () => computeCurrency(context, options.maxAgeMs ?? 0));
}

export async function readSegmentCurrency(context: TranslationContext, options: { maxAgeMs?: number } = {}): Promise<SegmentCurrencyReport> {
  return (await readSegmentTermIndex(context, options)).report;
}

const summaryOf = ({ staleHashes: _staleHashes, ...summary }: SegmentCurrencyReport): SegmentCurrency => summary;

export async function readSegmentCurrencyWithin(context: TranslationContext, budgetMs: number): Promise<SegmentCurrency | null> {
  const pending = readSegmentCurrency(context, { maxAgeMs: REPORT_TTL_MS });
  pending.catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), budgetMs);
  });
  try {
    const report = await Promise.race([pending, late]);
    if (report) return summaryOf(report);
    const cached = reports.get(context.locale.code);
    return cached && cached.key === contextKey(context) ? summaryOf(cached.report) : null;
  } finally {
    clearTimeout(timer);
  }
}
