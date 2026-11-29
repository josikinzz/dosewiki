import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { getPublicDataReadAdapter } from "../../lib/data/publicData.reads";
import { getPostgresClient } from "../../lib/postgres/runtime/backend";
import { glossaryLocales, markRetranslationRequested } from "../../lib/translation/glossary";
import * as live from "../../lib/translation/liveTranslation";
import * as store from "../../lib/translation/segmentStore";
import { CORPORA } from "./corpora.mjs";
import type { WorkUnit } from "./engine.mjs";
import { authorizeProductionWrite, createProductionWriteCommand } from "../lib/production-write-command.mjs";
import { guardTarget } from "../postgres/targetGuard";
import { extractSegments, buildWorkUnits, type Segment } from "./segment-manifest.mjs";
import { isBlocking } from "./validate.mjs";
import { costUsd, formatTokens, formatUsd, PRICES_CHECKED_ON } from "./model-pricing.mjs";
import { INSUFFICIENT_CREDITS_ERROR, isInsufficientCredits } from "../../lib/translation/providerBalance";
import { checkQueueSpend } from "../../lib/translation/translationSpend";

const STALE_CHUNK = 200;
const STALE_CONCURRENCY = 6;

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  options: {
    locale: { type: "string", default: "zh-Hans" },
    run: { type: "string" },
    slug: { type: "string" },
    all: { type: "boolean", default: false },
    bulk: { type: "boolean", default: false },
    "confirm-drafts": { type: "string" },
    corpus: { type: "string", default: "substances" },
    kind: { type: "string", default: "article" },
    limit: { type: "string", default: "50" },
    term: { type: "string", multiple: true, default: [] },
    target: { type: "string" },
    write: { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    "confirm-write": { type: "string" },
    "expected-deployment": { type: "string" },
    "allow-remote": { type: "boolean", default: false },
    "allow-low-balance": { type: "boolean", default: false },
  },
});

const LOCALE = values.locale;
const command = positionals[0];
if (!command || !["import", "enqueue", "run", "backfill", "stale", "status"].includes(command)) {
  throw new Error(`Usage: bun scripts/translation/live-mirror.ts <command> [options]
  import --run=<batch run directory> [--corpus=<corpus>]
  enqueue (--all|--slug=<a,b>) [--kind=<article|effect|report|library|replication>]
  enqueue --all --bulk [--confirm-drafts=<n>] (every kind, for the editor's bulk worker)
    --all prints a cost estimate and the provider balance, and refuses to queue when the
    balance is below the estimate or unreadable unless --allow-low-balance is given
  run [--limit=<n>]
  backfill [--kind=<article|effect|report|library|replication>] (default: every kind)
  stale [--term=<term>] (repeat --term to select multiple terms)
  status
Options: [--locale=<code>] [--target=<postgres-url>] [--allow-remote] [--dry-run]
Set TARGET_POSTGRES_URL instead of --target. Every command reports only by default.
A write needs DATA_BACKEND=postgres, --write, --confirm-write=live-mirror-<command>,
and --expected-deployment=<host/database>; status never writes.
Follow docs/operations/data-credentials.md for the Postgres write ceremony.`);
}
const writeCommand = createProductionWriteCommand({
  operation: `live-mirror-${command}`,
  env: values.write ? process.env : { ...process.env, DATA_BACKEND: "postgres" },
  loadsEnvLocal: false,
});
const target = writeCommand.targetUrl;
if (!target) throw new Error("Pass --target <url> or set TARGET_POSTGRES_URL");
if (values.write && command === "status") throw new Error("status is read-only; drop --write.");
if (values.write) authorizeProductionWrite(writeCommand);
else guardTarget(target, values["allow-remote"]);

process.env.DATA_BACKEND = "postgres";
process.env.POSTGRES_POOLED_URL = target;
delete process.env.POSTGRES_DIRECT_URL;

const write = values.write;
const limit = Number(values.limit);
const context = await live.loadTranslationContext(LOCALE);
const promptVersion = context.promptVersion;

function printWriteHint(action: string, note = "") {
  console.log(`Dry run: to ${action}, add DATA_BACKEND=postgres --write --confirm-write=${writeCommand.operation} --expected-deployment=${writeCommand.deploymentFingerprint}.${note}`);
}

function requireApiKey(): string {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error("OPENROUTER_API_KEY is required to call the model");
  return apiKey;
}

