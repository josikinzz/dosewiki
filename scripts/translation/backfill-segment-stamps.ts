import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

import { authorizeProductionWrite, createProductionWriteCommand } from "../lib/production-write-command.mjs";
import { guardTarget } from "../postgres/targetGuard";

const OPERATION = "backfill-segment-stamps";
const DEFAULT_BATCH = 500;
const MAX_BATCH = 2000;
const DEFAULT_LINK_BATCH = 200;
const LINK_CONCURRENCY = 2;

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
    "link-batch": { type: "string", default: String(DEFAULT_LINK_BATCH) },
    "pause-ms": { type: "string", default: "0" },
    after: { type: "string", default: "" },
    "skip-records": { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
});

if (values.help) {
  console.log(`Usage: translate:segment-stamps --locale <code|all> --target <postgres-url> [--allow-remote] [--dry-run]
Computes the per-segment stamp and matched glossary terms for every stored segment of the locale that is
current under the language-wide digest today, and links every public record to its segment hashes.
--locale=all runs every language that has stored translations, one after another, under one planDigest.
An unstamped segment that is not current gets the explicit stale marker (prompt_version 'stale'), so it
can never read current again if the language digest later returns to an older value. A stamped row an
old worker forced stale (prompt_version 'stale') loses its stamp so it reads stale again. Already
stamped rows and their text are left exactly as they are. Nothing calls the model. It needs migration 0030; the
release order runs it after the editor deploy, and a rerun picks up rows old workers wrote. A write run that linked every
public record records the locale in translationSegmentBackfills, which approvals and previews read as
"every page is linked"; if a record changed under the run, no marker is written and the run says to rerun.
The dry run, the default, prints counts and a planDigest that binds the locale, the language digest and
the stamp base, so a glossary or style-guide approval after the review refuses the write.
Writes additionally require DATA_BACKEND=postgres --write --confirm-write=${OPERATION}
--expected-deployment=<host/database> --confirm-plan=<dry-run planDigest>.
Record links are read in bulk; only records whose links differ are written, many per transaction, and a record
superseded during the run is read again and retried once at the end before the marker is decided.
Options: --batch <rows per statement, default ${DEFAULT_BATCH}, max ${MAX_BATCH}> --link-batch <records per link transaction,
default ${DEFAULT_LINK_BATCH}> --pause-ms <ms between batches>
--after <hash> (resume after this hash, single locale only; reruns are safe without it) --skip-records (stamps only).`);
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
const linkBatchSize = Number(values["link-batch"]);

process.env.DATA_BACKEND = "postgres";
process.env.POSTGRES_POOLED_URL = target;
delete process.env.POSTGRES_DIRECT_URL;

const ALL_LOCALES = "all";
if (values.locale === ALL_LOCALES && values.after) throw new Error("--after resumes one locale; pass --locale=<code> with it, or rerun --locale=all without it");

const [live, store, stamps, { getPublicDataReadAdapter }, { getPostgresClient }, { LOCALES }] = await Promise.all([
  import("../../lib/translation/liveTranslation"),
  import("../../lib/translation/segmentStore"),
  import("../../lib/translation/segmentStamp"),
  import("../../lib/data/publicData.reads"),
  import("../../lib/postgres/runtime/backend"),
  import("./locales.mjs"),
]);

if (!Number.isInteger(linkBatchSize) || linkBatchSize < 1 || linkBatchSize > store.RECORD_LINK_BATCH_MAX) {
  throw new Error(`--link-batch must be an integer from 1 to ${store.RECORD_LINK_BATCH_MAX}`);
}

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
const MARK_STALE = `UPDATE "translationSegments" AS s SET "prompt_version" = $4
  FROM UNNEST($2::text[], $3::text[]) AS x(h, p)
  WHERE s."locale" = $1 AND s."hash" = x.h AND s."segment_version" IS NULL AND s."prompt_version" = x.p AND x.p <> $4 AND x.p <> $5
  RETURNING s."hash"`;

type Context = Awaited<ReturnType<typeof live.loadTranslationContext>>;

async function stampSegments(context: Context, resumeAfter: string) {
  const client = getPostgresClient();
  const totals = { scanned: 0, alreadyStamped: 0, eligible: 0, stale: 0, outdated: 0, marked: 0, written: 0, skippedByRace: 0, forced: 0, unstamped: 0 };
  let after = resumeAfter;
  for (;;) {
    const rows = await client.sql<StoredRow>(PAGE, [context.locale.code, after, batchSize]);
    if (rows.length === 0) break;
    after = rows[rows.length - 1].hash;
    totals.scanned += rows.length;
    const eligible: Array<{ hash: string; version: string; terms: string }> = [];
    const forced: string[] = [];
    const outdated: Array<{ hash: string; promptVersion: string }> = [];
    for (const row of rows) {
      if (row.segment_version && row.prompt_version === FORCED_STALE) forced.push(row.hash);
      else if (row.segment_version) totals.alreadyStamped += 1;
      else if (row.prompt_version !== context.promptVersion) {
        totals.stale += 1;
        if (row.prompt_version !== FORCED_STALE) outdated.push({ hash: row.hash, promptVersion: row.prompt_version });
      } else {
        const stamp = context.stamper.stamp(row.source);
        eligible.push({ hash: row.hash, version: stamp.version, terms: JSON.stringify(stamp.terms) });
      }
    }
    totals.eligible += eligible.length;
    totals.forced += forced.length;
    if (write && forced.length > 0) {
      totals.unstamped += (await client.sql<{ hash: string }>(UNSTAMP, [context.locale.code, forced, FORCED_STALE])).length;
    }
    if (outdated.length > 0) {
      totals.outdated += outdated.length;
      if (write) {
        totals.marked += (await client.sql<{ hash: string }>(MARK_STALE, [
          context.locale.code,
          outdated.map((row) => row.hash),
          outdated.map((row) => row.promptVersion),
          FORCED_STALE,
          context.promptVersion,
        ])).length;
      }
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

const seconds = (since: number) => `${((performance.now() - since) / 1000).toFixed(1)}s`;

type RecordLinks = { kind: (typeof live.TRANSLATION_RECORD_KINDS)[number]; slug: string; hashes: string[] };

function sameLinks(stored: readonly string[] | undefined, wanted: readonly string[]): boolean {
  const have = stored ?? [];
  return have.length === wanted.length && have.every((hash, index) => hash === wanted[index]);
}

async function recordLinksOf(kind: RecordLinks["kind"]): Promise<RecordLinks[]> {
  const records = await live.publicRecords(getPublicDataReadAdapter(), kind);
  return records.map((record) => ({
    kind,
    slug: live.translationJobSlug(kind, record.slug),
    hashes: [...new Set(live.workUnitsOf(live.segmentsOf(record, kind), kind).map((unit) => unit.hash))].sort(),
  }));
}

async function changedLinks(wanted: readonly RecordLinks[]): Promise<RecordLinks[]> {
  const stored = await store.readRecordSegmentSets(wanted.map((record) => record.slug));
  return wanted.filter((record) => !sameLinks(stored.get(record.slug), record.hashes));
}

async function writeLinks(records: readonly RecordLinks[], readAt: number): Promise<{ written: number; superseded: string[] }> {
  const batches: RecordLinks[][] = [];
  for (let start = 0; start < records.length; start += linkBatchSize) batches.push(records.slice(start, start + linkBatchSize));
  let written = 0;
  const superseded: string[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(LINK_CONCURRENCY, batches.length) }, async () => {
    while (next < batches.length) {
      const batch = batches[next];
      next += 1;
      const result = await store.replaceRecordSegmentsBatch(batch, { readAt });
      written += result.written.length;
      superseded.push(...result.superseded);
      if (pauseMs > 0) await sleep(pauseMs);
    }
  }));
  return { written, superseded };
}

async function linkRecords() {
  const totals = { records: 0, links: 0, unchanged: 0, written: 0, retried: 0, superseded: 0 };
  const retry = new Map<RecordLinks["kind"], Set<string>>();
  for (const kind of live.TRANSLATION_RECORD_KINDS) {
    const startedAt = performance.now();
    const readAt = Date.now();
    const wanted = await recordLinksOf(kind);
    const links = wanted.reduce((sum, record) => sum + record.hashes.length, 0);
    const changed = await changedLinks(wanted);
    totals.records += wanted.length;
    totals.links += links;
    totals.unchanged += wanted.length - changed.length;
    let note = `${changed.length} need new links`;
    if (write && changed.length > 0) {
      const result = await writeLinks(changed, readAt);
      totals.written += result.written;
      if (result.superseded.length > 0) retry.set(kind, new Set(result.superseded));
      note = `${result.written} written, ${result.superseded.length} changed during the run`;
    }
    console.log(`  ${kind}: ${wanted.length} record(s), ${links} link(s), ${wanted.length - changed.length} already correct, ${note} (${seconds(startedAt)})`);
  }
  for (const [kind, slugs] of retry) {
    const readAt = Date.now();
    const again = (await recordLinksOf(kind)).filter((record) => slugs.has(record.slug));
    const changed = await changedLinks(again);
    const result = await writeLinks(changed, readAt);
    totals.retried += slugs.size;
    totals.written += result.written;
    totals.superseded += result.superseded.length;
    console.log(`  ${kind} retry: ${slugs.size} record(s) read again, ${slugs.size - again.length} no longer public, ${again.length - changed.length} already correct, ${result.written} written, ${result.superseded.length} still changing`);
  }
  return totals;
}

async function unsettledCount(locale: string, languageVersion: string): Promise<number> {
  const [row] = await getPostgresClient().sql<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM "translationSegments" WHERE "locale" = $1 AND "segment_version" IS NULL AND "prompt_version" = $2
       AND NOT EXISTS (SELECT 1 FROM "translationSegmentBackfills" WHERE "locale" = $1 AND "language_version" <> $2)`,
    [locale, languageVersion],
  );
  return Number(row?.n ?? 0);
}

async function storedLocales(): Promise<string[]> {
  if (values.locale !== ALL_LOCALES) return [values.locale];
  const known = new Set(Object.keys(LOCALES));
  const rows = await getPostgresClient().sql<{ locale: string }>('SELECT DISTINCT "locale" FROM "translationSegments" ORDER BY "locale"');
  const locales = rows.map((row) => row.locale).filter((locale) => known.has(locale));
  if (locales.length === 0) throw new Error("No stored translations in any known locale.");
  return locales;
}

function planOf(context: Context) {
  return {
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
}

async function stampLocale(context: Context, resumeAfter: string): Promise<void> {
  const locale = context.locale.code;
  console.log(`\n== ${locale}`);
  const marker = (await getPostgresClient().sql<{ completed_at: string; records: number }>(
    'SELECT "completed_at", "records" FROM "translationSegmentBackfills" WHERE "locale" = $1',
    [locale],
  ))[0];
  console.log(`Marker        ${marker ? `a complete run was recorded at ${new Date(Number(marker.completed_at)).toISOString()} (${marker.records} records linked); this is a rerun` : "no complete run recorded yet"}`);
  const startedAt = performance.now();
  const stamped = await stampSegments(context, resumeAfter);
  console.log(`Segments      ${stamped.scanned} scanned in ${seconds(startedAt)}: ${stamped.alreadyStamped} already stamped, ${stamped.eligible} current under ${context.promptVersion} and ${write ? "eligible" : "would be stamped"}, ${stamped.stale} unstamped and not current`);
  console.log(`Stale marker  ${stamped.outdated} unstamped row(s) carry an older language digest and ${write ? `got prompt_version '${FORCED_STALE}' (${stamped.marked} written; the rest changed under the run)` : `would get prompt_version '${FORCED_STALE}'`}; ${stamped.stale - stamped.outdated} already carried it`);
  console.log(`Forced stale  ${stamped.forced} stamped row(s) carry prompt_version '${FORCED_STALE}' from an old worker or re-apply and ${write ? "had" : "would have"} their stamp cleared`);
  if (write) console.log(`Stamped       ${stamped.written}; ${stamped.skippedByRace} changed under the run and were left to the worker; ${stamped.unstamped} forced row(s) unstamped`);
}

async function linkAndMark(contexts: readonly Context[]): Promise<string[]> {
  const locales = contexts.map((context) => context.locale.code);
  console.log(`\n== record links (shared by ${locales.join(", ")})`);
  const linked = await linkRecords();
  console.log(`Records       ${linked.records} public record(s), ${linked.links} record-to-segment link(s), ${linked.unchanged} record(s) already correct${write ? `; ${linked.written} record(s) written, ${linked.retried} retried after changing during the run, ${linked.superseded} still changing and left to their queued refresh` : ""}`);
  if (!write) return [];
  if (linked.superseded > 0) {
    console.log(`Marker        not recorded: ${linked.superseded} record(s) still lack current links. Rerun the backfill for ${locales.join(", ")} after their queued refreshes finish; until then approvals and previews rescan public records for every affected paragraph`);
    return locales;
  }
  for (const context of contexts) {
    await store.recordSegmentBackfill({ locale: context.locale.code, languageVersion: context.promptVersion, stampBase: context.stamper.base, records: linked.records });
    console.log(`Marker        recorded for ${context.locale.code}: approvals and previews now read pages from the record links`);
  }
  return [];
}
try {
  const contexts: Context[] = [];
  for (const locale of await storedLocales()) contexts.push(await live.loadTranslationContext(locale));
  const plans = contexts.map(planOf);
  const single = values.locale !== ALL_LOCALES;
  const planDigest = createHash("sha256").update(JSON.stringify(single ? plans[0] : { operation: OPERATION, deployment: command.deploymentFingerprint, locales: plans })).digest("hex");
  console.log(JSON.stringify({ mode: write ? "write" : "dry-run", plans, planDigest }, null, 2));
  if (write && values["confirm-plan"] !== planDigest) {
    throw new Error("The plan changed since the dry run (a glossary, gloss or style-guide approval, a new language, or a different target). Run the dry run again and review the new planDigest.");
  }
  for (const context of contexts) await stampLocale(context, single ? values.after : "");
  const rerun = values["skip-records"] ? [] : await linkAndMark(contexts);
  for (const context of contexts) {
    const left = await unsettledCount(context.locale.code, context.promptVersion);
    console.log(`Guard         ${context.locale.code}: ${left === 0 ? "no unstamped current rows remain; approvals are open" : `${left} unstamped row(s) are current under ${context.promptVersion}; glossary, gloss and style-guide approvals stay refused until a write run stamps them`}`);
  }
  if (rerun.length > 0) {
    console.log(`\nRerun needed  ${rerun.join(", ")}: no completion marker was written because records changed during the run`);
    process.exitCode = 2;
  }
  if (!write) {
    console.log(`Dry run: to write, add DATA_BACKEND=postgres --write --confirm-write=${OPERATION} --expected-deployment=${command.deploymentFingerprint} --confirm-plan=${planDigest}.`);
  }
} finally {
  await getPostgresClient().end();
}
