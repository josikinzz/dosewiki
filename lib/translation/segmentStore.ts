import "server-only";

import { getPostgresClient } from "@server/postgres/runtime/backend";
import { activeBuildCorpusSnapshot } from "@server/postgres/runtime/buildCorpusSnapshot";
import type { PostgresRuntimeClient } from "@server/postgres/runtime/client";
import { LOCALES } from "../../scripts/translation/locales.mjs";
import { termFragments } from "../../scripts/translation/term-match.mjs";
import { assertDataWritesNotFrozen } from "../runtime/dataWriteFreeze";
import type { TranslationQueueCoverage } from "./translationCoverageTypes";
import { refreshLocalizedPublicationIndexes } from "./publicationIndexStore";
import { patchDocument, selectDocumentById, type SqlClient } from "../postgres/documentStore";
import { enqueuePublications, lockPublications } from "../postgres/publicationOutboxStore";
import { hasTranslationIntent, TRANSLATION_QUEUE_RECEIPT } from "../next/publicationOutbox";
import type { PublicationTarget } from "../next/publicationWire";
import type { SegmentGlossaryTerms, SegmentStampRow } from "./segmentStamp";
import { LOCKED_JOB_FILTER_SQL } from "./pageReviewStore";
import { markInboxStale } from "./inboxStaleness";

export type TranslationSegmentRow = {
  locale: string;
  hash: string;
  source: string;
  target: string;
  model: string;
  prompt_version: string;
  segment_version?: string | null;
  glossary_terms?: SegmentGlossaryTerms | null;
};

export type TranslationJobRow = {
  locale: string;
  slug: string;
  attempts: number;
  requested_at: string;
  claimed_at: string;
  mode: "incremental" | "bulk";
  run_id?: string | null;
};

export type TranslationJobMode = "incremental" | "bulk";
export type TranslationRunMode = TranslationJobMode | "operator";

const JOB_LEASE_MS = 10 * 60 * 1000;
export const MAX_TRANSLATION_JOB_ATTEMPTS = 5;
const JOB_RETRY_BASE_MS = 150_000;
const JOB_RETRY_MAX_MS = 60 * 60 * 1000;
const WORKER_RUN_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;

export async function readTranslations(locale: string, hashes: readonly string[]): Promise<Map<string, string>> {
  if (hashes.length === 0) return new Map();
  const snapshot = activeBuildCorpusSnapshot();
  if (snapshot) return snapshot.lookupTranslations(locale, hashes);
  const translations = new Map<string, string>();
  const batchSize = 4096;
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(4, Math.ceil(hashes.length / batchSize)) }, async () => {
    while (cursor < hashes.length) {
      const start = cursor;
      cursor += batchSize;
      const rows = await getPostgresClient().sql<{ hash: string; target: string }>(
        'SELECT "hash", "target" FROM "translationSegments" WHERE "locale" = $1 AND "hash" = ANY($2::text[])',
        [locale, hashes.slice(start, start + batchSize)],
      );
      for (const row of rows) translations.set(row.hash, row.target);
    }
  }));
  return translations;
}

type SqlReader = Pick<PostgresRuntimeClient, "sql">;

export async function readLocaleTranslationRows(locale: string, client: SqlReader = getPostgresClient()): Promise<Array<[hash: string, target: string]>> {
  const rows = await client.sql<{ hash: string; target: string }>(
    'SELECT "hash", "target" FROM "translationSegments" WHERE "locale" = $1',
    [locale],
  );
  return rows
    .map((row): [string, string] => [row.hash, row.target])
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
}

export async function readRecordSegmentRows(client: SqlReader = getPostgresClient()): Promise<Array<[slug: string, hashes: string[]]>> {
  const rows = await client.sql<{ slug: string; hashes: string[] }>(
    'SELECT "slug", array_agg("hash" ORDER BY "hash") AS "hashes" FROM "translationRecordSegments" GROUP BY "slug" ORDER BY "slug"',
  );
  return rows.map((row) => [row.slug, row.hashes]);
}

export async function missingTranslationHashes(locale: string, hashes: readonly string[]): Promise<string[]> {
  const stored = await readTranslations(locale, hashes);
  return hashes.filter((hash) => !stored.has(hash));
}

export async function readSegmentStamps(locale: string, hashes: readonly string[]): Promise<Map<string, SegmentStampRow>> {
  if (hashes.length === 0) return new Map();
  const rows = await getPostgresClient().sql<SegmentStampRow & { hash: string }>(
    'SELECT "hash", "segment_version", "prompt_version" FROM "translationSegments" WHERE "locale" = $1 AND "hash" = ANY($2::text[])',
    [locale, [...hashes]],
  );
  return new Map(rows.map((row) => [row.hash, { segment_version: row.segment_version, prompt_version: row.prompt_version }]));
}

export async function readLocaleSegmentStamps(locale: string): Promise<Array<SegmentStampRow & { hash: string }>> {
  return getPostgresClient().sql<SegmentStampRow & { hash: string }>(
    'SELECT "hash", "segment_version", "prompt_version" FROM "translationSegments" WHERE "locale" = $1',
    [locale],
  );
}

export type SegmentStampEntry = SegmentStampRow & { hash: string; created_at: number };

export type SegmentStampDelta = { total: number; fingerprint: number; latest: number; fresh: SegmentStampEntry[] };

export const SEGMENT_STAMP_FINGERPRINT_SQL = `('x' || left(md5("hash" || chr(31) || COALESCE("segment_version", '') || chr(31) || "prompt_version"), 8))::bit(32)::bigint`;

export async function readLocaleSegmentStampEntries(locale: string): Promise<SegmentStampEntry[]> {
  const rows = await getPostgresClient().sql<SegmentStampRow & { hash: string; created_at: string }>(
    'SELECT "hash", "segment_version", "prompt_version", "created_at" FROM "translationSegments" WHERE "locale" = $1',
    [locale],
  );
  return rows.map((row) => ({ ...row, created_at: Number(row.created_at) }));
}

export async function readSegmentStampDelta(locale: string, since: number): Promise<SegmentStampDelta> {
  const [row] = await getPostgresClient().sql<{ total: string; fingerprint: string; latest: string; fresh: Array<[string, string | null, string, number | string]> }>(
    `SELECT COUNT(*)::text AS total, COALESCE(SUM(${SEGMENT_STAMP_FINGERPRINT_SQL}), 0)::text AS fingerprint,
       COALESCE(MAX("created_at"), 0)::text AS latest,
       COALESCE(json_agg(json_build_array("hash", "segment_version", "prompt_version", "created_at")) FILTER (WHERE "created_at" >= $2), '[]'::json) AS fresh
     FROM "translationSegments" WHERE "locale" = $1`,
    [locale, since],
  );
  return {
    total: Number(row?.total ?? 0),
    fingerprint: Number(row?.fingerprint ?? 0),
    latest: Number(row?.latest ?? 0),
    fresh: (row?.fresh ?? []).map(([hash, segment_version, prompt_version, created_at]) => ({ hash, segment_version, prompt_version, created_at: Number(created_at) })),
  };
}

export type SegmentQueryable = { query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };

export async function unstampedCurrentSegmentsExist(executor: SegmentQueryable, locale: string, languageVersion: string): Promise<boolean> {
  const result = await executor.query(
    `SELECT EXISTS (SELECT 1 FROM "translationSegments" WHERE "locale" = $1 AND "segment_version" IS NULL AND "prompt_version" = $2)
       AND NOT EXISTS (SELECT 1 FROM "translationSegmentBackfills" WHERE "locale" = $1 AND "language_version" <> $2) AS "present"`,
    [locale, languageVersion],
  );
  return result.rows[0]?.present === true;
}

