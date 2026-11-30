import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { getPublicDataReadAdapter } from "../../lib/data/publicData.reads";
import { getPostgresClient } from "../../lib/postgres/runtime/backend";
import { glossaryLocales, markRetranslationRequested } from "../../lib/translation/glossary";
import * as live from "../../lib/translation/liveTranslation";
import * as store from "../../lib/translation/segmentStore";
import { staleRecordsMentioning } from "../../lib/translation/glossaryImpact";
import { applyReapply, describeReapplyScope, machineDemand, planReapply, type ReapplyScope } from "../../lib/translation/reapply";
import { readSegmentCurrency } from "../../lib/translation/segmentCurrency";
import { readLockedPages } from "../../lib/translation/pageReviewStore";
import { unsettledStampLocales } from "../../lib/translation/segmentStampGuard";
import { CORPORA } from "./corpora.mjs";
import type { WorkUnit } from "./engine.mjs";
import { authorizeProductionWrite, createProductionWriteCommand } from "../lib/production-write-command.mjs";
import { guardTarget } from "../postgres/targetGuard";
import { extractSegments, buildWorkUnits, type Segment } from "./segment-manifest.mjs";
import { isBlocking, validateSegment } from "./validate.mjs";
import { resolveLocale } from "./locales.mjs";
import { buildCoverageInventory } from "../../lib/translation/translationCoverage";
import { approvedParagraphHashes } from "./approved-paragraphs";
import { costUsd, formatTokens, formatUsd, PRICES_CHECKED_ON } from "./model-pricing.mjs";
import { INSUFFICIENT_CREDITS_ERROR, isInsufficientCredits } from "../../lib/translation/providerBalance";
import { checkQueueSpend, checkSpend, estimateSpend, readTokensPerSegment } from "../../lib/translation/translationSpend";
import type { LockedPagesRule } from "../../lib/translation/segmentDemand";
import { termApplies } from "./glossary-use.mjs";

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
    reapply: { type: "boolean", default: false },
    "retry-failed": { type: "boolean", default: false },
    "include-locked": { type: "boolean", default: false },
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
    (each row is revalidated first; rows approved by a person or changed after the checkpoint are skipped)
  enqueue (--all|--slug=<a,b>) [--kind=<article|effect|report|library|replication|profile>]
  enqueue --all --bulk [--confirm-drafts=<n>] (every kind, for the editor's bulk worker)
  enqueue --term=<term> (records whose stale segments mention the term; repeat --term)
  enqueue --retry-failed --locale=<code> (pages whose job exhausted its attempts or finished with
    rejected segments: failed bulk jobs as one new bulk run, failed incremental jobs requeued in their
    own lane; only missing or stale segments go to the model; its own write phrase is
    --confirm-write=live-mirror-retry-failed)
  enqueue --reapply (--slug=<a> --kind=<kind> | --all --kind=<kind> | --all --bulk) [--include-locked]
    (forced: marks every machine segment in scope stale first; human-approved text is untouched
     and never sent to the model; locked pages are skipped unless --include-locked;
     its own write phrase is --confirm-write=live-mirror-reapply)
  Plain enqueue retranslates only missing or stale segments; --reapply retranslates all of them.
    --all and --reapply print a cost estimate and the provider balance, and refuse to queue
    when the balance is below the estimate or unreadable unless --allow-low-balance is given
  run [--limit=<n>]
  backfill [--kind=<article|effect|report|library|replication>] (default: every kind)
  stale [--term=<term>] (repeat --term to select multiple terms)
  status
Options: [--locale=<code>] [--target=<postgres-url>] [--allow-remote] [--dry-run]
Set TARGET_POSTGRES_URL instead of --target. Every command reports only by default.
A write needs DATA_BACKEND=postgres, --write, --confirm-write=live-mirror-<command> (live-mirror-reapply for enqueue --reapply),
and --expected-deployment=<host/database>; status never writes.
Follow docs/operations/data-credentials.md for the Postgres write ceremony.`);
}
if (values.reapply && command !== "enqueue") throw new Error("--reapply is an enqueue option: live-mirror.ts enqueue --reapply ...");
if (values["retry-failed"] && command !== "enqueue") throw new Error("--retry-failed is an enqueue option: live-mirror.ts enqueue --retry-failed ...");
if (values["retry-failed"] && values.reapply) throw new Error("Pass --retry-failed or --reapply, not both.");
if (values["retry-failed"] && !process.argv.slice(2).some((arg) => arg === "--locale" || arg.startsWith("--locale="))) {
  throw new Error("--retry-failed needs an explicit --locale=<code>; it never defaults to zh-Hans.");
}
const writeCommand = createProductionWriteCommand({
  operation: values.reapply ? "live-mirror-reapply" : values["retry-failed"] ? "live-mirror-retry-failed" : `live-mirror-${command}`,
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
  const markupByHash = new Map<string, boolean>(segments.map((segment: Segment) => [segment.hash, segment.markup]));
  const locale = resolveLocale(LOCALE);
  const runTime = (await stat(checkpointPath)).mtimeMs;

  const rows = new Map<string, { target: string }>();
  let rejected = 0;
  let unknown = 0;
  let invalid = 0;
  for (const line of (await readFile(checkpointPath, "utf8")).split("\n")) {
    if (!line.trim()) continue;
    const entry = JSON.parse(line) as { hash: string; target: string; defects?: string[] };
    if (!entry.target || isBlocking(entry.defects ?? [])) {
      rejected += 1;
      continue;
    }
    const source = sourceByHash.get(entry.hash);
    if (source === undefined) {
      unknown += 1;
      continue;
    }
    if (isBlocking(validateSegment({ source, target: entry.target, locale, markup: markupByHash.get(entry.hash) ?? false }).defects)) {
      invalid += 1;
      continue;
    }
    rows.set(entry.hash, { target: entry.target });
  }

  const hashes = [...rows.keys()];
  const approved = await approvedParagraphHashes(LOCALE, await buildCoverageInventory(getPublicDataReadAdapter()));
  const changed = await getPostgresClient().sql<{ hash: string; changed_at: string }>(
    `SELECT s."hash", GREATEST(s."created_at", COALESCE(h."latest", 0)) AS "changed_at"
       FROM "translationSegments" s
       LEFT JOIN (SELECT "hash", MAX("created_at") AS "latest" FROM "translationSegmentHistory"
                   WHERE "locale" = $1 AND "hash" = ANY($2::text[]) GROUP BY "hash") h ON h."hash" = s."hash"
      WHERE s."locale" = $1 AND s."hash" = ANY($2::text[])`,
    [LOCALE, hashes],
  );
  const newer = new Set(changed.filter((row) => Number(row.changed_at) > runTime).map((row) => row.hash));
  let heldApproved = 0;
  let heldNewer = 0;
  for (const hash of hashes) {
    if (approved.has(hash)) {
      heldApproved += 1;
      rows.delete(hash);
    } else if (newer.has(hash)) {
      heldNewer += 1;
      rows.delete(hash);
    }
  }

  console.log(`Run           ${runDir} (checkpoint written ${new Date(runTime).toISOString()})`);
  console.log(`Checkpoint    ${rows.size} usable, ${rejected} rejected, ${unknown} without a source segment`);
  console.log(`Revalidated   ${invalid} skipped: they fail a blocking check today, such as the date check`);
  console.log(`Held          ${heldApproved} approved by a person, ${heldNewer} whose stored text changed after the checkpoint`);
  console.log(`Prompt        ${promptVersion} (language digest; each imported row also gets its own segment stamp)`);
  if (!write) {
    printWriteHint("import");
    return;
  }

  const batch = [...rows].map(([hash, { target }]) => {
    const source = sourceByHash.get(hash)!;
    const stamp = context.stamper.stamp(source);
    return {
      locale: LOCALE,
      hash,
      source,
      target,
      model: live.TRANSLATION_MODEL,
      prompt_version: promptVersion,
      segment_version: stamp.version,
      glossary_terms: stamp.terms,
    };
  });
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

function describeCreditStop(stop: store.TranslationCreditStop): string {
  if (stop.source === "check") return `a model check of ${stop.locale} stopped (start it again for the same scope to resume)`;
  if (stop.source === "operator") return "the operator run loop (live-mirror run) stopped and no incremental job has completed since; its jobs are still due";
  return `the ${stop.mode} worker stopped and has not completed a job since; its jobs are still due`;
}

async function checkSpendBeforeQueue(
  kinds: readonly live.TranslationRecordKind[],
  slugs: readonly string[],
  lockedPages: LockedPagesRule,
  forced = false,
  planned?: number,
  enforce = true,
): Promise<void> {
  const spend = { model: live.TRANSLATION_MODEL, apiKey: process.env.OPENROUTER_API_KEY, allowLowBalance: values["allow-low-balance"] };
  const check = planned === undefined
    ? await checkQueueSpend({ ...spend, reads: getPublicDataReadAdapter(), context, kinds, slugs, lockedPages, forced })
    : await checkSpend({ ...spend, demand: { machine: planned, due: planned, countedFrom: "re-apply plan" } });
  const { estimate, everything, balance, decision } = check;
  const perSegment = estimate.perSegment;
  console.log(`Segments      ${check.uniqueSegments} machine segment(s) in scope, ${estimate.segments} ${forced ? "to retranslate (forced)" : "missing or stale"}; approved paragraphs${lockedPages === "skip" ? " and locked pages" : ""} not counted (counted from the ${check.countedFrom})`);
  console.log(`Per segment   ${Math.round(perSegment.prompt)} prompt + ${Math.round(perSegment.completion)} completion tokens (${perSegment.source === "measured" ? `measured over ${perSegment.segments} segments in the last 7 days` : "recorded default; no recent worker measurement"})`);
  console.log(`Estimate      ${spendLine(estimate)} (list prices checked ${PRICES_CHECKED_ON})`);
  if (!forced) console.log(`If forced     ${spendLine(everything)} to retranslate every machine segment in scope`);
  if (!balance) console.log("Balance       not read (OPENROUTER_API_KEY is not set)");
  else {
    for (const reading of balance.readings) console.log(`Balance       ${formatUsd(reading.remainingUsd)} remaining (${reading.source})`);
    for (const reason of balance.unavailable) console.log(`Balance       not available: ${reason}`);
  }
  if (!enforce) return;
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
  await checkSpendBeforeQueue(live.TRANSLATION_RECORD_KINDS, slugs, "skip");
  if (!write) {
    printWriteHint("queue the main translation");
    return;
  }
  const runId = randomUUID();
  await store.enqueueTranslationJobs([LOCALE], slugs, { run: { id: runId, mode: "bulk" } });
  await markRetranslationRequested(LOCALE, undefined, requestedThrough);
  console.log(`Run           ${runId}`);
}

function reapplyScope(): ReapplyScope {
  if (values.all && values.bulk) return { kind: "all" };
  const kind = requireKind(values.kind);
  if (values.all) return { kind: "kind", recordKind: kind };
  const slugs = (values.slug ?? "").split(",").map((slug) => slug.trim()).filter(Boolean);
  if (slugs.length !== 1) throw new Error("enqueue --reapply needs one --slug=<slug> with --kind, --all with --kind, or --all --bulk");
  return { kind: "record", recordKind: kind, slug: slugs[0] };
}

async function enqueueReapply() {
  const scope = reapplyScope();
  const plan = await planReapply(getPublicDataReadAdapter(), LOCALE, scope, { includeLocked: values["include-locked"] });
  console.log(`Re-apply      ${describeReapplyScope(scope)} for ${LOCALE}: ${plan.records.length} record(s), ${plan.hashes.length} segment hash(es)`);
  console.log(`Locked pages  ${plan.includeLocked ? "included; their human-approved paragraphs are still never sent to the model" : `${plan.skippedLocked.length} skipped, ${plan.heldForLocked} segment hash(es) they show left unmarked (pass --include-locked to refresh their machine layer)`}`);
  await checkSpendBeforeQueue(scope.kind === "all" ? live.TRANSLATION_RECORD_KINDS : [scope.recordKind], plan.records, plan.includeLocked ? "include" : "skip", true, new Set(plan.hashes).size);
  if (!write) {
    printWriteHint("mark them stale and queue them for the editor's bulk worker", " Human-approved text is never changed.");
    return;
  }
  const outcome = await applyReapply(LOCALE, plan);
  console.log(`Marked        ${outcome.segments} stored segment(s) stale`);
  console.log(`Run           ${outcome.runId ?? "none"} (${outcome.pages} record(s) queued, ${outcome.skippedLocked} locked skipped)`);
}

async function enqueueTerms(terms: string[]) {
  const stale = await staleRecordsMentioning(context, terms, async () =>
    (await live.recordsMentioning(getPublicDataReadAdapter(), terms, context.uses, context.kinds)).map((record) => live.translationJobSlug(record.kind, record.slug)));
  console.log(`Mentions      ${stale.segments} stale segment(s) mention ${terms.map((term) => JSON.stringify(term)).join(", ")}`);
  console.log(`Records       ${stale.records.length}${stale.rescanned ? " (record links are not populated yet; found by rescanning public records)" : ""}`);
  if (!write) {
    printWriteHint("queue them for the editor's bulk worker");
    return;
  }
  if (stale.records.length === 0) return;
  const runId = randomUUID();
  await store.enqueueTranslationJobs([LOCALE], stale.records, { run: { id: runId, mode: "bulk" } });
  await markRetranslationRequested(LOCALE, terms, Date.now());
  console.log(`Run           ${runId}`);
}

const INCREMENTAL_RETRY_DEFER_MS = 60 * 60 * 1000;

async function enqueueRetryFailed() {
  const failed = await store.readFailedTranslationJobs(LOCALE);
  const tally = new Map<string, number>();
  for (const job of failed) tally.set(`${job.mode} ${job.state}`, (tally.get(`${job.mode} ${job.state}`) ?? 0) + 1);
  for (const [key, count] of [...tally].sort()) console.log(`Failed        ${count} ${key} job(s)`);
  const plan = store.planFailedJobRequeue(failed);
  const slugs = [...plan.bulk, ...plan.incremental];
  console.log(`Retry         ${slugs.length} page(s) for ${LOCALE}: ${plan.bulk.length} as one bulk run, ${plan.incremental.length} incremental job(s) requeued in their lane`);
  if (plan.deferIncremental.length + plan.clearIncremental.length > 0) {
    console.log(`Incremental   ${plan.deferIncremental.length} exhausted job(s) on bulk-queued pages reset to run after ${INCREMENTAL_RETRY_DEFER_MS / 60_000} minutes; ${plan.clearIncremental.length} rejected job(s) on bulk-queued pages handed to the bulk run`);
  }
  if (slugs.length === 0) return;
  await checkSpendBeforeQueue(live.TRANSLATION_RECORD_KINDS, slugs, "skip");
  if (!write) {
    printWriteHint("queue them for the editor's workers", " Stored and human-approved text is not changed.");
    return;
  }
  const runId = randomUUID();
  const outcome = await store.requeueFailedTranslationJobs(LOCALE, failed, { runId, deferIncrementalMs: INCREMENTAL_RETRY_DEFER_MS });
  console.log(`Run           ${runId} (${outcome.bulk} bulk page(s) queued, ${outcome.incremental} incremental job(s) requeued, ${outcome.deferred} deferred, ${outcome.cleared} handed to the bulk run, ${outcome.skipped} skipped as locked or running)`);
}

async function enqueue() {
  if (values.reapply) {
    await enqueueReapply();
    return;
  }
  if (values["retry-failed"]) {
    await enqueueRetryFailed();
    return;
  }
  const terms = values.term.map((term) => term.trim()).filter(Boolean);
  if (terms.length > 0) {
    await enqueueTerms(terms);
    return;
  }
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
  if (values.all) await checkSpendBeforeQueue([kind], slugs, "missing-only");
  else if (!write) await checkSpendBeforeQueue([kind], slugs, "missing-only", false, undefined, false);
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
  const startedAt = Date.now();
  const tally = { completed: 0, failed: 0, skippedApproved: 0, segmentsSent: 0, firstError: null as string | null, usage: { prompt: 0, completion: 0, requests: 0 } };
  const onUsage = (used: { prompt: number; completion: number }) => {
    tally.usage.prompt += used.prompt;
    tally.usage.completion += used.completion;
    tally.usage.requests += 1;
  };
  const onSent = (count: number) => { tally.segmentsSent += count; };
  while (processed < limit && !creditStop) {
    const jobs = await store.claimTranslationJobs(Math.min(3, limit - processed), "incremental", LOCALE);
    if (jobs.length === 0) break;
    for (const [index, job] of jobs.entries()) {
      processed += 1;
      try {
        const { kind, slug } = live.parseTranslationJobSlug(job.slug);
        const linkFence = { readAt: Date.now(), job };
        const record = await live.readTranslationRecord(reads, kind, slug);
        if (!record) {
          await store.replaceRecordSegments(job.slug, [], linkFence);
          const completed = await store.completeTranslationJob(job);
          console.log(`  ${job.slug}: ${completed ? "not public, cleared" : "superseded lease, left pending"}`);
          continue;
        }
        const outcome = await live.refreshRecordTranslations({ ...record, slug }, await live.loadTranslationContext(job.locale), kind, apiKey, { linkFence, onUsage, onSent });
        tally.skippedApproved += outcome.skippedApproved;
        if (outcome.rejected.length > 0) {
          const defects = [...new Set(outcome.rejected.flatMap((entry) => entry.defects))].join(", ");
          await store.failTranslationJob(job, `Rejected ${outcome.rejected.length} translation unit(s): ${defects}`);
          tally.failed += 1;
        } else {
          await store.completeTranslationJob(job);
          tally.completed += 1;
        }
        console.log(
          `  ${job.slug}: ${outcome.segments} segments, ${outcome.requested} requested, ${outcome.skippedApproved} human-approved skipped${outcome.locked ? " (page locked)" : ""}, ${outcome.stored} stored, ${outcome.rejected.length} rejected, ${outcome.usage.requests} requests`,
        );
      } catch (error) {
        if (isInsufficientCredits(error)) {
          creditStop = true;
          tally.firstError = INSUFFICIENT_CREDITS_ERROR;
          processed -= 1;
          for (const pending of jobs.slice(index)) {
            const released = await store.releaseTranslationJob(pending);
            console.log(`  ${pending.slug}: ${released ? "released untouched, no attempt used" : "lease moved on, left as it is"}; the provider reports insufficient credits`);
          }
          break;
        }
        const message = error instanceof Error ? error.message : String(error);
        await store.failTranslationJob(job, message);
        tally.failed += 1;
        tally.firstError ??= message;
        console.log(`  ${job.slug}: failed: ${message}`);
      }
    }
  }
  if (processed > 0 || creditStop) {
    await store.recordTranslationWorkerRun({
      id: randomUUID(), mode: "operator", leaseHeld: false, startedAt, durationMs: Date.now() - startedAt,
      claimed: processed, completed: tally.completed, failed: tally.failed, exhausted: 0, cachePending: 0,
      usage: tally.usage, skippedApproved: tally.skippedApproved, firstError: tally.firstError, segmentsSent: tally.segmentsSent,
    });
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
  const demand = await machineDemand(reads, LOCALE);
  const pending = [...unitsByHash.values()].filter((unit) => missing.has(unit.hash) && demand.needed.has(unit.hash));
  console.log(`Records       ${records} across ${kinds.join(", ")}`);
  console.log(`Units         ${unitsByHash.size} unique, ${pending.length} missing and needed`);
  console.log(`Held          ${demand.humanOnly} shown only as human-approved wording, ${demand.lockedOnly} used only on locked pages; not sent`);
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
    const mentioning = (await store.scanSegmentsMentioning(LOCALE, terms))
      .filter((row) => terms.some((term) => termApplies(row.source, term, context.uses[term], context.kinds[term])));
    console.log(`Matched rows  ${mentioning.length} mentioning ${terms.map((term) => JSON.stringify(term)).join(", ")}`);
    if (mentioning.length === 0) return;
    if (!write) {
      printWriteHint("mark matched rows stale (forced) and retranslate", " Rows whose own stamp is stale are retranslated too.");
      return;
    }
    const marked = await store.markSegmentsForReapply(LOCALE, mentioning.map((row) => row.hash));
    console.log(`Forced        ${marked} marked stale`);
  }
  const demand = await machineDemand(getPublicDataReadAdapter(), LOCALE);
  const staleHashes = (await readSegmentCurrency(context)).staleHashes;
  const hashes = staleHashes.filter((hash) => demand.needed.has(hash));
  console.log(`Stale rows    ${staleHashes.length} (segment stamp differs from the glossary rows its English uses today)`);
  console.log(`Held          ${staleHashes.length - hashes.length} shown only as human-approved wording, used only on locked pages, or no longer public; not sent`);
  if (hashes.length === 0) return;
  console.log(`Estimate      ${spendLine(estimateSpend(live.TRANSLATION_MODEL, hashes.length, await readTokensPerSegment()))} for ${hashes.length} stale row(s) (list prices checked ${PRICES_CHECKED_ON})`);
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
  const segments = await readSegmentCurrency(context);
  const [jobs] = await client.sql<{ due: string; done: string; failing: string }>(
    `SELECT COUNT(*) FILTER (WHERE "completed_at" IS NULL)::text AS due,
            COUNT(*) FILTER (WHERE "completed_at" IS NOT NULL)::text AS done,
            COUNT(*) FILTER (WHERE "last_error" IS NOT NULL)::text AS failing
     FROM "translationJobs" WHERE "locale" = $1`,
    [LOCALE],
  );
  console.log(`Locale        ${LOCALE}`);
  console.log(`Prompt        ${promptVersion} (language digest, ${Object.keys(context.glossary).length} approved glossary terms)`);
  console.log(`Segments      ${segments.total} stored, ${segments.current} current, ${segments.stale} stale`);
  console.log(`Stamps        ${segments.stamped} carry a segment stamp; ${segments.legacyCurrent} are current only under the language digest and await backfill-segment-stamps`);
  const refused = (await unsettledStampLocales(null, [LOCALE])).length > 0;
  console.log(`Approvals     ${refused ? "refused until translate:segment-stamps stamps the unstamped current rows (storage upgrade in progress)" : "open"}; pages ${(await store.localeSegmentsLinked(LOCALE)) ? "come from the record links (backfill recorded)" : "are found by rescanning public records (no complete backfill recorded)"}`);
  console.log(`Jobs          ${jobs?.due ?? 0} due, ${jobs?.done ?? 0} completed, ${jobs?.failing ?? 0} carrying an error`);
  const locked = await readLockedPages(LOCALE);
  console.log(`Locked pages  ${locked.length}${locked.length ? ` (${[...new Set(locked.map((page) => page.kind))].map((kind) => `${locked.filter((page) => page.kind === kind).length} ${kind}`).join(", ")})` : ""}`);
  for (const run of await store.readLatestTranslationWorkerRuns()) {
    console.log(`Last ${run.mode.padEnd(8)} ${new Date(run.startedAt).toISOString()}: ${run.completed} completed, ${run.usage.requests} model request(s), ${run.skippedApproved} human-approved segment(s) skipped`);
  }
  const now = Date.now();
  const [lanes, day, runs, creditStop] = await Promise.all([
    store.readLatestTranslationLaneRuns(INSUFFICIENT_CREDITS_ERROR),
    store.readTranslationSpendSince(now - 24 * 60 * 60 * 1000),
    store.readTranslationRunSpend({ limit: 5 }),
    store.readActiveTranslationCreditStop(INSUFFICIENT_CREDITS_ERROR),
  ]);
  if (creditStop) console.log(`Credit stop   ${describeCreditStop(creditStop)} at ${new Date(creditStop.at).toISOString()} on insufficient credits`);
  console.log(`Prices        ${live.TRANSLATION_MODEL} at list price checked ${PRICES_CHECKED_ON}; estimates, not invoices`);
  for (const lane of lanes) {
    console.log(`${`Spend ${lane.mode}`.padEnd(13)} ${new Date(lane.startedAt).toISOString()}: ${spendLine({ ...lane.usage, segments: lane.segmentsSent })}${lane.firstError ? `; first error: ${lane.firstError}` : ""}`);
  }
  console.log(`Last 24 hours ${spendLine(day)} across ${day.runs} worker run(s), all languages`);
  if (runs.length === 0) console.log("Runs          no per-run spend recorded yet (recorded from migration 0034 on)");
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