async function importRun() {
  const runDir = values.run;
  if (!runDir) throw new Error("import needs --run=<batch run directory>");
  const exportPath = path.resolve(runDir, "source-export.json");
  const checkpointPath = path.resolve(runDir, "translations.jsonl");
  if (!existsSync(exportPath) || !existsSync(checkpointPath)) {
    throw new Error(`${runDir} lacks source-export.json or translations.jsonl`);
  }

  const corpusId = values.corpus;
  const corpus = CORPORA[corpusId as keyof typeof CORPORA];
  if (!corpus) throw new Error(`Unknown corpus: ${corpusId}`);

  const dataset = JSON.parse(await readFile(exportPath, "utf8"));
  const { segments } = extractSegments(dataset, corpus);
  const sourceByHash = new Map<string, string>(segments.map((segment: Segment) => [segment.hash, segment.source]));

  const rows = new Map<string, { target: string }>();
  let rejected = 0;
  let unknown = 0;
  for (const line of (await readFile(checkpointPath, "utf8")).split("\n")) {
    if (!line.trim()) continue;
    const entry = JSON.parse(line) as { hash: string; target: string; defects?: string[] };
    if (!entry.target || isBlocking(entry.defects ?? [])) {
      rejected += 1;
      continue;
    }
    if (!sourceByHash.has(entry.hash)) {
      unknown += 1;
      continue;
    }
    rows.set(entry.hash, { target: entry.target });
  }

  console.log(`Run           ${runDir}`);
  console.log(`Checkpoint    ${rows.size} usable, ${rejected} rejected, ${unknown} without a source segment`);
  console.log(`Prompt        ${promptVersion} (stamped on every imported row)`);
  if (!write) {
    printWriteHint("import");
    return;
  }

  const batch = [...rows].map(([hash, { target }]) => ({
    locale: LOCALE,
    hash,
    source: sourceByHash.get(hash)!,
    target,
    model: live.TRANSLATION_MODEL,
    prompt_version: promptVersion,
  }));
  for (let start = 0; start < batch.length; start += 2000) {
    await store.writeTranslations(batch.slice(start, start + 2000));
    console.log(`  wrote ${Math.min(start + 2000, batch.length)}/${batch.length}`);
  }
}

function requireKind(value: string): live.TranslationRecordKind {
  if (!live.TRANSLATION_RECORD_KINDS.includes(value as live.TranslationRecordKind)) {
    throw new Error(`Unknown --kind: ${value} (expected one of ${live.TRANSLATION_RECORD_KINDS.join(", ")})`);
  }
  return value as live.TranslationRecordKind;
}

function spendLine(usage: { prompt: number; completion: number; requests?: number; segments?: number }): string {
  const parts = [`${formatTokens(usage.prompt)} prompt + ${formatTokens(usage.completion)} completion tokens`];
  if (usage.requests !== undefined) parts.push(`${usage.requests} requests`);
  if (usage.segments) parts.push(`${usage.segments} segments sent`);
  return `${parts.join(", ")}, about ${formatUsd(costUsd(live.TRANSLATION_MODEL, usage))}`;
}

async function checkSpendBeforeQueue(kinds: readonly live.TranslationRecordKind[]): Promise<void> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const check = await checkQueueSpend({
    reads: getPublicDataReadAdapter(), locale: LOCALE, promptVersion, kinds, model: live.TRANSLATION_MODEL,
    apiKey, allowLowBalance: values["allow-low-balance"],
  });
  const { estimate, everything, balance, decision } = check;
  const perSegment = estimate.perSegment;
  console.log(`Segments      ${check.uniqueSegments} unique, ${estimate.segments} missing or stale on the current prompt`);
  console.log(`Per segment   ${Math.round(perSegment.prompt)} prompt + ${Math.round(perSegment.completion)} completion tokens (${perSegment.source === "measured" ? `measured over ${perSegment.segments} segments in the last 7 days` : "recorded default; no recent worker measurement"})`);
  console.log(`Estimate      ${spendLine(estimate)} (list prices checked ${PRICES_CHECKED_ON})`);
  console.log(`If forced     ${spendLine(everything)} to retranslate every segment`);
  if (!balance) console.log("Balance       not read (OPENROUTER_API_KEY is not set)");
  else {
    for (const reading of balance.readings) console.log(`Balance       ${formatUsd(reading.remainingUsd)} remaining (${reading.source})`);
    for (const reason of balance.unavailable) console.log(`Balance       not available: ${reason}`);
  }
  if (!write) {
    if (!decision.allowed) console.log(`Would refuse  ${decision.reason}; a write needs --allow-low-balance`);
    return;
  }
  if (!decision.allowed) {
    throw new Error(`Refusing to queue: ${decision.reason} (estimate ${formatUsd(estimate.costUsd)}, available ${formatUsd(balance?.availableUsd ?? null)}). Add credits, or pass --allow-low-balance to queue anyway.`);
  }
  if (check.overridden) console.log(`Override      queuing although ${decision.reason}`);
}