export async function localesWithUnstampedSegments(executor: SegmentQueryable): Promise<string[]> {
  const result = await executor.query('SELECT DISTINCT "locale" FROM "translationSegments" WHERE "segment_version" IS NULL ORDER BY "locale"');
  return result.rows.map((row) => String(row.locale));
}

export async function localeSegmentsLinked(locale: string): Promise<boolean> {
  const [row] = await getPostgresClient().sql<{ present: boolean }>(
    'SELECT EXISTS (SELECT 1 FROM "translationSegmentBackfills" WHERE "locale" = $1) AS "present"',
    [locale],
  );
  return row?.present === true;
}

export type SegmentBackfillMarker = { locale: string; languageVersion: string; stampBase: string; records: number };

export async function recordSegmentBackfill(marker: SegmentBackfillMarker): Promise<void> {
  assertDataWritesNotFrozen("recordSegmentBackfill");
  await getPostgresClient().sql(
    `INSERT INTO "translationSegmentBackfills" ("locale", "language_version", "stamp_base", "records", "completed_at") VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT ("locale") DO UPDATE SET "language_version" = EXCLUDED."language_version", "stamp_base" = EXCLUDED."stamp_base",
       "records" = EXCLUDED."records", "completed_at" = EXCLUDED."completed_at"`,
    [marker.locale, marker.languageVersion, marker.stampBase, marker.records, Date.now()],
  );
}

export async function readSegmentSources(locale: string, hashes?: readonly string[]): Promise<Array<{ hash: string; source: string }>> {
  if (hashes?.length === 0) return [];
  return getPostgresClient().sql<{ hash: string; source: string }>(
    hashes
      ? 'SELECT "hash", "source" FROM "translationSegments" WHERE "locale" = $1 AND "hash" = ANY($2::text[])'
      : 'SELECT "hash", "source" FROM "translationSegments" WHERE "locale" = $1',
    hashes ? [locale, [...hashes]] : [locale],
  );
}

export async function translationSegmentTotal(locale: string): Promise<number> {
  const [row] = await getPostgresClient().sql<{ n: string }>(
    'SELECT COUNT(*)::text AS n FROM "translationSegments" WHERE "locale" = $1',
    [locale],
  );
  return Number(row?.n ?? 0);
}

export async function writeTranslations(rows: readonly TranslationSegmentRow[]): Promise<void> {
  if (rows.length === 0) return;
  assertDataWritesNotFrozen("writeTranslations");
  const now = Date.now();
  const unique = [...new Map(rows.map((row) => [JSON.stringify([row.locale, row.hash]), row])).values()]
    .sort((a, b) => a.locale.localeCompare(b.locale) || a.hash.localeCompare(b.hash));
  const values = [
    unique.map((r) => r.locale), unique.map((r) => r.hash), unique.map((r) => r.source), unique.map((r) => r.target),
    unique.map((r) => r.model), unique.map((r) => r.prompt_version), unique.map(() => now),
    unique.map((r) => r.segment_version ?? null), unique.map((r) => (r.glossary_terms ? JSON.stringify(r.glossary_terms) : null)),
  ];
  const insert = `INSERT INTO "translationSegments" ("locale", "hash", "source", "target", "model", "prompt_version", "created_at", "segment_version", "glossary_terms")
     SELECT l, h, s, t, m, p, c, v, g::jsonb FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::bigint[], $8::text[], $9::text[]) AS row(l, h, s, t, m, p, c, v, g)`;
  await getPostgresClient().sqlTransaction(async (client) => {
    const inserted = await client.query(`${insert} ON CONFLICT ("locale", "hash") DO NOTHING RETURNING "locale", "hash"`, values);
    const created = new Set(inserted.rows.map((row) => JSON.stringify([row.locale, row.hash])));
    const previous = await client.query(`SELECT s.* FROM "translationSegments" s
      JOIN UNNEST($1::text[], $2::text[]) AS wanted(locale, hash) ON s."locale"=wanted.locale AND s."hash"=wanted.hash
      ORDER BY s."locale", s."hash" FOR UPDATE OF s`, values.slice(0, 2));
    const oldRows = new Map(previous.rows.map((row) => [JSON.stringify([row.locale, row.hash]), row]));
    const snapshot = (row: { source: unknown; target: unknown; model: unknown; prompt_version: unknown }) => ({ source: row.source, target: row.target, model: row.model, promptVersion: row.prompt_version });
    const changes = unique.flatMap((row) => {
      const key = JSON.stringify([row.locale, row.hash]);
      const old = oldRows.get(key);
      if (!created.has(key) && old?.target === row.target && old?.source === row.source) return [];
      return [{ locale: row.locale, hash: row.hash, before: created.has(key) || !old ? null : snapshot(old), after: snapshot(row) }];
    });
    if (changes.length) await client.query(`INSERT INTO "translationSegmentHistory" ("locale","hash","before_state","after_state","created_at")
      SELECT x.locale,x.hash,x.before,x.after,$2 FROM jsonb_to_recordset($1::jsonb) AS x(locale text,hash text,before jsonb,after jsonb)`, [JSON.stringify(changes), now]);
    await client.query(`${insert} ON CONFLICT ("locale", "hash") DO UPDATE SET
      "source"=EXCLUDED."source", "target"=EXCLUDED."target", "model"=EXCLUDED."model",
      "prompt_version"=EXCLUDED."prompt_version", "created_at"=EXCLUDED."created_at",
      "segment_version"=EXCLUDED."segment_version", "glossary_terms"=EXCLUDED."glossary_terms"`, values);
    await refreshLocalizedPublicationIndexes(client, { segments: unique });
  });
  markInboxStale(new Set(unique.map((row) => row.locale)));
}

export type TranslationRejectionRow = {
  locale: string;
  hash: string;
  source: string;
  defects: string[];
  attempts: number;
  last_tried_at: number;
};

export async function writeTranslationRejections(
  rows: readonly Pick<TranslationRejectionRow, "locale" | "hash" | "source" | "defects">[],
): Promise<void> {
  if (rows.length === 0) return;
  assertDataWritesNotFrozen("writeTranslationRejections");
  const now = Date.now();
  await getPostgresClient().sql(
    `INSERT INTO "translationRejections" ("locale", "hash", "source", "defects", "attempts", "last_tried_at")
     SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::int[], $6::bigint[])
     ON CONFLICT ("locale", "hash") DO UPDATE SET
       "defects" = EXCLUDED."defects", "attempts" = "translationRejections"."attempts" + 1, "last_tried_at" = EXCLUDED."last_tried_at"`,
    [
      rows.map((row) => row.locale),
      rows.map((row) => row.hash),
      rows.map((row) => row.source),
      rows.map((row) => row.defects.join(",")),
      rows.map(() => 1),
      rows.map(() => now),
    ],
  );
  markInboxStale(new Set(rows.map((row) => row.locale)));
}

export async function clearTranslationRejections(locale: string, hashes: readonly string[]): Promise<void> {
  if (hashes.length === 0) return;
  assertDataWritesNotFrozen("clearTranslationRejections");
  await getPostgresClient().sql('DELETE FROM "translationRejections" WHERE "locale" = $1 AND "hash" = ANY($2::text[])', [locale, [...hashes]]);
  markInboxStale([locale]);
}

export async function readTranslationRejections(locale: string, hashes?: readonly string[]): Promise<Map<string, TranslationRejectionRow>> {
  if (hashes?.length === 0) return new Map();
  const rows = await getPostgresClient().sql<Omit<TranslationRejectionRow, "defects"> & { defects: string }>(
    hashes
      ? 'SELECT * FROM "translationRejections" WHERE "locale" = $1 AND "hash" = ANY($2::text[])'
      : 'SELECT * FROM "translationRejections" WHERE "locale" = $1',
    hashes ? [locale, [...hashes]] : [locale],
  );
  return new Map(rows.map((row) => [row.hash, { ...row, defects: row.defects.split(",").filter(Boolean) }]));
}


