import "server-only";

import { termApplies } from "../../scripts/translation/glossary-use.mjs";
import type { TranslationContext } from "./liveTranslation";
import { isSegmentCurrent } from "./segmentStamp";
import { readLocaleSegmentStamps, readSegmentSources, scanSegmentsMentioning } from "./segmentStore";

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

const DELTA_LIMIT = 40;
const FULL_SOURCE_READ = 5000;
const SOURCE_CHUNK = 2000;

const indexes = new Map<string, LocaleIndex>();
const queues = new Map<string, Promise<unknown>>();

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

async function computeCurrency(context: TranslationContext): Promise<SegmentCurrencyReport> {
  const locale = context.locale.code;
  const index = await refreshIndex(context, indexes.get(locale));
  const rows = await readLocaleSegmentStamps(locale);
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
  return report;
}

export function readSegmentCurrency(context: TranslationContext): Promise<SegmentCurrencyReport> {
  const locale = context.locale.code;
  const previous = queues.get(locale) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(() => computeCurrency(context));
  queues.set(locale, next);
  next.catch(() => undefined).finally(() => {
    if (queues.get(locale) === next) queues.delete(locale);
  });
  return next;
}

export async function readSegmentCurrencyWithin(context: TranslationContext, budgetMs: number): Promise<SegmentCurrency | null> {
  const pending = readSegmentCurrency(context);
  pending.catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), budgetMs);
  });
  try {
    const report = await Promise.race([pending, late]);
    if (!report) return null;
    const { staleHashes: _staleHashes, ...summary } = report;
    return summary;
  } finally {
    clearTimeout(timer);
  }
}