async function enqueueMainRun() {
  if (!values.all) throw new Error("enqueue --bulk needs --all: it queues every public record of every kind.");
  const summary = (await glossaryLocales([LOCALE])).find((entry) => entry.locale === LOCALE);
  if (!summary || summary.approved === 0) throw new Error(`${LOCALE} has no approved glossary yet; draft and review it first.`);
  if (summary.draft > 0 && values["confirm-drafts"] !== String(summary.draft)) {
    throw new Error(`${LOCALE} still has ${summary.draft} draft term(s). Approve or edit them first, or pass --confirm-drafts=${summary.draft} to run with the approved wording only.`);
  }
  const requestedThrough = Date.now();
  const reads = getPublicDataReadAdapter();
  const slugs: string[] = [];
  for (const kind of live.TRANSLATION_RECORD_KINDS) {
    const bare = await live.publicRecordSlugs(reads, kind);
    console.log(`Enqueue       ${bare.length} ${kind}(s) for ${LOCALE}`);
    for (const slug of bare) slugs.push(live.translationJobSlug(kind, slug));
  }
  console.log(`Main run      ${slugs.length} record(s) for ${LOCALE}, for the editor's bulk worker`);
  await checkSpendBeforeQueue(live.TRANSLATION_RECORD_KINDS);
  if (!write) {
    printWriteHint("queue the main translation");
    return;
  }
  const runId = randomUUID();
  await store.enqueueTranslationJobs([LOCALE], slugs, { run: { id: runId, mode: "bulk" } });
  await markRetranslationRequested(LOCALE, undefined, requestedThrough);
  console.log(`Run           ${runId}`);
}

async function enqueue() {
  if (values.bulk) {
    await enqueueMainRun();
    return;
  }
  const kind = requireKind(values.kind);
  let bare: string[];
  if (values.all) {
    bare = await live.publicRecordSlugs(getPublicDataReadAdapter(), kind);
  } else if (values.slug) {
    bare = values.slug.split(",").map((slug) => slug.trim()).filter(Boolean);
  } else {
    throw new Error("enqueue needs --all or --slug=a,b");
  }
  const slugs = bare.map((slug) => live.translationJobSlug(kind, slug));
  console.log(`Enqueue       ${slugs.length} ${kind}(s) for ${LOCALE}`);
  if (values.all) await checkSpendBeforeQueue([kind]);
  if (!write) {
    printWriteHint("enqueue");
    return;
  }
  await store.enqueueTranslationJobs([LOCALE], slugs);
}

async function runQueue() {
  const apiKey = write ? requireApiKey() : "";
  const reads = getPublicDataReadAdapter();
  let processed = 0;
  if (!write) {
    const due = await getPostgresClient().sql<{ n: string }>(
      'SELECT COUNT(*)::text AS n FROM "translationJobs" WHERE "completed_at" IS NULL AND "locale" = $1',
      [LOCALE],
    );
    console.log(`Due jobs      ${due[0]?.n ?? 0}`);
    printWriteHint("process them");
    return;
  }
  let creditStop = false;
  while (processed < limit && !creditStop) {
    const jobs = await store.claimTranslationJobs(Math.min(3, limit - processed), "incremental", LOCALE);
    if (jobs.length === 0) break;
    for (const [index, job] of jobs.entries()) {
      processed += 1;
      try {
        const { kind, slug } = live.parseTranslationJobSlug(job.slug);
        const record = await live.readTranslationRecord(reads, kind, slug);
        if (!record) {
          const completed = await store.completeTranslationJob(job);
          console.log(`  ${job.slug}: ${completed ? "not public, cleared" : "superseded lease, left pending"}`);
          continue;
        }
        const outcome = await live.refreshRecordTranslations({ ...record, slug }, await live.loadTranslationContext(job.locale), kind, apiKey);
        if (outcome.rejected.length > 0) {
          const defects = [...new Set(outcome.rejected.flatMap((entry) => entry.defects))].join(", ");
          await store.failTranslationJob(job, `Rejected ${outcome.rejected.length} translation unit(s): ${defects}`);
        } else {
          await store.completeTranslationJob(job);
        }
        console.log(
          `  ${job.slug}: ${outcome.segments} segments, ${outcome.requested} requested, ${outcome.stored} stored, ${outcome.rejected.length} rejected, ${outcome.usage.requests} requests`,
        );
      } catch (error) {
        if (isInsufficientCredits(error)) {
          creditStop = true;
          processed -= 1;
          for (const pending of jobs.slice(index)) {
            const released = await store.releaseTranslationJob(pending);
            console.log(`  ${pending.slug}: ${released ? "released untouched, no attempt used" : "lease moved on, left as it is"}; the provider reports insufficient credits`);
          }
          break;
        }
        const message = error instanceof Error ? error.message : String(error);
        await store.failTranslationJob(job, message);
        console.log(`  ${job.slug}: failed: ${message}`);
      }
    }
  }
  console.log(`Processed     ${processed} job(s)`);
  if (creditStop) console.log("Stopped       the provider reports insufficient credits; add credits and run again");
  console.log("Caches on the public deployments expire on the next editorial publish or ISR interval; run the cron or the revalidate route for an immediate refresh.");
}