export type TranslationJobCounts = {
  inFlight?: number;
  retrying?: number;
  runId: string | null;
  requestedAt: number | null;
  total: number;
  active: number;
  completed: number;
  completedWithRejections: number;
  exhausted: number;
};

export async function translationJobCounts(locale: string): Promise<TranslationJobCounts> {
  const [row] = await getPostgresClient().sql<{
    run_id: string | null;
    requested_at: string | null;
    total: string;
    active: string;
    completed: string;
    completed_with_rejections: string;
    exhausted: string;
    in_flight: string;
    retrying: string;
  }>(
    `WITH latest AS (
       SELECT "run_id", MAX("requested_at") AS requested_at
         FROM "translationJobs"
        WHERE "locale" = $1 AND "mode" = 'bulk' AND "run_id" IS NOT NULL
        GROUP BY "run_id" ORDER BY MAX("requested_at") DESC LIMIT 1
     )
     SELECT latest.run_id, latest.requested_at::text,
            COUNT(j.*) FILTER (WHERE j."completed_at" IS NULL AND j."claimed_at" > (EXTRACT(EPOCH FROM NOW()) * 1000 - $3))::text AS in_flight,
            COUNT(j.*) FILTER (WHERE j."completed_at" IS NULL AND j."attempts" < $2 AND j."last_error" IS NOT NULL)::text AS retrying,
            COUNT(j.*)::text AS total,
            COUNT(j.*) FILTER (WHERE j."completed_at" IS NULL AND (j."attempts" < $2 OR j."claimed_at" > (EXTRACT(EPOCH FROM NOW()) * 1000 - $3)))::text AS active,
            COUNT(j.*) FILTER (WHERE j."completed_at" IS NOT NULL)::text AS completed,
            COUNT(j.*) FILTER (WHERE j."completed_at" IS NOT NULL AND j."terminal_status" = 'rejected')::text AS completed_with_rejections,
            COUNT(j.*) FILTER (WHERE j."completed_at" IS NULL AND j."attempts" >= $2 AND (j."claimed_at" IS NULL OR j."claimed_at" <= (EXTRACT(EPOCH FROM NOW()) * 1000 - $3)))::text AS exhausted
       FROM latest LEFT JOIN "translationJobs" j
         ON j."locale" = $1 AND j."run_id" = latest.run_id
      GROUP BY latest.run_id, latest.requested_at`,
    [locale, MAX_TRANSLATION_JOB_ATTEMPTS, JOB_LEASE_MS],
  );
  return {
    inFlight: Number(row?.in_flight ?? 0),
    retrying: Number(row?.retrying ?? 0),
    runId: row?.run_id ?? null,
    requestedAt: row?.requested_at === null || row?.requested_at === undefined ? null : Number(row.requested_at),
    total: Number(row?.total ?? 0),
    active: Number(row?.active ?? 0),
    completed: Number(row?.completed ?? 0),
    completedWithRejections: Number(row?.completed_with_rejections ?? 0),
    exhausted: Number(row?.exhausted ?? 0),
  };
}

export type SegmentScanRow = SegmentStampRow & { hash: string; source: string; glossary_terms: SegmentGlossaryTerms | null };

const likePattern = (term: string) => `%${termFragments(term).map((fragment) => fragment.replace(/[\\%_]/g, (char) => `\\${char}`)).join("%")}%`;

export async function scanSegmentsMentioning(
  locale: string,
  terms: readonly string[],
  options: { unstampedOnly?: boolean } = {},
): Promise<SegmentScanRow[]> {
  if (terms.length === 0) return [];
  return getPostgresClient().sql<SegmentScanRow>(
    `SELECT "hash", "source", "segment_version", "prompt_version", "glossary_terms" FROM "translationSegments"
     WHERE "locale" = $1 AND "source" ILIKE ANY($2::text[])${options.unstampedOnly ? ' AND "segment_version" IS NULL' : ""}`,
    [locale, [...new Set(terms.map(likePattern))]],
  );
}

export async function readSegmentsListingTerms(locale: string, terms: readonly string[]): Promise<SegmentScanRow[]> {
  if (terms.length === 0) return [];
  return getPostgresClient().sql<SegmentScanRow>(
    `SELECT "hash", "source", "segment_version", "prompt_version", "glossary_terms" FROM "translationSegments"
     WHERE "locale" = $1 AND "glossary_terms" ?| $2::text[]`,
    [locale, [...new Set(terms)]],
  );
}

export const STALE_MARK = "stale";
const MARK_CHUNK = 1000;

export async function markSegmentsForReapply(locale: string, hashes: readonly string[]): Promise<number> {
  assertDataWritesNotFrozen("markSegmentsForReapply");
  const unique = [...new Set(hashes)].sort();
  let marked = 0;
  for (let start = 0; start < unique.length; start += MARK_CHUNK) {
    const rows = await getPostgresClient().sql<{ hash: string }>(
      'UPDATE "translationSegments" SET "prompt_version" = $3, "segment_version" = NULL WHERE "locale" = $1 AND "hash" = ANY($2::text[]) RETURNING "hash"',
      [locale, unique.slice(start, start + MARK_CHUNK), STALE_MARK],
    );
    marked += rows.length;
  }
  return marked;
}

export async function readLocaleSegmentHashes(locale: string): Promise<string[]> {
  const rows = await getPostgresClient().sql<{ hash: string }>('SELECT "hash" FROM "translationSegments" WHERE "locale" = $1', [locale]);
  return rows.map((row) => row.hash);
}

export type TranslationCoverageRow = { hash: string; target: string; prompt_version: string; segment_version: string | null; model: string };

export async function readTranslationCoverageRows(locale: string, hashes: readonly string[]): Promise<TranslationCoverageRow[]> {
  if (hashes.length === 0) return [];
  return getPostgresClient().sql<TranslationCoverageRow>(
    'SELECT "hash", "target", "prompt_version", "segment_version", "model" FROM "translationSegments" WHERE "locale" = $1 AND "hash" = ANY($2::text[])',
    [locale, [...hashes]],
  );
}

export async function readSegmentGlossaryTerms(locale: string, hashes: readonly string[]): Promise<Map<string, SegmentGlossaryTerms | null>> {
  if (hashes.length === 0) return new Map();
  const rows = await getPostgresClient().sql<{ hash: string; glossary_terms: SegmentGlossaryTerms | null }>(
    'SELECT "hash", "glossary_terms" FROM "translationSegments" WHERE "locale" = $1 AND "hash" = ANY($2::text[])',
    [locale, [...new Set(hashes)]],
  );
  return new Map(rows.map((row) => [row.hash, row.glossary_terms]));
}

export type RecordLinkFence = { readAt: number; job?: Pick<TranslationJobRow, "locale" | "mode" | "requested_at"> };

const JOB_LOCALES = Object.keys(LOCALES);

export async function replaceRecordSegments(slug: string, hashes: readonly string[], fence?: RecordLinkFence): Promise<boolean> {
  assertDataWritesNotFrozen("replaceRecordSegments");
  const unique = [...new Set(hashes)].sort();
  return getPostgresClient().sqlTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`translation-record-segments:${slug}`]);
    if (fence) {
      const newer = await client.query(
        `SELECT EXISTS (SELECT 1 FROM "translationJobs" WHERE "locale" = ANY($2::text[]) AND "slug" = $1 AND "requested_at" >= $3::bigint
           AND ($4::text IS NULL OR NOT ("locale" = $4::text AND "mode" = $5::text AND "requested_at" = $6::bigint))) AS "newer"`,
        [slug, JOB_LOCALES, fence.readAt, fence.job?.locale ?? null, fence.job?.mode ?? null, fence.job ? Number(fence.job.requested_at) : null],
      );
      if (newer.rows[0]?.newer === true) return false;
    }
    await client.query('DELETE FROM "translationRecordSegments" WHERE "slug" = $1 AND NOT ("hash" = ANY($2::text[]))', [slug, unique]);
    if (unique.length > 0) {
      await client.query(
        'INSERT INTO "translationRecordSegments" ("slug", "hash") SELECT $1, h FROM UNNEST($2::text[]) AS h ON CONFLICT DO NOTHING',
        [slug, unique],
      );
    }
    return true;
  });
}

