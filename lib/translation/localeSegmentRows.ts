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

type Store = { rows: Map<string, LocaleSegmentRow>; fingerprints: Map<string, number>; fingerprint: number; watermark: number; revision: number };

const FRESH_MARGIN_MS = 120_000;

const stores = new Map<string, Store>();
const pending = new Map<string, Promise<LocaleSegmentRows>>();

const ROW_FINGERPRINT_SQL = `('x' || left(md5("hash" || chr(31) || COALESCE("segment_version", '') || chr(31) || "prompt_version" || chr(31) || "target"), 8))::bit(32)::bigint`;

export function segmentRowFingerprint(row: Pick<LocaleSegmentRow, "hash" | "segment_version" | "prompt_version" | "target">): number {
  return Number.parseInt(createHash("md5").update(`${row.hash}\u001f${row.segment_version ?? ""}\u001f${row.prompt_version}\u001f${row.target}`).digest("hex").slice(0, 8), 16);
}

type RawRow = Omit<LocaleSegmentRow, "created_at"> & { created_at: string | number };

const COLUMNS = '"hash", "source", "target", "segment_version", "prompt_version", "glossary_terms", "created_at"';

function decode(row: RawRow): LocaleSegmentRow {
  return { ...row, created_at: Number(row.created_at) };
}

function put(store: Store, row: LocaleSegmentRow): void {
  const fingerprint = segmentRowFingerprint(row);
  const previous = store.fingerprints.get(row.hash);
  if (previous !== undefined) store.fingerprint -= previous;
  store.fingerprints.set(row.hash, fingerprint);
  store.fingerprint += fingerprint;
  store.rows.set(row.hash, row);
  if (row.created_at > store.watermark) store.watermark = row.created_at;
}

async function readAll(locale: string, revision: number): Promise<Store> {
  const store: Store = { rows: new Map(), fingerprints: new Map(), fingerprint: 0, watermark: 0, revision };
  const rows = await getPostgresClient().sql<RawRow>(`SELECT ${COLUMNS} FROM "translationSegments" WHERE "locale" = $1`, [locale]);
  for (const row of rows) put(store, decode(row));
  return store;
}

async function sync(locale: string): Promise<LocaleSegmentRows> {
  const known = stores.get(locale);
  if (known) {
    const since = Math.max(0, known.watermark - FRESH_MARGIN_MS);
    const [summary] = await getPostgresClient().sql<{ total: string; fingerprint: string; fresh: RawRow[] }>(
      `SELECT COUNT(*)::text AS total, COALESCE(SUM(${ROW_FINGERPRINT_SQL}), 0)::text AS fingerprint,
         COALESCE(json_agg(json_build_object('hash', "hash", 'source', "source", 'target', "target", 'segment_version', "segment_version",
           'prompt_version', "prompt_version", 'glossary_terms', "glossary_terms", 'created_at', "created_at")) FILTER (WHERE "created_at" >= $2), '[]'::json) AS fresh
       FROM "translationSegments" WHERE "locale" = $1`,
      [locale, since],
    );
    const changed: string[] = [];
    for (const raw of summary?.fresh ?? []) {
      const row = decode(raw);
      const previous = known.rows.get(row.hash);
      if (previous && previous.created_at === row.created_at && previous.target === row.target && previous.source === row.source
        && previous.segment_version === row.segment_version && previous.prompt_version === row.prompt_version) continue;
      put(known, row);
      changed.push(row.hash);
    }
    if (known.rows.size === Number(summary?.total ?? -1) && known.fingerprint === Number(summary?.fingerprint ?? -1)) {
      if (changed.length) known.revision += 1;
      return { rows: known.rows, revision: known.revision, changed };
    }
  }
  const fresh = await readAll(locale, (known?.revision ?? 0) + 1);
  stores.set(locale, fresh);
  return { rows: fresh.rows, revision: fresh.revision, changed: null };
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
