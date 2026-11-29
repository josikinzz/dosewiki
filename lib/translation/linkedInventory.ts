import "server-only";

import { getPostgresClient } from "@server/postgres/runtime/backend";
import { parseTranslationJobSlug, TRANSLATION_RECORD_KINDS, type TranslationRecordKind } from "./liveTranslation";

export type LinkedRecord = { kind: TranslationRecordKind; slug: string; jobSlug: string; hashes: readonly string[] };
export type LinkedInventory = { fingerprint: string; generatedAt: number; records: readonly LinkedRecord[] };

let cached: LinkedInventory | null = null;
let pending: Promise<LinkedInventory> | null = null;

const kindOrder = (kind: string) => {
  const index = TRANSLATION_RECORD_KINDS.indexOf(kind as TranslationRecordKind);
  return index < 0 ? TRANSLATION_RECORD_KINDS.length : index;
};
const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const FINGERPRINT_SQL = `SELECT COUNT(*)::text AS "n", COALESCE(SUM(hashtextextended("slug" || chr(31) || "hash", 0)), 0)::text AS "sum" FROM "translationRecordSegments"`;

export function compareLinkedRecords(a: Pick<LinkedRecord, "kind" | "slug">, b: Pick<LinkedRecord, "kind" | "slug">): number {
  return kindOrder(a.kind) - kindOrder(b.kind) || byCodeUnit(a.slug, b.slug);
}

async function readAll(): Promise<LinkedInventory> {
  const rows = await getPostgresClient().sql<{ slug: string; hashes: string[]; n: string; sum: string }>(
    `WITH f AS (${FINGERPRINT_SQL})
     SELECT r."slug", array_agg(r."hash" ORDER BY r."hash" COLLATE "C") AS "hashes", (SELECT "n" FROM f) AS "n", (SELECT "sum" FROM f) AS "sum"
       FROM "translationRecordSegments" r GROUP BY r."slug"`,
  );
  const records: LinkedRecord[] = [];
  for (const row of rows) {
    const { kind, slug } = parseTranslationJobSlug(row.slug);
    if (!TRANSLATION_RECORD_KINDS.includes(kind)) continue;
    records.push({ kind, slug, jobSlug: row.slug, hashes: row.hashes });
  }
  records.sort(compareLinkedRecords);
  const fingerprint = rows.length ? `${rows[0].n}:${rows[0].sum}` : "0:0";
  return { fingerprint, generatedAt: Date.now(), records };
}

async function refresh(): Promise<LinkedInventory> {
  if (cached) {
    const [row] = await getPostgresClient().sql<{ n: string; sum: string }>(FINGERPRINT_SQL);
    if (`${row?.n ?? 0}:${row?.sum ?? 0}` === cached.fingerprint) return cached;
  }
  cached = await readAll();
  return cached;
}

export function readLinkedInventory(): Promise<LinkedInventory> {
  pending ??= refresh().finally(() => {
    pending = null;
  });
  return pending;
}
