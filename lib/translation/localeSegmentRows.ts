import "server-only";

import { createHash } from "node:crypto";

import { getPostgresClient } from "@server/postgres/runtime/backend";
import type { SegmentGlossaryTerms } from "./segmentStamp";

export type LocaleSegmentRow = {
  hash: string;
  source: string;
  target: string;
  segment_version: string | null;
  prompt_version: string;
  glossary_terms: SegmentGlossaryTerms | null;
  created_at: number;
};

export type LocaleSegmentRows = {
  readonly rows: ReadonlyMap<string, LocaleSegmentRow>;
  readonly revision: number;
  readonly changed: readonly string[] | null;
};

type Store = {
  rows: Map<string, LocaleSegmentRow>;
  promptCounts: Map<string, number>;
  prompts: string;
  unstamped: number;
  historyId: bigint;
  fullSyncedAt: number;
  revision: number;
};

type LocaleSegmentState = { prompts: string; unstamped: number; historyId: bigint };

// Keep well above reviewInboxFindings' 60-minute FINDINGS_SAFETY_MS so hourly rescans stay on the cheap state check.
const FULL_SYNC_SAFETY_MS = 12 * 60 * 60_000;
const PROMPT_DELTA_ROW_LIMIT = 2000;

const stores = new Map<string, Store>();
const pending = new Map<string, Promise<LocaleSegmentRows>>();

export function segmentRowFingerprint(row: Pick<LocaleSegmentRow, "hash" | "segment_version" | "prompt_version" | "target">): number {
  return Number.parseInt(createHash("md5").update(`${row.hash}\u001f${row.segment_version ?? ""}\u001f${row.prompt_version}\u001f${row.target}`).digest("hex").slice(0, 8), 16);
}

type RawRow = Omit<LocaleSegmentRow, "created_at"> & { created_at: string | number };

const COLUMNS = '"hash", "source", "target", "segment_version", "prompt_version", "glossary_terms", "created_at"';
const PREFIXED_COLUMNS = 's."hash", s."source", s."target", s."segment_version", s."prompt_version", s."glossary_terms", s."created_at"';

function decode(row: RawRow): LocaleSegmentRow {
  return { ...row, created_at: Number(row.created_at) };
}

function formatPromptCounts(counts: ReadonlyMap<string, number>): string {
  return [...counts.entries()]
    .filter(([, count]) => count > 0)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([version, count]) => `${version}=${count}`)
    .join(",");
}

function parsePromptCounts(serialized: string): Map<string, number> {
  const counts = new Map<string, number>();
  if (!serialized) return counts;
  for (const entry of serialized.split(",")) {
    const separator = entry.lastIndexOf("=");
    if (separator <= 0) continue;
    counts.set(entry.slice(0, separator), Number(entry.slice(separator + 1)));
  }
  return counts;
}

function sameGlossaryTerms(a: SegmentGlossaryTerms | null, b: SegmentGlossaryTerms | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((key) => a[key] === b[key]);
}

function rowChanged(previous: LocaleSegmentRow | undefined, next: LocaleSegmentRow): boolean {
  if (!previous) return true;
  return previous.created_at !== next.created_at
    || previous.target !== next.target
    || previous.source !== next.source
    || previous.segment_version !== next.segment_version
    || previous.prompt_version !== next.prompt_version
    || !sameGlossaryTerms(previous.glossary_terms, next.glossary_terms);
}

function applyRow(
  rows: Map<string, LocaleSegmentRow>,
  promptCounts: Map<string, number>,
  unstamped: number,
  row: LocaleSegmentRow,
): number {
  const previous = rows.get(row.hash);
  if (previous) {
    const prevCount = (promptCounts.get(previous.prompt_version) ?? 0) - 1;
    if (prevCount <= 0) promptCounts.delete(previous.prompt_version);
    else promptCounts.set(previous.prompt_version, prevCount);
    if (previous.segment_version === null) unstamped -= 1;
  }
  promptCounts.set(row.prompt_version, (promptCounts.get(row.prompt_version) ?? 0) + 1);
  if (row.segment_version === null) unstamped += 1;
  rows.set(row.hash, row);
  return unstamped;
}

function simulateCounts(
  known: Store,
  updates: ReadonlyMap<string, LocaleSegmentRow>,
): { promptCounts: Map<string, number>; prompts: string; unstamped: number } {
  const promptCounts = new Map(known.promptCounts);
  let unstamped = known.unstamped;
  for (const row of updates.values()) {
    const previous = known.rows.get(row.hash);
    if (previous) {
      const prevCount = (promptCounts.get(previous.prompt_version) ?? 0) - 1;
      if (prevCount <= 0) promptCounts.delete(previous.prompt_version);
      else promptCounts.set(previous.prompt_version, prevCount);
      if (previous.segment_version === null) unstamped -= 1;
    }
    promptCounts.set(row.prompt_version, (promptCounts.get(row.prompt_version) ?? 0) + 1);
    if (row.segment_version === null) unstamped += 1;
  }
  return { promptCounts, prompts: formatPromptCounts(promptCounts), unstamped };
}