export const RECORD_LINK_BATCH_MAX = 1000;

export async function readRecordSegmentSets(slugs: readonly string[]): Promise<Map<string, string[]>> {
  const sets = new Map<string, string[]>();
  const unique = [...new Set(slugs)];
  for (let start = 0; start < unique.length; start += RECORD_LOOKUP_CHUNK) {
    const rows = await getPostgresClient().sql<{ slug: string; hashes: string[] }>(
      'SELECT "slug", array_agg("hash" ORDER BY "hash" COLLATE "C") AS "hashes" FROM "translationRecordSegments" WHERE "slug" = ANY($1::text[]) GROUP BY "slug"',
      [unique.slice(start, start + RECORD_LOOKUP_CHUNK)],
    );
    for (const row of rows) sets.set(row.slug, row.hashes);
  }
  return sets;
}

export type RecordLinkBatchResult = { written: string[]; superseded: string[] };

export async function replaceRecordSegmentsBatch(
  records: ReadonlyArray<{ slug: string; hashes: readonly string[] }>,
  fence: Pick<RecordLinkFence, "readAt">,
): Promise<RecordLinkBatchResult> {
  assertDataWritesNotFrozen("replaceRecordSegmentsBatch");
  const bySlug = new Map<string, string[]>();
  for (const record of records) bySlug.set(record.slug, [...new Set(record.hashes)].sort());
  if (bySlug.size === 0) return { written: [], superseded: [] };
  if (bySlug.size > RECORD_LINK_BATCH_MAX) throw new Error(`A record link batch holds at most ${RECORD_LINK_BATCH_MAX} records`);
  const slugs = [...bySlug.keys()].sort();
  return getPostgresClient().sqlTransaction(async (client) => {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('translation-record-segments:' || s.slug, 0)) FROM UNNEST($1::text[]) WITH ORDINALITY AS s(slug, n) ORDER BY s.n",
      [slugs],
    );
    const newer = await client.query(
      'SELECT DISTINCT "slug" FROM "translationJobs" WHERE "locale" = ANY($2::text[]) AND "slug" = ANY($1::text[]) AND "requested_at" >= $3::bigint',
      [slugs, JOB_LOCALES, fence.readAt],
    );
    const superseded = new Set(newer.rows.map((row) => String(row.slug)));
    const written = slugs.filter((slug) => !superseded.has(slug));
    if (written.length > 0) {
      const pairSlugs: string[] = [];
      const pairHashes: string[] = [];
      for (const slug of written) {
        for (const hash of bySlug.get(slug)!) {
          pairSlugs.push(slug);
          pairHashes.push(hash);
        }
      }
      await client.query(
        `DELETE FROM "translationRecordSegments" AS r WHERE r."slug" = ANY($1::text[])
           AND NOT EXISTS (SELECT 1 FROM UNNEST($2::text[], $3::text[]) AS d(slug, hash) WHERE d.slug = r."slug" AND d.hash = r."hash")`,
        [written, pairSlugs, pairHashes],
      );
      if (pairSlugs.length > 0) {
        await client.query(
          'INSERT INTO "translationRecordSegments" ("slug", "hash") SELECT d.slug, d.hash FROM UNNEST($1::text[], $2::text[]) AS d(slug, hash) ON CONFLICT DO NOTHING',
          [pairSlugs, pairHashes],
        );
      }
    }
    return { written, superseded: [...superseded].sort() };
  });
}

const RECORD_LOOKUP_CHUNK = 5000;

export async function readRecordsOfSegments(hashes: readonly string[]): Promise<Array<{ slug: string; hash: string }>> {
  const unique = [...new Set(hashes)];
  const rows: Array<{ slug: string; hash: string }> = [];
  for (let start = 0; start < unique.length; start += RECORD_LOOKUP_CHUNK) {
    rows.push(...await getPostgresClient().sql<{ slug: string; hash: string }>(
      'SELECT "slug", "hash" FROM "translationRecordSegments" WHERE "hash" = ANY($1::text[])',
      [unique.slice(start, start + RECORD_LOOKUP_CHUNK)],
    ));
  }
  return rows;
}


export async function translationQueueCoverage(locale: string): Promise<TranslationQueueCoverage> {
  const [row] = await getPostgresClient().sql<Record<keyof TranslationQueueCoverage, string>>(
    `WITH jobs AS (
       SELECT *, ("claimed_at" IS NOT NULL AND "claimed_at" >= $2::bigint - $3::bigint) AS running
       FROM "translationJobs" WHERE "locale" = $1
     ) SELECT
       COUNT(*) FILTER (WHERE "completed_at" IS NULL AND NOT running AND "attempts" < $4::int)::text AS queued,
       COUNT(*) FILTER (WHERE "completed_at" IS NULL AND running)::text AS running,
       COUNT(*) FILTER (WHERE "completed_at" IS NULL AND NOT running AND "attempts" >= $4::int)::text AS failed,
       COUNT(*) FILTER (WHERE "completed_at" IS NOT NULL)::text AS completed,
       COUNT(*) FILTER (WHERE "completed_at" IS NULL AND NOT running AND "attempts" < $4::int AND "last_error" IS NOT NULL)::text AS retrying
     FROM jobs`,
    [locale, Date.now(), JOB_LEASE_MS, MAX_TRANSLATION_JOB_ATTEMPTS],
  );
  return {
    queued: Number(row?.queued ?? 0), running: Number(row?.running ?? 0), failed: Number(row?.failed ?? 0),
    completed: Number(row?.completed ?? 0), retrying: Number(row?.retrying ?? 0),
  };
}

export type EnqueueOutcome = { queued: number; skippedLocked: number };

export async function enqueueTranslationJobs(
  locales: readonly string[],
  slugs: readonly string[],
  options: {
    publication?: { id: string; generation: number };
    run?: { id: string; mode: TranslationJobMode };
    includeLocked?: boolean;
  } = {},
): Promise<EnqueueOutcome> {
  if (locales.length === 0 || slugs.length === 0) return { queued: 0, skippedLocked: 0 };
  assertDataWritesNotFrozen("enqueueTranslationJobs");
  const pairs = [...new Set(locales)].flatMap((locale) => [...new Set(slugs)].map((slug) => ({ locale, slug })));
  const excludeLocked = options.run?.mode === "bulk" && options.includeLocked !== true;
  let queued = 0;
  const enqueue = async (client: SqlClient) => {
    const result = await client.query(
      `INSERT INTO "translationJobs" ("locale", "slug", "requested_at", "claimed_at", "completed_at", "attempts", "last_error", "mode", "run_id", "terminal_status")
       SELECT l, s, $3::bigint, NULL, NULL, 0, NULL, $4, $5, NULL FROM UNNEST($1::text[], $2::text[]) AS pending(l, s)
       ${excludeLocked ? `WHERE ${LOCKED_JOB_FILTER_SQL}` : ""}
       ON CONFLICT ("locale", "slug", "mode") DO UPDATE SET
         "requested_at" = GREATEST(EXCLUDED."requested_at", "translationJobs"."requested_at" + 1),
         "claimed_at" = NULL, "completed_at" = NULL, "attempts" = 0, "last_error" = NULL,
         "run_id" = EXCLUDED."run_id", "terminal_status" = NULL, "next_attempt_at" = NULL
       RETURNING "slug"`,
      [pairs.map((pair) => pair.locale), pairs.map((pair) => pair.slug), Date.now(), options.run?.mode ?? "incremental", options.run?.id ?? null],
    );
    queued = result.rows.length;
  };
  await getPostgresClient().sqlTransaction(async (client) => {
    if (!options.publication) return enqueue(client);
    const publication = options.publication;
    const row = await selectDocumentById(client, "publicCachePublications", publication.id, true);
    if (!row || row.generation !== publication.generation || !row.pending) return;
    const receipts = (row.receipts ?? []) as Array<{ target?: string; generation?: number }>;
    if (hasTranslationIntent(receipts, publication.generation)) return;
    await enqueue(client);
    await patchDocument(client, "publicCachePublications", publication.id, {
      receipts: [...receipts, { target: TRANSLATION_QUEUE_RECEIPT, generation: publication.generation,
        status: "accepted", attempts: 1, jobs: pairs.map(({ locale, slug }) => `${locale}/${slug}`) }],
    });
  });
  return { queued, skippedLocked: excludeLocked ? pairs.length - queued : 0 };
}