async function backfill() {
  const kinds = values.kind === "article" && !process.argv.some((arg) => arg.startsWith("--kind"))
    ? live.TRANSLATION_RECORD_KINDS
    : [requireKind(values.kind)];
  const reads = getPublicDataReadAdapter();
  const unitsByHash = new Map<string, WorkUnit>();
  let records = 0;
  for (const kind of kinds) {
    for (const record of await live.publicRecords(reads, kind)) {
      records += 1;
      for (const unit of live.workUnitsOf(live.segmentsOf(record, kind), kind)) {
        const known = unitsByHash.get(unit.hash);
        if (!known || (unit.contextClass === "safety" && known.contextClass !== "safety")) unitsByHash.set(unit.hash, unit);
      }
    }
  }
  const missing = new Set(await store.missingTranslationHashes(LOCALE, [...unitsByHash.keys()]));
  const pending = [...unitsByHash.values()].filter((unit) => missing.has(unit.hash));
  console.log(`Records       ${records} across ${kinds.join(", ")}`);
  console.log(`Units         ${unitsByHash.size} unique, ${pending.length} missing`);
  if (pending.length === 0) return;
  if (!write) {
    printWriteHint("translate");
    return;
  }
  const apiKey = requireApiKey();
  let stored = 0;
  let rejected = 0;
  for (let start = 0; start < pending.length; start += 200) {
    const result = await live.translateUnits(pending.slice(start, start + 200), context, apiKey);
    stored += result.stored;
    rejected += result.rejected.length;
    console.log(`  ${Math.min(start + 200, pending.length)}/${pending.length}: ${result.stored} stored, ${result.rejected.length} rejected`);
  }
  console.log(`Backfill      ${stored} stored, ${rejected} rejected (see mirror-coverage.ts store for the defects)`);
  console.log("Caches on the public deployments expire on the next editorial publish or ISR interval.");
}

