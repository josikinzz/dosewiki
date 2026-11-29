import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

import { authorizeProductionWrite, createProductionWriteCommand } from "../lib/production-write-command.mjs";
import { guardTarget } from "../postgres/targetGuard";

const OPERATION = "backfill-segment-stamps";
const DEFAULT_BATCH = 500;
const MAX_BATCH = 2000;

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    locale: { type: "string", default: "zh-Hans" },
    target: { type: "string" },
    "allow-remote": { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    write: { type: "boolean", default: false },
    "confirm-write": { type: "string" },
    "expected-deployment": { type: "string" },
    "confirm-plan": { type: "string" },
    batch: { type: "string", default: String(DEFAULT_BATCH) },
    "pause-ms": { type: "string", default: "0" },
    after: { type: "string", default: "" },
    "skip-records": { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
});

if (values.help) {
  console.log(`Usage: translate:segment-stamps --locale <code> --target <postgres-url> [--allow-remote] [--dry-run]
Computes the per-segment stamp and matched glossary terms for every stored segment of the locale that is
current under the language-wide digest today, and links every public record to its segment hashes.
Segments that are already stale, or already stamped, are left exactly as they are, except that a stamped
row an old worker forced stale (prompt_version 'stale') loses its stamp so it reads stale again. Nothing
calls the model. It needs migration 0030 only, not the new editor, so it runs before the editor deploy;
run it again after the deploy to pick up rows old workers wrote in between. A complete write run records
the locale in translationSegmentBackfills, which approvals and previews read as "every page is linked".
The dry run, the default, prints counts and a planDigest that binds the locale, the language digest and
the stamp base, so a glossary or style-guide approval after the review refuses the write.
Writes additionally require DATA_BACKEND=postgres --write --confirm-write=${OPERATION}
--expected-deployment=<host/database> --confirm-plan=<dry-run planDigest>.
Options: --batch <rows per statement, default ${DEFAULT_BATCH}, max ${MAX_BATCH}> --pause-ms <ms between batches>
--after <hash> (resume after this hash; reruns are safe without it) --skip-records (stamps only).`);
  process.exit(0);
}

const command = createProductionWriteCommand({
  operation: OPERATION,
  env: values.write ? process.env : { ...process.env, DATA_BACKEND: "postgres" },
  loadsEnvLocal: false,
});
const target = command.targetUrl;
if (!target) throw new Error("Pass --target <postgres-url> or set TARGET_POSTGRES_URL");
if (values.write) authorizeProductionWrite(command);
else guardTarget(target, values["allow-remote"]);
const write = values.write;
if (write && !/^[a-f0-9]{64}$/.test(values["confirm-plan"] ?? "")) throw new Error("Writes require --confirm-plan=<dry-run planDigest>");
const batchSize = Number(values.batch);
const pauseMs = Number(values["pause-ms"]);
if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > MAX_BATCH) throw new Error(`--batch must be an integer from 1 to ${MAX_BATCH}`);
if (!Number.isInteger(pauseMs) || pauseMs < 0) throw new Error("--pause-ms must be a non-negative integer");

process.env.DATA_BACKEND = "postgres";
process.env.POSTGRES_POOLED_URL = target;
delete process.env.POSTGRES_DIRECT_URL;

const [live, store, stamps, { getPublicDataReadAdapter }, { getPostgresClient }] = await Promise.all([
  import("../../lib/translation/liveTranslation"),
  import("../../lib/translation/segmentStore"),
  import("../../lib/translation/segmentStamp"),
  import("../../lib/data/publicData.reads"),
  import("../../lib/postgres/runtime/backend"),
]);

type StoredRow = { hash: string; source: string; prompt_version: string; segment_version: string | null };

const PAGE = `SELECT "hash", "source", "prompt_version", "segment_version" FROM "translationSegments"
  WHERE "locale" = $1 AND "hash" > $2 ORDER BY "hash" LIMIT $3`;
const STAMP = `UPDATE "translationSegments" AS s SET "segment_version" = x.v, "glossary_terms" = x.g::jsonb
  FROM UNNEST($2::text[], $3::text[], $4::text[]) AS x(h, v, g)
  WHERE s."locale" = $1 AND s."hash" = x.h AND s."segment_version" IS NULL AND s."prompt_version" = $5
  RETURNING s."hash"`;
const FORCED_STALE = "stale";
const UNSTAMP = `UPDATE "translationSegments" SET "segment_version" = NULL
  WHERE "locale" = $1 AND "hash" = ANY($2::text[]) AND "segment_version" IS NOT NULL AND "prompt_version" = $3
  RETURNING "hash"`;

