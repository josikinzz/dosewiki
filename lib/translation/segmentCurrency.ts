import "server-only";

import { createHash } from "node:crypto";

import { kindScope } from "../../scripts/translation/term-match.mjs";
import type { TranslationContext } from "./liveTranslation";
import { isSegmentCurrent, type SegmentStampRow } from "./segmentStamp";
import {
  readLocaleSegmentStampEntries,
  readSegmentSources,
  readSegmentStampDelta,
  scanSegmentsMentioning,
  type SegmentStampEntry,
} from "./segmentStore";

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

type StoredStamp = SegmentStampRow & { fingerprint: number };
type LocaleRows = { rows: Map<string, StoredStamp>; fingerprint: number; watermark: number };
type CachedReport = { key: string; at: number; report: SegmentCurrencyReport };

const DELTA_LIMIT = 40;
const FULL_SOURCE_READ = 5000;
const SOURCE_CHUNK = 2000;
const REPORT_TTL_MS = 5000;
const FRESH_MARGIN_MS = 120_000;

const indexes = new Map<string, LocaleIndex>();
const rowSets = new Map<string, LocaleRows>();
const reports = new Map<string, CachedReport>();
const queues = new Map<string, Promise<unknown>>();

export function segmentStampFingerprint(hash: string, segmentVersion: string | null, promptVersion: string): number {
  return Number.parseInt(createHash("md5").update(`${hash}\u001f${segmentVersion ?? ""}\u001f${promptVersion}`).digest("hex").slice(0, 8), 16);
}

function contextKey(context: TranslationContext): string {
  const digests = Object.entries(context.stamper.digests).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const cases = Object.entries(context.uses).filter(([, use]) => use?.matchCase).map(([term, use]) => [term, use.matchCase]).sort(([a], [b]) => (String(a) < String(b) ? -1 : 1));
  return createHash("sha256").update(JSON.stringify([context.promptVersion, context.stamper.base, digests, cases])).digest("hex");
}

function putRow(set: LocaleRows, entry: SegmentStampEntry): void {
  const previous = set.rows.get(entry.hash);
  if (previous) set.fingerprint -= previous.fingerprint;
  const fingerprint = segmentStampFingerprint(entry.hash, entry.segment_version, entry.prompt_version);
  set.rows.set(entry.hash, { segment_version: entry.segment_version, prompt_version: entry.prompt_version, fingerprint });
  set.fingerprint += fingerprint;
  if (entry.created_at > set.watermark) set.watermark = entry.created_at;
}

async function syncRows(locale: string): Promise<LocaleRows> {
  const known = rowSets.get(locale);
  if (known) {
    const delta = await readSegmentStampDelta(locale, Math.max(0, known.watermark - FRESH_MARGIN_MS));
    for (const entry of delta.fresh) putRow(known, entry);
    if (known.rows.size === delta.total && known.fingerprint === delta.fingerprint) return known;
  }
  const fresh: LocaleRows = { rows: new Map(), fingerprint: 0, watermark: 0 };
  for (const entry of await readLocaleSegmentStampEntries(locale)) putRow(fresh, entry);
  rowSets.set(locale, fresh);
  return fresh;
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

async function refreshIndex(context: TranslationContext, index: LocaleIndex | undefined): Promise<LocaleIndex> {
  const definitions = definitionsOf(context);
  if (!index) return { definitions, matched: new Map() };
  const { dropped, added } = changedTerms(index.definitions, definitions);
  if (dropped.size === 0 && added.length === 0) return index;
  if (dropped.size + added.length > DELTA_LIMIT) return { definitions, matched: new Map() };
  const matched = new Map(index.matched);
  const recheck = new Set<string>();
  if (dropped.size > 0) for (const [hash, terms] of index.matched) if (terms.some((term) => dropped.has(term))) recheck.add(hash);
  const sources = new Map<string, string>();
  if (added.length > 0) {
    for (const row of await scanSegmentsMentioning(context.locale.code, added)) {
      if (!matched.has(row.hash)) continue;
      recheck.add(row.hash);
      sources.set(row.hash, row.source);
    }
  }
  const unread = [...recheck].filter((hash) => !sources.has(hash));
  for (let start = 0; start < unread.length; start += SOURCE_CHUNK) {
    for (const row of await readSegmentSources(context.locale.code, unread.slice(start, start + SOURCE_CHUNK))) sources.set(row.hash, row.source);
  }
  for (const hash of recheck) {
    const source = sources.get(hash);
    if (source === undefined) matched.delete(hash);
    else matched.set(hash, context.stamper.matchedTerms(source));
  }
  return { definitions, matched };
}

async function computeCurrency(context: TranslationContext, maxAgeMs: number): Promise<SegmentCurrencyReport> {
  const locale = context.locale.code;
  const key = contextKey(context);
  const cached = reports.get(locale);
  if (cached && cached.key === key && Date.now() - cached.at < maxAgeMs) return cached.report;
  const index = await refreshIndex(context, indexes.get(locale));
  const stored = await syncRows(locale);
  const rows = [...stored.rows].map(([hash, row]) => ({ hash, ...row }));
  const unknown = rows.filter((row) => !index.matched.has(row.hash)).map((row) => row.hash);
  if (unknown.length > FULL_SOURCE_READ) {
    for (const row of await readSegmentSources(locale)) index.matched.set(row.hash, context.stamper.matchedTerms(row.source));
  } else {
    for (let start = 0; start < unknown.length; start += SOURCE_CHUNK) {
      for (const row of await readSegmentSources(locale, unknown.slice(start, start + SOURCE_CHUNK))) {
        index.matched.set(row.hash, context.stamper.matchedTerms(row.source));
      }
    }
  }
  const live = new Set<string>();
  const report: SegmentCurrencyReport = { total: rows.length, current: 0, stale: 0, stamped: 0, legacyCurrent: 0, staleHashes: [] };
  for (const row of rows) {
    live.add(row.hash);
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
  if (index.matched.size > live.size * 1.2) {
    for (const hash of [...index.matched.keys()]) if (!live.has(hash)) index.matched.delete(hash);
  }
  indexes.set(locale, index);
  reports.set(locale, { key, at: Date.now(), report });
  return report;
}

export function readSegmentCurrency(context: TranslationContext, options: { maxAgeMs?: number } = {}): Promise<SegmentCurrencyReport> {
  const locale = context.locale.code;
  const maxAgeMs = options.maxAgeMs ?? 0;
  const previous = queues.get(locale) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(() => computeCurrency(context, maxAgeMs));
  queues.set(locale, next);
  next.catch(() => undefined).finally(() => {
    if (queues.get(locale) === next) queues.delete(locale);
  });
  return next;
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