async function retranslateStale() {
  const terms = values.term.map((term) => term.trim()).filter(Boolean);
  if (terms.length > 0) {
    const mentioning = await store.readTranslationsMentioning(LOCALE, terms);
    console.log(`Matched rows  ${mentioning.length} mentioning ${terms.map((term) => JSON.stringify(term)).join(", ")}`);
    if (mentioning.length === 0) return;
    if (!write) {
      printWriteHint("mark matched rows stale and retranslate", " Other old digests remain stale.");
      return;
    }
    const scoped = await store.scopeStaleTranslations(LOCALE, mentioning.map((row) => row.hash), promptVersion);
    console.log(`Scoped        ${scoped.marked} marked stale, ${scoped.restamped} restamped to ${promptVersion}`);
  }
  const hashes = await store.readStaleTranslationHashes(LOCALE, promptVersion);
  console.log(`Stale rows    ${hashes.length} (prompt digest != ${promptVersion})`);
  if (hashes.length === 0) return;
  if (!write) {
    printWriteHint("retranslate");
    return;
  }
  const apiKey = requireApiKey();
  const rows = await getPostgresClient().sql<{ hash: string; source: string }>(
    'SELECT "hash", "source" FROM "translationSegments" WHERE "locale" = $1 AND "hash" = ANY($2::text[])',
    [LOCALE, hashes],
  );
  const reads = getPublicDataReadAdapter();
  const segmentByHash = new Map<string, Pick<Segment, "contextClass" | "markup"> & { kind: live.TranslationRecordKind }>();
  for (const kind of live.TRANSLATION_RECORD_KINDS) {
    for (const record of await live.publicRecords(reads, kind)) {
      for (const segment of live.segmentsOf(record, kind)) {
        const known = segmentByHash.get(segment.hash);
        if (!known || (segment.contextClass === "safety" && known.contextClass !== "safety")) {
          segmentByHash.set(segment.hash, { contextClass: segment.contextClass, markup: segment.markup, kind });
        }
      }
    }
  }
  const units = buildWorkUnits(rows.map((row) => {
    const known = segmentByHash.get(row.hash);
    return {
      slug: "", path: "", pointer: [], group: "",
      markup: known?.markup ?? false,
      contextClass: known?.contextClass ?? "prose",
      hash: row.hash, words: row.source.trim().split(/\s+/).length, source: row.source,
    };
  })).map((unit): WorkUnit => ({ ...unit, contextKind: segmentByHash.get(unit.hash)?.kind ?? "any" }));
  const chunks: (typeof units)[] = [];
  for (let start = 0; start < units.length; start += STALE_CHUNK) chunks.push(units.slice(start, start + STALE_CHUNK));
  let cursor = 0;
  let done = 0;
  let failed = 0;
  await Promise.all(Array.from({ length: Math.min(STALE_CONCURRENCY, chunks.length) }, async () => {
    while (cursor < chunks.length) {
      const chunk = chunks[cursor];
      cursor += 1;
      try {
        const result = await live.translateUnits(chunk, context, apiKey);
        done += chunk.length;
        console.log(`  ${done}/${units.length}: ${result.stored} stored, ${result.rejected.length} rejected`);
      } catch (error) {
        failed += chunk.length;
        console.log(`  chunk of ${chunk.length} failed, still stale: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }));
  if (failed > 0) {
    console.log(`Still stale   ${failed} unit(s) after failed chunks; run stale again`);
    process.exitCode = 1;
  }
}

async function status() {
  const client = getPostgresClient();
  const segments = await store.translationSegmentCounts(LOCALE, promptVersion);
  const [jobs] = await client.sql<{ due: string; done: string; failing: string }>(
    `SELECT COUNT(*) FILTER (WHERE "completed_at" IS NULL)::text AS due,
            COUNT(*) FILTER (WHERE "completed_at" IS NOT NULL)::text AS done,
            COUNT(*) FILTER (WHERE "last_error" IS NOT NULL)::text AS failing
     FROM "translationJobs" WHERE "locale" = $1`,
    [LOCALE],
  );
  console.log(`Locale        ${LOCALE}`);
  console.log(`Prompt        ${promptVersion} (${Object.keys(context.glossary).length} approved glossary terms)`);
  console.log(`Segments      ${segments.total} stored, ${segments.current} on the current prompt`);
  console.log(`Jobs          ${jobs?.due ?? 0} due, ${jobs?.done ?? 0} completed, ${jobs?.failing ?? 0} carrying an error`);
  const now = Date.now();
  const [lanes, day, runs, creditStop] = await Promise.all([
    store.readLatestTranslationLaneRuns(INSUFFICIENT_CREDITS_ERROR),
    store.readTranslationSpendSince(now - 24 * 60 * 60 * 1000),
    store.readTranslationRunSpend({ limit: 5 }),
    store.readActiveTranslationCreditStop(INSUFFICIENT_CREDITS_ERROR),
  ]);
  if (creditStop) console.log(`Credit stop   the ${creditStop.mode} worker stopped at ${new Date(creditStop.startedAt).toISOString()} on insufficient credits and has not completed a job since; its jobs are still due`);
  console.log(`Prices        ${live.TRANSLATION_MODEL} at list price checked ${PRICES_CHECKED_ON}; estimates, not invoices`);
  for (const lane of lanes) {
    console.log(`${`Last ${lane.mode}`.padEnd(13)} ${new Date(lane.startedAt).toISOString()}: ${spendLine({ ...lane.usage, segments: lane.segmentsSent })}${lane.firstError ? `; first error: ${lane.firstError}` : ""}`);
  }
  console.log(`Last 24 hours ${spendLine(day)} across ${day.runs} worker run(s), all languages`);
  if (runs.length === 0) console.log("Runs          no per-run spend recorded yet (recorded from migration 0030 on)");
  for (const run of runs) {
    console.log(`Run           ${run.runId} ${run.locale ?? "locale not recorded"} ${new Date(run.firstSeenAt).toISOString()} to ${new Date(run.lastSeenAt).toISOString()}${run.jobs === null ? "" : `, ${run.jobs} jobs`}: ${spendLine(run)}`);
  }
}

try {
  if (command === "import") await importRun();
  else if (command === "enqueue") await enqueue();
  else if (command === "run") await runQueue();
  else if (command === "backfill") await backfill();
  else if (command === "stale") await retranslateStale();
  else await status();
} finally {
  await getPostgresClient().end();
}