async function stampSegments(context: Awaited<ReturnType<typeof live.loadTranslationContext>>) {
  const client = getPostgresClient();
  const totals = { scanned: 0, alreadyStamped: 0, eligible: 0, stale: 0, written: 0, skippedByRace: 0, forced: 0, unstamped: 0 };
  let after = values.after;
  for (;;) {
    const rows = await client.sql<StoredRow>(PAGE, [context.locale.code, after, batchSize]);
    if (rows.length === 0) break;
    after = rows[rows.length - 1].hash;
    totals.scanned += rows.length;
    const eligible: Array<{ hash: string; version: string; terms: string }> = [];
    const forced: string[] = [];
    for (const row of rows) {
      if (row.segment_version && row.prompt_version === FORCED_STALE) forced.push(row.hash);
      else if (row.segment_version) totals.alreadyStamped += 1;
      else if (row.prompt_version !== context.promptVersion) totals.stale += 1;
      else {
        const stamp = context.stamper.stamp(row.source);
        eligible.push({ hash: row.hash, version: stamp.version, terms: JSON.stringify(stamp.terms) });
      }
    }
    totals.eligible += eligible.length;
    totals.forced += forced.length;
    if (write && forced.length > 0) {
      totals.unstamped += (await client.sql<{ hash: string }>(UNSTAMP, [context.locale.code, forced, FORCED_STALE])).length;
    }
    if (write && eligible.length > 0) {
      const written = await client.sql<{ hash: string }>(STAMP, [
        context.locale.code,
        eligible.map((row) => row.hash),
        eligible.map((row) => row.version),
        eligible.map((row) => row.terms),
        context.promptVersion,
      ]);
      totals.written += written.length;
      totals.skippedByRace += eligible.length - written.length;
      console.log(`  stamped ${totals.written} so far; resume with --after=${after}`);
      if (pauseMs > 0) await sleep(pauseMs);
    }
  }
  return totals;
}

async function linkRecords() {
  const reads = getPublicDataReadAdapter();
  const totals = { records: 0, links: 0, superseded: 0 };
  for (const kind of live.TRANSLATION_RECORD_KINDS) {
    const readAt = Date.now();
    const records = await live.publicRecords(reads, kind);
    let links = 0;
    for (const record of records) {
      const hashes = [...new Set(live.workUnitsOf(live.segmentsOf(record, kind), kind).map((unit) => unit.hash))];
      links += hashes.length;
      if (write && !(await store.replaceRecordSegments(live.translationJobSlug(kind, record.slug), hashes, { readAt }))) totals.superseded += 1;
    }
    totals.records += records.length;
    totals.links += links;
    console.log(`  ${kind}: ${records.length} record(s), ${links} link(s)${write ? " written" : ""}`);
    if (write && pauseMs > 0) await sleep(pauseMs);
  }
  return totals;
}

async function unsettledCount(locale: string, languageVersion: string): Promise<number> {
  const [row] = await getPostgresClient().sql<{ n: string }>(
    'SELECT COUNT(*)::text AS n FROM "translationSegments" WHERE "locale" = $1 AND "segment_version" IS NULL AND "prompt_version" = $2',
    [locale, languageVersion],
  );
  return Number(row?.n ?? 0);
}

try {
  const context = await live.loadTranslationContext(values.locale);
  const plan = {
    operation: OPERATION,
    deployment: command.deploymentFingerprint,
    locale: context.locale.code,
    languageVersion: context.promptVersion,
    stampRevision: stamps.SEGMENT_STAMP_REVISION,
    stampBase: context.stamper.base,
    glossaryTerms: Object.keys(context.glossary).length,
    glossaryDigest: createHash("sha256").update(JSON.stringify(Object.entries(context.stamper.digests).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))).digest("hex"),
    links: !values["skip-records"],
  };
  const planDigest = createHash("sha256").update(JSON.stringify(plan)).digest("hex");
  console.log(JSON.stringify({ mode: write ? "write" : "dry-run", plan, planDigest }, null, 2));
  if (write && values["confirm-plan"] !== planDigest) {
    throw new Error("The plan changed since the dry run (a glossary, gloss or style-guide approval, or a different target). Run the dry run again and review the new planDigest.");
  }
  const marker = (await getPostgresClient().sql<{ completed_at: string; records: number }>(
    'SELECT "completed_at", "records" FROM "translationSegmentBackfills" WHERE "locale" = $1',
    [context.locale.code],
  ))[0];
  console.log(`Marker        ${marker ? `a complete run was recorded at ${new Date(Number(marker.completed_at)).toISOString()} (${marker.records} records linked); this is a rerun` : "no complete run recorded yet"}`);
  const stamped = await stampSegments(context);
  console.log(`Segments      ${stamped.scanned} scanned: ${stamped.alreadyStamped} already stamped, ${stamped.eligible} current under ${context.promptVersion} and ${write ? "eligible" : "would be stamped"}, ${stamped.stale} stale and left stale`);
  console.log(`Forced stale  ${stamped.forced} stamped row(s) carry prompt_version '${FORCED_STALE}' from an old worker or re-apply and ${write ? "had" : "would have"} their stamp cleared`);
  if (write) console.log(`Stamped       ${stamped.written}; ${stamped.skippedByRace} changed under the run and were left to the worker; ${stamped.unstamped} forced row(s) unstamped`);
  if (!values["skip-records"]) {
    const linked = await linkRecords();
    console.log(`Records       ${linked.records} public record(s), ${linked.links} record-to-segment link(s)${write ? ` written; ${linked.superseded} record(s) changed during the run and were left to their queued refresh` : ""}`);
    if (write) {
      await store.recordSegmentBackfill({ locale: context.locale.code, languageVersion: context.promptVersion, stampBase: context.stamper.base, records: linked.records });
      console.log(`Marker        recorded: approvals and previews for ${context.locale.code} now read pages from the record links`);
    }
  }
  const left = await unsettledCount(context.locale.code, context.promptVersion);
  console.log(`Guard         ${left === 0 ? "no unstamped current rows remain; approvals are open" : `${left} unstamped row(s) are current under ${context.promptVersion}; glossary, gloss and style-guide approvals stay refused until a write run stamps them`}`);
  if (!write) {
    console.log(`Dry run: to write, add DATA_BACKEND=postgres --write --confirm-write=${OPERATION} --expected-deployment=${command.deploymentFingerprint} --confirm-plan=${planDigest}.`);
  }
} finally {
  await getPostgresClient().end();
}
