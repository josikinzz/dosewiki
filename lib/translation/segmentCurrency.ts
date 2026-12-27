import "server-only";

import { createHash } from "node:crypto";

import { kindScope } from "../../scripts/translation/term-match.mjs";
import type { TranslationContext } from "./liveTranslation";
import { readLocaleSegmentRows, type LocaleSegmentRow } from "./localeSegmentRows";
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

type Definitions = Map<string, string>;
type LocaleIndex = { definitions: Definitions; matched: Map<string, readonly string[]> };

type CachedReport = { key: string; revision: number; at: number; report: SegmentCurrencyReport; rows: ReadonlyMap<string, LocaleSegmentRow> };

const DELTA_LIMIT = 40;
const REPORT_TTL_MS = 5000;

const indexes = new Map<string, LocaleIndex>();
const reports = new Map<string, CachedReport>();
const queues = new Map<string, Promise<unknown>>();

function contextKey(context: TranslationContext): string {
  const digests = Object.entries(context.stamper.digests).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const cases = Object.entries(context.uses).filter(([, use]) => use?.matchCase).map(([term, use]) => [term, use.matchCase]).sort(([a], [b]) => (String(a) < String(b) ? -1 : 1));
  return createHash("sha256").update(JSON.stringify([context.promptVersion, context.stamper.base, digests, cases])).digest("hex");
}

function definitionsOf(context: TranslationContext): Definitions {
  return new Map(Object.keys(context.glossary).map((term) => [term, `${context.uses[term]?.labelOnly === true}\u0000${context.uses[term]?.matchCase ?? "auto"}\u0000${kindScope(context.kinds[term])}`]));
}

function changedTerms(before: Definitions, after: Definitions): { dropped: Set<string>; added: string[] } {
  const dropped = new Set<string>();
  const added: string[] = [];
  for (const [term, matching] of before) if (after.get(term) !== matching) dropped.add(term);
  for (const [term, matching] of after) if (before.get(term) !== matching) added.push(term);
  return { dropped, added };
}

async function refreshIndex(context: TranslationContext, index: LocaleIndex | undefined, rows: ReadonlyMap<string, LocaleSegmentRow>): Promise<LocaleIndex> {
  const definitions = definitionsOf(context);
  if (!index) return { definitions, matched: new Map() };
  const { dropped, added } = changedTerms(index.definitions, definitions);
  if (dropped.size === 0 && added.length === 0) return index;
  if (dropped.size + added.length > DELTA_LIMIT) return { definitions, matched: new Map() };
  const matched = new Map(index.matched);
  const recheck = new Set<string>();
  if (dropped.size > 0) for (const [hash, terms] of index.matched) if (terms.some((term) => dropped.has(term))) recheck.add(hash);
  if (added.length > 0) {
    for (const row of await scanSegmentsMentioning(context.locale.code, added)) if (matched.has(row.hash)) recheck.add(row.hash);
  }
  for (const hash of recheck) {
    const source = rows.get(hash)?.source;
    if (source === undefined) matched.delete(hash);
    else matched.set(hash, context.stamper.matchedTerms(source));
  }
  return { definitions, matched };
}

async function computeCurrency(context: TranslationContext, maxAgeMs: number): Promise<SegmentTermIndex> {
  const locale = context.locale.code;
  const key = contextKey(context);
  const cached = reports.get(locale);
  const known = indexes.get(locale);
  if (maxAgeMs > 0 && cached && known && cached.key === key && Date.now() - cached.at < maxAgeMs) {
    return { report: cached.report, matched: known.matched, rows: cached.rows };
  }
  const stored = await readLocaleSegmentRows(locale);
  if (cached && known && cached.key === key && cached.revision === stored.revision) {
    cached.at = Date.now();
    cached.rows = stored.rows;
    return { report: cached.report, matched: known.matched, rows: stored.rows };
  }
  const index = await refreshIndex(context, known, stored.rows);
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
  reports.set(locale, { key, revision: stored.revision, at: Date.now(), report, rows: stored.rows });
  return { report, matched: index.matched, rows: stored.rows };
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

export type SegmentTermIndex = { report: SegmentCurrencyReport; matched: ReadonlyMap<string, readonly string[]>; rows: ReadonlyMap<string, LocaleSegmentRow> };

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