export async function requeueExhaustedTranslationJobs(locale: string, runId: string): Promise<string[]> {
  assertDataWritesNotFrozen("requeueExhaustedTranslationJobs");
  const rows = await getPostgresClient().sql<{ slug: string }>(
    `UPDATE "translationJobs" SET "attempts" = 0, "claimed_at" = NULL, "last_error" = NULL, "next_attempt_at" = NULL
     WHERE "locale" = $1 AND "run_id" = $2 AND "mode" = 'bulk' AND "completed_at" IS NULL AND "attempts" >= $3::int
       AND ("claimed_at" IS NULL OR "claimed_at" <= $4::bigint - $5::bigint)
     RETURNING "slug"`,
    [locale, runId, MAX_TRANSLATION_JOB_ATTEMPTS, Date.now(), JOB_LEASE_MS],
  );
  return rows.map((row) => row.slug);
}

export type FailedTranslationJob = { slug: string; mode: TranslationJobMode; state: "exhausted" | "rejected"; runId: string | null };

export async function readFailedTranslationJobs(locale: string): Promise<FailedTranslationJob[]> {
  const rows = await getPostgresClient().sql<{ slug: string; mode: TranslationJobMode; state: FailedTranslationJob["state"]; run_id: string | null }>(
    `SELECT "slug", "mode", "run_id", CASE WHEN "completed_at" IS NULL THEN 'exhausted' ELSE 'rejected' END AS "state"
     FROM "translationJobs"
     WHERE "locale" = $1 AND (
       ("completed_at" IS NULL AND "attempts" >= $2::int AND ("claimed_at" IS NULL OR "claimed_at" <= $3::bigint - $4::bigint))
       OR ("completed_at" IS NOT NULL AND "terminal_status" = 'rejected'))
     ORDER BY "slug", "mode"`,
    [locale, MAX_TRANSLATION_JOB_ATTEMPTS, Date.now(), JOB_LEASE_MS],
  );
  return rows.map((row) => ({ slug: row.slug, mode: row.mode, state: row.state, runId: row.run_id }));
}

export type FailedJobRequeuePlan = { bulk: string[]; incremental: string[]; deferIncremental: string[]; clearIncremental: string[] };

export function planFailedJobRequeue(jobs: readonly FailedTranslationJob[]): FailedJobRequeuePlan {
  const unique = (filter: (job: FailedTranslationJob) => boolean) => [...new Set(jobs.filter(filter).map((job) => job.slug))];
  const bulk = new Set(unique((job) => job.mode === "bulk"));
  return {
    bulk: [...bulk],
    incremental: unique((job) => job.mode === "incremental" && !bulk.has(job.slug)),
    deferIncremental: unique((job) => job.mode === "incremental" && job.state === "exhausted" && bulk.has(job.slug)),
    clearIncremental: unique((job) => job.mode === "incremental" && job.state === "rejected" && bulk.has(job.slug)),
  };
}

const FAILED_JOB_SQL = `(("completed_at" IS NULL AND "attempts" >= $3::int AND ("claimed_at" IS NULL OR "claimed_at" <= $4::bigint - $5::bigint))
       OR ("completed_at" IS NOT NULL AND "terminal_status" = 'rejected'))`;

export async function requeueFailedTranslationJobs(
  locale: string,
  jobs: readonly FailedTranslationJob[],
  options: { runId: string; deferIncrementalMs: number },
): Promise<{ bulk: number; incremental: number; deferred: number; cleared: number; skipped: number }> {
  assertDataWritesNotFrozen("requeueFailedTranslationJobs");
  const plan = planFailedJobRequeue(jobs);
  const pages = plan.bulk.length + plan.incremental.length;
  if (pages === 0) return { bulk: 0, incremental: 0, deferred: 0, cleared: 0, skipped: 0 };
  return getPostgresClient().sqlTransaction(async (client) => {
    const now = Date.now();
    const bulk = plan.bulk.length === 0 ? { rows: [] } : await client.query(
      `INSERT INTO "translationJobs" ("locale", "slug", "requested_at", "claimed_at", "completed_at", "attempts", "last_error", "mode", "run_id", "terminal_status")
       SELECT pending.l, pending.s, $3::bigint, NULL, NULL, 0, NULL, 'bulk', $4, NULL
       FROM (SELECT $1::text AS l, input.s FROM UNNEST($2::text[]) AS input(s)) AS pending
       WHERE ${LOCKED_JOB_FILTER_SQL}
       ON CONFLICT ("locale", "slug", "mode") DO UPDATE SET
         "requested_at" = GREATEST(EXCLUDED."requested_at", "translationJobs"."requested_at" + 1),
         "claimed_at" = NULL, "completed_at" = NULL, "attempts" = 0, "last_error" = NULL,
         "run_id" = EXCLUDED."run_id", "terminal_status" = NULL, "next_attempt_at" = NULL
       WHERE "translationJobs"."claimed_at" IS NULL OR "translationJobs"."claimed_at" <= $3::bigint - $5::bigint
       RETURNING "slug"`,
      [locale, plan.bulk, now, options.runId, JOB_LEASE_MS],
    );
    const queued = bulk.rows.map((row) => String(row.slug));
    const covered = new Set(queued);
    const incremental = plan.incremental.length === 0 ? { rows: [] } : await client.query(
      `UPDATE "translationJobs" SET "requested_at" = GREATEST($6::bigint, "requested_at" + 1), "claimed_at" = NULL, "completed_at" = NULL,
         "attempts" = 0, "last_error" = NULL, "terminal_status" = NULL, "next_attempt_at" = NULL
       FROM (SELECT $1::text AS l, input.s FROM UNNEST($2::text[]) AS input(s)) AS pending
       WHERE "translationJobs"."locale" = pending.l AND "translationJobs"."slug" = pending.s AND "mode" = 'incremental'
         AND ${FAILED_JOB_SQL} AND ${LOCKED_JOB_FILTER_SQL}
       RETURNING "translationJobs"."slug"`,
      [locale, plan.incremental, MAX_TRANSLATION_JOB_ATTEMPTS, now, JOB_LEASE_MS, now],
    );
    const deferSlugs = plan.deferIncremental.filter((slug) => covered.has(slug));
    const deferred = deferSlugs.length === 0 ? { rows: [] } : await client.query(
      `UPDATE "translationJobs" SET "attempts" = 0, "claimed_at" = NULL, "last_error" = NULL, "next_attempt_at" = $6::bigint
       WHERE "locale" = $1 AND "slug" = ANY($2::text[]) AND "mode" = 'incremental' AND "completed_at" IS NULL AND "attempts" >= $3::int
         AND ("claimed_at" IS NULL OR "claimed_at" <= $4::bigint - $5::bigint)
       RETURNING "slug"`,
      [locale, deferSlugs, MAX_TRANSLATION_JOB_ATTEMPTS, now, JOB_LEASE_MS, now + options.deferIncrementalMs],
    );
    const clearSlugs = plan.clearIncremental.filter((slug) => covered.has(slug));
    const cleared = clearSlugs.length === 0 ? { rows: [] } : await client.query(
      `UPDATE "translationJobs" SET "terminal_status" = NULL, "last_error" = NULL
       WHERE "locale" = $1 AND "slug" = ANY($2::text[]) AND "mode" = 'incremental' AND "completed_at" IS NOT NULL AND "terminal_status" = 'rejected'
       RETURNING "slug"`,
      [locale, clearSlugs],
    );
    return {
      bulk: queued.length,
      incremental: incremental.rows.length,
      deferred: deferred.rows.length,
      cleared: cleared.rows.length,
      skipped: pages - queued.length - incremental.rows.length,
    };
  });
}