async function readState(locale: string): Promise<LocaleSegmentState> {
  const [row] = await getPostgresClient().sql<{ prompts: string; unstamped: string; history_id: string }>(
    `SELECT
       COALESCE((SELECT string_agg("prompt_version" || '=' || "c"::text, ',' ORDER BY "prompt_version" COLLATE "C")
         FROM (SELECT "prompt_version", COUNT(*) AS "c" FROM "translationSegments" WHERE "locale" = $1 GROUP BY "prompt_version") p), '') AS "prompts",
       (SELECT COUNT(*) FROM "translationSegments" WHERE "locale" = $1 AND "segment_version" IS NULL)::text AS "unstamped",
       COALESCE((SELECT MAX("id") FROM "translationSegmentHistory" WHERE "locale" = $1), 0)::text AS "history_id"`,
    [locale],
  );
  return {
    prompts: row?.prompts ?? "",
    unstamped: Number(row?.unstamped ?? 0),
    historyId: BigInt(row?.history_id ?? "0"),
  };
}

async function readAll(locale: string, revision: number): Promise<Store> {
  const [historyRow] = await getPostgresClient().sql<{ history_id: string }>(
    'SELECT COALESCE(MAX("id"), 0)::text AS "history_id" FROM "translationSegmentHistory" WHERE "locale" = $1',
    [locale],
  );
  const rows = await getPostgresClient().sql<RawRow>(`SELECT ${COLUMNS} FROM "translationSegments" WHERE "locale" = $1`, [locale]);
  const rowMap = new Map<string, LocaleSegmentRow>();
  const promptCounts = new Map<string, number>();
  let unstamped = 0;
  for (const raw of rows) unstamped = applyRow(rowMap, promptCounts, unstamped, decode(raw));
  return {
    rows: rowMap,
    promptCounts,
    prompts: formatPromptCounts(promptCounts),
    unstamped,
    historyId: BigInt(historyRow?.history_id ?? "0"),
    fullSyncedAt: Date.now(),
    revision,
  };
}

async function sync(locale: string): Promise<LocaleSegmentRows> {
  const known = stores.get(locale);
  if (known && Date.now() - known.fullSyncedAt < FULL_SYNC_SAFETY_MS) {
    const state = await readState(locale);
    if (state.prompts === known.prompts && state.unstamped === known.unstamped && state.historyId === known.historyId) {
      return { rows: known.rows, revision: known.revision, changed: [] };
    }
    if (state.historyId >= known.historyId) {
      const updates = new Map<string, LocaleSegmentRow>();
      if (state.historyId > known.historyId) {
        const deltaRows = await getPostgresClient().sql<RawRow>(
          `SELECT DISTINCT ${PREFIXED_COLUMNS}
           FROM "translationSegmentHistory" h
           JOIN "translationSegments" s ON s."locale" = h."locale" AND s."hash" = h."hash"
           WHERE h."locale" = $1 AND h."id" > $2::bigint AND h."id" <= $3::bigint`,
          [locale, known.historyId.toString(), state.historyId.toString()],
        );
        for (const raw of deltaRows) {
          const row = decode(raw);
          updates.set(row.hash, row);
        }
      }
      let simulated = simulateCounts(known, updates);
      if (simulated.prompts !== state.prompts || simulated.unstamped !== state.unstamped) {
        const targetCounts = parsePromptCounts(state.prompts);
        const increased: Array<[string, number]> = [];
        for (const [version, count] of targetCounts) {
          if (count > (simulated.promptCounts.get(version) ?? 0)) increased.push([version, count]);
        }
        const fetchTotal = increased.reduce((sum, [, count]) => sum + count, 0);
        if (increased.length > 0 && fetchTotal <= PROMPT_DELTA_ROW_LIMIT) {
          const promptRows = await getPostgresClient().sql<RawRow>(
            `SELECT ${COLUMNS} FROM "translationSegments" WHERE "locale" = $1 AND "prompt_version" = ANY($2::text[])`,
            [locale, increased.map(([version]) => version)],
          );
          for (const raw of promptRows) {
            const row = decode(raw);
            updates.set(row.hash, row);
          }
          simulated = simulateCounts(known, updates);
        }
      }
      if (simulated.prompts === state.prompts && simulated.unstamped === state.unstamped) {
        const changed: string[] = [];
        for (const row of updates.values()) {
          if (rowChanged(known.rows.get(row.hash), row)) changed.push(row.hash);
          known.unstamped = applyRow(known.rows, known.promptCounts, known.unstamped, row);
        }
        known.prompts = state.prompts;
        known.historyId = state.historyId;
        if (changed.length > 0) known.revision += 1;
        return { rows: known.rows, revision: known.revision, changed };
      }
    }
  }
  const fresh = await readAll(locale, (known?.revision ?? 0) + 1);
  stores.set(locale, fresh);
  return { rows: fresh.rows, revision: fresh.revision, changed: null };
}

export function resetLocaleSegmentRowsCacheForTest(locale?: string): void {
  if (locale === undefined) {
    stores.clear();
    pending.clear();
  } else {
    stores.delete(locale);
    pending.delete(locale);
  }
}

export function readLocaleSegmentRows(locale: string): Promise<LocaleSegmentRows> {
  const running = pending.get(locale);
  if (running) return running;
  const next = sync(locale).finally(() => {
    if (pending.get(locale) === next) pending.delete(locale);
  });
  pending.set(locale, next);
  return next;
}