export async function hasClaimableTranslationJobs(mode: TranslationJobMode = "incremental", locale?: string): Promise<boolean> {
  const rows = await getPostgresClient().sql<{ present: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM "translationJobs"
       WHERE "mode" = $1 AND ($2::text IS NULL OR "locale" = $2::text)
         AND "completed_at" IS NULL AND "attempts" < $3::int
         AND ("claimed_at" IS NULL OR "claimed_at" < $4::bigint - $5::bigint)
         AND ("next_attempt_at" IS NULL OR "next_attempt_at" <= $4::bigint)
     ) AS present`,
    [mode, locale ?? null, MAX_TRANSLATION_JOB_ATTEMPTS, Date.now(), JOB_LEASE_MS],
  );
  return rows[0]?.present === true;
}

export async function claimTranslationJobs(limit: number, mode: TranslationJobMode = "incremental", locale?: string): Promise<TranslationJobRow[]> {
  assertDataWritesNotFrozen("claimTranslationJobs");
  const now = Date.now();
  return await getPostgresClient().sql<TranslationJobRow>(
    `UPDATE "translationJobs" SET "claimed_at" = $1::bigint, "attempts" = "attempts" + 1
     WHERE ("locale", "slug", "mode") IN (
       SELECT "locale", "slug", "mode" FROM "translationJobs"
       WHERE "mode" = $5 AND ($6::text IS NULL OR "locale" = $6::text) AND "completed_at" IS NULL AND "attempts" < $3::int AND ("claimed_at" IS NULL OR "claimed_at" < $1::bigint - $4::bigint)
         AND ("next_attempt_at" IS NULL OR "next_attempt_at" <= $1::bigint)
       ORDER BY "requested_at" ASC LIMIT $2::int FOR UPDATE SKIP LOCKED
     )
     RETURNING "locale", "slug", "attempts", "requested_at"::text, "claimed_at"::text, "mode", "run_id"`,
    [now, limit, MAX_TRANSLATION_JOB_ATTEMPTS, JOB_LEASE_MS, mode, locale ?? null],
  );
}

type JobFinish = {
  error: string | null;
  completed: boolean;
  terminalStatus: "rejected" | null;
  nextAttemptAt: number | null;
  refundAttempt: boolean;
};

async function finishTranslationJob(job: TranslationJobRow, finish: JobFinish, publications: readonly PublicationTarget[] = []): Promise<boolean> {
  const entries = finish.completed ? publications.map((target) => ({ target })) : [];
  return getPostgresClient().sqlTransaction(async (client) => {
    if (entries.length > 0) await lockPublications(client, entries);
    const current = await client.query<TranslationJobRow & { completed_at: string | null }>(
      `SELECT "locale", "slug", "requested_at"::text, "claimed_at"::text, "attempts", "completed_at"::text
       FROM "translationJobs" WHERE "locale" = $1 AND "slug" = $2 AND "mode" = $3 FOR UPDATE`,
      [job.locale, job.slug, job.mode],
    );
    const row = current.rows[0];
    if (!row || row.completed_at !== null || row.requested_at !== job.requested_at ||
        row.claimed_at !== job.claimed_at || row.attempts !== job.attempts) return false;
    await client.query(
      `UPDATE "translationJobs" SET "completed_at" = $3::bigint, "claimed_at" = NULL, "last_error" = $4, "terminal_status" = $5,
         "next_attempt_at" = $7::bigint, "attempts" = "attempts" - $8::int
       WHERE "locale" = $1 AND "slug" = $2 AND "mode" = $6`,
      [job.locale, job.slug, finish.completed ? Date.now() : null, finish.error, finish.terminalStatus, job.mode,
        finish.nextAttemptAt, finish.refundAttempt ? 1 : 0],
    );
    if (entries.length > 0) await enqueuePublications(client, entries, { now: Date.now(), origin: "translation" });
    return true;
  });
}

export async function completeTranslationJob(
  job: TranslationJobRow,
  terminalDetail: string | null = null,
  publications: readonly PublicationTarget[] = [],
): Promise<boolean> {
  assertDataWritesNotFrozen("completeTranslationJob");
  return finishTranslationJob(job, {
    error: terminalDetail, completed: true, terminalStatus: terminalDetail ? "rejected" : null, nextAttemptAt: null, refundAttempt: false,
  }, publications);
}

export function translationJobRetryDelayMs(attempts: number, random: () => number = Math.random): number {
  const base = Math.min(JOB_RETRY_MAX_MS, JOB_RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1));
  return Math.round(base * (1 + 0.2 * random()));
}

export async function failTranslationJob(job: TranslationJobRow, error: string, options: { progressed?: boolean } = {}): Promise<boolean> {
  assertDataWritesNotFrozen("failTranslationJob");
  const progressed = options.progressed === true;
  return finishTranslationJob(job, {
    error: error.slice(0, 2000),
    completed: false,
    terminalStatus: null,
    nextAttemptAt: progressed ? null : Date.now() + translationJobRetryDelayMs(job.attempts),
    refundAttempt: progressed,
  });
}

export async function releaseTranslationJob(job: TranslationJobRow): Promise<boolean> {
  assertDataWritesNotFrozen("releaseTranslationJob");
  const rows = await getPostgresClient().sql<{ slug: string }>(
    `UPDATE "translationJobs" SET "claimed_at" = NULL, "attempts" = GREATEST(0, "attempts" - 1)
     WHERE "locale" = $1 AND "slug" = $2 AND "mode" = $3 AND "completed_at" IS NULL
       AND "requested_at" = $4::bigint AND "claimed_at" = $5::bigint AND "attempts" = $6::int
     RETURNING "slug"`,
    [job.locale, job.slug, job.mode, job.requested_at, job.claimed_at, job.attempts],
  );
  return rows.length > 0;
}

export async function acquireTranslationWorkerLease(lane: string, owner: string, leaseMs: number): Promise<boolean> {
  assertDataWritesNotFrozen("acquireTranslationWorkerLease");
  const now = Date.now();
  const rows = await getPostgresClient().sql<{ owner: string }>(
    `INSERT INTO "translationWorkerLeases" ("mode", "owner", "expires_at") VALUES ($1, $2, $3::bigint)
     ON CONFLICT ("mode") DO UPDATE SET "owner" = EXCLUDED."owner", "expires_at" = EXCLUDED."expires_at"
       WHERE "translationWorkerLeases"."expires_at" < $4::bigint
     RETURNING "owner"`,
    [lane, owner, now + leaseMs, now],
  );
  return rows[0]?.owner === owner;
}

export async function releaseTranslationWorkerLease(lane: string, owner: string): Promise<void> {
  assertDataWritesNotFrozen("releaseTranslationWorkerLease");
  await getPostgresClient().sql(
    'DELETE FROM "translationWorkerLeases" WHERE "mode" = $1 AND "owner" = $2',
    [lane, owner],
  );
}

export type TranslationWorkerRunRecord = {
  id: string;
  mode: TranslationRunMode;
  leaseHeld: boolean;
  startedAt: number;
  durationMs: number;
  claimed: number;
  completed: number;
  failed: number;
  exhausted: number;
  cachePending: number;
  usage: { prompt: number; completion: number; requests: number };
  skippedApproved: number;
  firstError: string | null;
  segmentsSent?: number;
  usageByRun?: Record<string, TranslationRunUsage>;
};

export type TranslationRunUsage = { prompt: number; completion: number; requests: number; segments: number };

export async function recordTranslationWorkerRun(run: TranslationWorkerRunRecord): Promise<void> {
  assertDataWritesNotFrozen("recordTranslationWorkerRun");
  await getPostgresClient().sqlTransaction(async (client) => {
    await client.query(
      `INSERT INTO "translationWorkerRuns" ("id", "mode", "lease_held", "started_at", "duration_ms", "claimed", "completed",
         "failed", "exhausted", "cache_pending", "prompt_tokens", "completion_tokens", "requests", "first_error", "skipped_approved",
         "segments_sent", "usage_by_run")
       VALUES ($1, $2, $3, $4::bigint, $5::int, $6::int, $7::int, $8::int, $9::int, $10::int, $11::bigint, $12::bigint, $13::int, $14, $15::int,
         $16::int, $17::jsonb)`,
      [
        run.id, run.mode, run.leaseHeld, run.startedAt, Math.round(run.durationMs), run.claimed, run.completed,
        run.failed, run.exhausted, run.cachePending, run.usage.prompt, run.usage.completion, run.usage.requests,
        run.firstError?.slice(0, 2000) ?? null, run.skippedApproved, run.segmentsSent ?? 0, JSON.stringify(run.usageByRun ?? {}),
      ],
    );
    await client.query(
      'DELETE FROM "translationWorkerRuns" WHERE "mode" = $1 AND "started_at" < $2::bigint',
      [run.mode, run.startedAt - WORKER_RUN_RETENTION_MS],
    );
  });
}

type TranslationWorkerRunRow = {
  id: string; mode: TranslationRunMode; lease_held: boolean; started_at: string; duration_ms: number;
  claimed: number; completed: number; failed: number; exhausted: number; cache_pending: number;
  prompt_tokens: string; completion_tokens: string; requests: number; first_error: string | null; skipped_approved: number | null;
};

export async function readLatestTranslationWorkerRuns(): Promise<TranslationWorkerRunRecord[]> {
  const rows = await getPostgresClient().sql<TranslationWorkerRunRow>(
    `SELECT DISTINCT ON ("mode") "id", "mode", "lease_held", "started_at"::text, "duration_ms", "claimed", "completed",
       "failed", "exhausted", "cache_pending", "prompt_tokens"::text, "completion_tokens"::text, "requests", "first_error", "skipped_approved"
     FROM "translationWorkerRuns" ORDER BY "mode", "started_at" DESC, "id"`,
  );
  return rows.map((row) => ({
    id: row.id,
    mode: row.mode,
    leaseHeld: row.lease_held,
    startedAt: Number(row.started_at),
    durationMs: row.duration_ms,
    claimed: row.claimed,
    completed: row.completed,
    failed: row.failed,
    exhausted: row.exhausted,
    cachePending: row.cache_pending,
    usage: { prompt: Number(row.prompt_tokens), completion: Number(row.completion_tokens), requests: row.requests },
    skippedApproved: Number(row.skipped_approved ?? 0),
    firstError: row.first_error,
  }));
}

export type TranslationSpendWindow = { prompt: number; completion: number; requests: number; segments: number; runs: number };
export type TranslationRunSpend = TranslationRunUsage & { runId: string; firstSeenAt: number; lastSeenAt: number; locale: string | null; jobs: number | null };
export type TranslationLaneRun = { mode: TranslationRunMode; startedAt: number; usage: TranslationWorkerRunRecord["usage"]; segmentsSent: number; firstError: string | null };

const SPEND_SUM_COLUMNS = `COALESCE(SUM("prompt_tokens"), 0)::text AS prompt, COALESCE(SUM("completion_tokens"), 0)::text AS completion,
  COALESCE(SUM("requests"), 0)::text AS requests, COALESCE(SUM("segments_sent"), 0)::text AS segments, COUNT(*) FILTER (WHERE "requests" > 0)::text AS runs`;

type SpendSumRow = { prompt: string; completion: string; requests: string; segments: string; runs: string };

function spendWindow(row: SpendSumRow | undefined): TranslationSpendWindow {
  return {
    prompt: Number(row?.prompt ?? 0), completion: Number(row?.completion ?? 0), requests: Number(row?.requests ?? 0),
    segments: Number(row?.segments ?? 0), runs: Number(row?.runs ?? 0),
  };
}

export async function readTranslationSpendSince(since: number): Promise<TranslationSpendWindow> {
  const [row] = await getPostgresClient().sql<SpendSumRow>(
    `SELECT ${SPEND_SUM_COLUMNS} FROM "translationWorkerRuns" WHERE "started_at" >= $1::bigint`,
    [since],
  );
  return spendWindow(row);
}

export async function readMeasuredTokensPerSegment(since: number): Promise<{ prompt: number; completion: number; segments: number } | null> {
  const [row] = await getPostgresClient().sql<SpendSumRow>(
    `SELECT ${SPEND_SUM_COLUMNS} FROM "translationWorkerRuns" WHERE "started_at" >= $1::bigint AND "segments_sent" > 0`,
    [since],
  );
  const window = spendWindow(row);
  if (window.segments === 0) return null;
  return { prompt: window.prompt / window.segments, completion: window.completion / window.segments, segments: window.segments };
}

export async function readLatestTranslationLaneRuns(creditStopError: string): Promise<TranslationLaneRun[]> {
  const rows = await getPostgresClient().sql<{
    mode: TranslationRunMode; started_at: string; prompt_tokens: string; completion_tokens: string; requests: number; segments_sent: number; first_error: string | null;
  }>(
    `SELECT DISTINCT ON ("mode") "mode", "started_at"::text, "prompt_tokens"::text, "completion_tokens"::text, "requests", "segments_sent", "first_error"
     FROM "translationWorkerRuns" WHERE "lease_held" AND ("claimed" > 0 OR "first_error" = $1) ORDER BY "mode", "started_at" DESC, "id"`,
    [creditStopError],
  );
  return rows.map((row) => ({
    mode: row.mode,
    startedAt: Number(row.started_at),
    usage: { prompt: Number(row.prompt_tokens), completion: Number(row.completion_tokens), requests: row.requests },
    segmentsSent: row.segments_sent,
    firstError: row.first_error,
  }));
}

export type TranslationCreditStop =
  | { source: "worker"; mode: TranslationJobMode; locale: null; at: number }
  | { source: "operator"; mode: "incremental"; locale: null; at: number }
  | { source: "check"; mode: null; locale: string; at: number };

const jobModeOf = (column: string) => `CASE WHEN ${column} = 'operator' THEN 'incremental' ELSE ${column} END`;

export async function readActiveTranslationCreditStop(creditStopError: string): Promise<TranslationCreditStop | null> {
  const rows = await getPostgresClient().sql<{ source: "worker" | "operator" | "check"; mode: string | null; locale: string | null; at: string }>(
    `(SELECT CASE WHEN stop."mode" = 'operator' THEN 'operator' ELSE 'worker' END AS "source", ${jobModeOf('stop."mode"')} AS "mode",
             NULL::text AS "locale", stop."started_at"::text AS "at"
        FROM "translationWorkerRuns" stop
       WHERE stop."first_error" = $1
         AND NOT EXISTS (
           SELECT 1 FROM "translationWorkerRuns" later
            WHERE ${jobModeOf('later."mode"')} = ${jobModeOf('stop."mode"')} AND later."started_at" > stop."started_at" AND later."completed" > 0
         )
         AND EXISTS (
           SELECT 1 FROM "translationJobs" job
            WHERE job."mode" = ${jobModeOf('stop."mode"')} AND job."completed_at" IS NULL AND job."attempts" < $2::int
         )
       ORDER BY stop."started_at" DESC, stop."id"
       LIMIT 1)
     UNION ALL
     (SELECT 'check', NULL, stop."locale", COALESCE(stop."finished_at", stop."updated_at")::text
        FROM "translationCheckRuns" stop
       WHERE stop."status" = 'stopped' AND stop."stop_reason" = 'credits'
         AND NOT EXISTS (
           SELECT 1 FROM "translationCheckRuns" later
            WHERE later."requested_at" > stop."requested_at"
              AND (later."status" = 'done' OR (later."locale" = stop."locale" AND later."check_kind" = stop."check_kind"))
         )
       ORDER BY stop."requested_at" DESC, stop."id"
       LIMIT 1)`,
    [creditStopError, MAX_TRANSLATION_JOB_ATTEMPTS],
  );
  const latest = rows.map((row) => ({ ...row, at: Number(row.at) })).sort((a, b) => b.at - a.at)[0];
  if (!latest) return null;
  if (latest.source === "check") return { source: "check", mode: null, locale: latest.locale ?? "", at: latest.at };
  if (latest.source === "operator") return { source: "operator", mode: "incremental", locale: null, at: latest.at };
  return { source: "worker", mode: latest.mode as TranslationJobMode, locale: null, at: latest.at };
}

export async function readTranslationRunSpend(options: { runIds?: readonly string[]; limit?: number } = {}): Promise<TranslationRunSpend[]> {
  const rows = await getPostgresClient().sql<{
    run_id: string; prompt: string; completion: string; requests: string; segments: string; first_seen: string; last_seen: string;
    locale: string | null; jobs: string | null;
  }>(
    `WITH spend AS (
       SELECT usage.key AS run_id,
              SUM((usage.value->>'prompt')::bigint) AS prompt, SUM((usage.value->>'completion')::bigint) AS completion,
              SUM((usage.value->>'requests')::bigint) AS requests, SUM((usage.value->>'segments')::bigint) AS segments,
              MIN(runs."started_at") AS first_seen, MAX(runs."started_at") AS last_seen
         FROM "translationWorkerRuns" runs, jsonb_each(runs."usage_by_run") AS usage
        WHERE $1::text[] IS NULL OR usage.key = ANY($1::text[])
        GROUP BY usage.key
        ORDER BY MIN(runs."started_at") DESC
        LIMIT $2::int
     )
     SELECT spend.run_id, spend.prompt::text, spend.completion::text, spend.requests::text, spend.segments::text,
            spend.first_seen::text, spend.last_seen::text, jobs.locale, jobs.jobs::text
       FROM spend LEFT JOIN LATERAL (
         SELECT MIN(j."locale") AS locale, COUNT(*) AS jobs FROM "translationJobs" j WHERE j."run_id" = spend.run_id
       ) jobs ON TRUE
      ORDER BY spend.first_seen DESC`,
    [options.runIds ? [...options.runIds] : null, options.limit ?? 5],
  );
  return rows.map((row) => ({
    runId: row.run_id,
    prompt: Number(row.prompt), completion: Number(row.completion), requests: Number(row.requests), segments: Number(row.segments),
    firstSeenAt: Number(row.first_seen), lastSeenAt: Number(row.last_seen),
    locale: row.locale, jobs: row.jobs === null || Number(row.jobs) === 0 ? null : Number(row.jobs),
  }));
}

export type SegmentDemandQuery = {
  locale: string;
  slugs: readonly string[];
  locked: readonly string[];
  covered: { slugs: readonly string[]; hashes: readonly string[] };
  stale: readonly string[];
  extra: { slugs: readonly string[]; hashes: readonly string[] };
  useLinks: boolean;
  lockedPages: "skip" | "missing-only" | "include";
  forced: boolean;
  replaced?: readonly string[];
  listDue?: boolean;
};

export type SegmentDemandCount = { machine: number; due: number; unlinked: string[]; dueHashes?: string[] };

export async function countSegmentDemand(query: SegmentDemandQuery): Promise<SegmentDemandCount> {
  const [row] = await getPostgresClient().sql<{ machine: string; due: string; unlinked: string[] | null; due_hashes: string[] | null }>(
    `WITH wanted AS (SELECT DISTINCT w AS slug FROM UNNEST($2::text[]) AS w),
     locked AS (SELECT DISTINCT l AS slug FROM UNNEST($3::text[]) AS l),
     covered AS (SELECT DISTINCT c.slug, c.hash FROM UNNEST($4::text[], $5::text[]) AS c(slug, hash)),
     stale AS (SELECT DISTINCT h AS hash FROM UNNEST($6::text[]) AS h),
     extra AS (SELECT e.slug, e.hash FROM UNNEST($7::text[], $8::text[]) AS e(slug, hash)),
     links AS (
       SELECT rs."slug", rs."hash" FROM "translationRecordSegments" rs JOIN wanted ON wanted.slug = rs."slug" WHERE $9::boolean AND NOT (rs."slug" = ANY($13::text[]))
       UNION
       SELECT extra.slug, extra.hash FROM extra JOIN wanted ON wanted.slug = extra.slug
     ),
     machine AS (
       SELECT links.slug, links.hash, locked.slug IS NOT NULL AS locked
         FROM links
         LEFT JOIN locked ON locked.slug = links.slug
         LEFT JOIN covered ON covered.slug = links.slug AND covered.hash = links.hash
        WHERE covered.hash IS NULL
     ),
     judged AS (
       SELECT machine.hash, machine.locked, s."hash" IS NULL AS missing, COALESCE(s."prompt_version" = $10, false) AS marked, stale.hash IS NOT NULL AS stale
         FROM machine
         LEFT JOIN "translationSegments" s ON s."locale" = $1 AND s."hash" = machine.hash
         LEFT JOIN stale ON stale.hash = machine.hash
     ),
     held AS (SELECT DISTINCT hash FROM judged WHERE locked AND $12::boolean AND $11 = 'skip'),
     sendable AS (
       SELECT judged.* FROM judged
        WHERE NOT (judged.locked AND $11 = 'skip') AND NOT EXISTS (SELECT 1 FROM held WHERE held.hash = judged.hash)
     ),
     due AS (
       SELECT DISTINCT hash FROM sendable
        WHERE $12::boolean
           OR CASE WHEN locked AND $11 = 'missing-only' THEN missing OR marked ELSE missing OR stale END
     )
     SELECT
       (SELECT COUNT(DISTINCT hash) FROM sendable)::text AS "machine",
       (SELECT COUNT(*) FROM due)::text AS "due",
       CASE WHEN $14::boolean THEN ARRAY(SELECT hash FROM due ORDER BY hash) ELSE NULL END AS "due_hashes",
       CASE WHEN $9::boolean THEN ARRAY(
         SELECT wanted.slug FROM wanted
          WHERE NOT EXISTS (SELECT 1 FROM "translationRecordSegments" r WHERE r."slug" = wanted.slug)
            AND NOT EXISTS (SELECT 1 FROM extra WHERE extra.slug = wanted.slug)
          ORDER BY wanted.slug
       ) ELSE ARRAY[]::text[] END AS "unlinked"`,
    [
      query.locale, [...query.slugs], [...query.locked], [...query.covered.slugs], [...query.covered.hashes], [...query.stale],
      [...query.extra.slugs], [...query.extra.hashes], query.useLinks, STALE_MARK, query.lockedPages, query.forced, [...(query.replaced ?? [])],
      query.listDue === true,
    ],
  );
  const counted: SegmentDemandCount = { machine: Number(row?.machine ?? 0), due: Number(row?.due ?? 0), unlinked: row?.unlinked ?? [] };
  if (query.listDue) counted.dueHashes = row?.due_hashes ?? [];
  return counted;
}
