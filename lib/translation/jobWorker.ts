import "server-only";

import { getPublicDataReadAdapter } from "../data/publicData.reads";
import { applyPublicCacheLocally } from "../next/publishPublicCache";
import type { PublicationTarget } from "../next/publicationWire";
import { isPublicLocaleCode } from "../../src/i18n/localeRegistry.mjs";
import {
  createTranslationWave,
  loadTranslationContext,
  parseTranslationJobSlug,
  readTranslationRecord,
  refreshRecordTranslations,
  type RefreshOutcome,
  type TranslationRecordKind,
} from "./liveTranslation";
import { TRANSLATION_REQUEST_QUOTA, createTranslationRequestPool } from "./requestPool";
import { INSUFFICIENT_CREDITS_ERROR, isInsufficientCredits } from "./providerBalance";
import {
  MAX_TRANSLATION_JOB_ATTEMPTS,
  hasClaimableTranslationJobs,
  claimTranslationJobs,
  completeTranslationJob,
  failTranslationJob,
  releaseTranslationJob,
  acquireTranslationWorkerLease,
  recordTranslationWorkerRun,
  releaseTranslationWorkerLease,
  replaceRecordSegments,
  type TranslationJobMode,
  type TranslationJobRow,
  type TranslationWorkerRunRecord,
} from "./segmentStore";

const RUN_BUDGET_MS = 200_000;
const MIN_JOB_BUDGET_MS = 60_000;
const CLAIM_BATCH_SIZE = 8;
const REUSE_CLOCK_MARGIN_MS = 5_000;
const MODEL_LEASE = "glm-5.3-flash";
const LANES: Record<TranslationJobMode, number> = { bulk: 2, incremental: 1 };
const laneLeases = (mode: TranslationJobMode) =>
  Array.from({ length: LANES[mode] }, (_, lane) => (lane === 0 ? `${MODEL_LEASE}:${mode}` : `${MODEL_LEASE}:${mode}:${lane + 1}`));

async function acquireLane(mode: TranslationJobMode, owner: string): Promise<string | null> {
  for (const lease of laneLeases(mode)) {
    if (await acquireTranslationWorkerLease(lease, owner, RUN_BUDGET_MS + 30_000)) return lease;
  }
  return null;
}

function reusedUntilRequested<T>(load: () => Promise<T>): (requestedAt: number) => Promise<T> {
  let cached: { value: Promise<T>; loadedAt: number } | undefined;
  return (requestedAt) => {
    if (!cached || !(requestedAt < cached.loadedAt - REUSE_CLOCK_MARGIN_MS)) {
      const entry = { value: load(), loadedAt: Date.now() };
      cached = entry;
      entry.value.catch(() => {
        if (cached === entry) cached = undefined;
      });
    }
    return cached.value;
  };
}

export function translationPublicationTargets(kind: TranslationRecordKind, slug: string, locale: string): PublicationTarget[] {
  if (kind === "profile") return [{ kind: "contributor", slug }, { kind: "about" }];
  if (kind === "article") return isPublicLocaleCode(locale) ? [{ kind: "article-translation", slug, locale }] : [];
  return [{ kind, slug }];
}

export type TranslationWorkerRun = Omit<TranslationWorkerRunRecord, "id" | "startedAt"> & {
  segmentsSent: number;
  usageByRun: NonNullable<TranslationWorkerRunRecord["usageByRun"]>;
  creditsExhausted?: boolean;
  outcomes: (RefreshOutcome | { slug: string; locale: string; error: string })[];
};



function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error) ?? String(error);
  } catch {
    return String(error);
  }
}

export async function runTranslationJobs(
  apiKey: string,
  config: { mode: TranslationJobMode; jobsPerRun: number; requestConcurrency: number },
): Promise<TranslationWorkerRun> {
  const started = Date.now();
  const run: TranslationWorkerRun = {
    mode: config.mode, leaseHeld: false, durationMs: 0, claimed: 0, completed: 0, failed: 0, exhausted: 0, cachePending: 0,
    usage: { prompt: 0, completion: 0, requests: 0 }, skippedApproved: 0, firstError: null, segmentsSent: 0, usageByRun: {}, outcomes: [],
  };
  const leaseOwner = crypto.randomUUID();
  try {
    const lease = await acquireLane(config.mode, leaseOwner);
    run.leaseHeld = lease !== null;
    if (lease) {
      try {
        if (await hasClaimableTranslationJobs(config.mode)) {
          await processTranslationJobs(apiKey, config, run, started);
        }
      } finally {
        await releaseTranslationWorkerLease(lease, leaseOwner);
      }
    }
  } catch (error) {
    run.firstError ??= errorMessage(error);
    throw error;
  } finally {
    run.durationMs = Date.now() - started;
    await recordRun(leaseOwner, started, run);
  }
  return run;
}

async function recordRun(id: string, startedAt: number, run: TranslationWorkerRun): Promise<void> {
  const { outcomes: _outcomes, creditsExhausted: _creditsExhausted, ...summary } = run;
  try {
    await recordTranslationWorkerRun({ id, startedAt, ...summary });
  } catch (error) {
    console.error("[translation-worker] run:unrecorded", { ...summary, message: errorMessage(error) });
  }
}

async function processTranslationJobs(
  apiKey: string,
  config: { mode: TranslationJobMode; jobsPerRun: number; requestConcurrency: number },
  run: TranslationWorkerRun,
  started: number,
): Promise<void> {
  const stop = new AbortController();
  const signal = AbortSignal.any([AbortSignal.timeout(RUN_BUDGET_MS), stop.signal]);
  const stopForCredits = () => {
    if (!run.creditsExhausted) {
      run.creditsExhausted = true;
      run.firstError = INSUFFICIENT_CREDITS_ERROR;
      stop.abort(Object.assign(new Error(INSUFFICIENT_CREDITS_ERROR), { status: 402 }));
    }
  };
  const release = async (job: TranslationJobRow) => {
    if (await releaseTranslationJob(job)) run.claimed -= 1;
  };
  const adapter = getPublicDataReadAdapter();
  const profilesFor = reusedUntilRequested(() => adapter.getPublicContributorProfiles());
  const contexts = new Map<string, (requestedAt: number) => ReturnType<typeof loadTranslationContext>>();
  const contextFor = (job: TranslationJobRow) => {
    let load = contexts.get(job.locale);
    if (!load) {
      load = reusedUntilRequested(() => loadTranslationContext(job.locale));
      contexts.set(job.locale, load);
    }
    return load(Number(job.requested_at));
  };
  const laneQuota = Math.floor(TRANSLATION_REQUEST_QUOTA[config.mode] / LANES[config.mode]);
  const requestPool = createTranslationRequestPool(Math.min(config.requestConcurrency, laneQuota));
  const runUsage = (job: TranslationJobRow) => {
    if (!job.run_id) return undefined;
    run.usageByRun[job.run_id] ??= { prompt: 0, completion: 0, requests: 0, segments: 0 };
    return run.usageByRun[job.run_id];
  };
  const onUsageFor = (job: TranslationJobRow) => (used: { prompt: number; completion: number }) => {
    run.usage.prompt += used.prompt;
    run.usage.completion += used.completion;
    run.usage.requests += 1;
    const perRun = runUsage(job);
    if (perRun) {
      perRun.prompt += used.prompt;
      perRun.completion += used.completion;
      perRun.requests += 1;
    }
  };
  const onSentFor = (job: TranslationJobRow) => (count: number) => {
    run.segmentsSent += count;
    const perRun = runUsage(job);
    if (perRun) perRun.segments += count;
  };

  const expireLocally = (job: TranslationJobRow, targets: PublicationTarget[]) => {
    try {
      applyPublicCacheLocally({ targets, source: "manual" });
    } catch (error) {
      console.error("[translation-worker] cache:local-failed", {
        locale: job.locale, slug: job.slug, mode: job.mode, message: errorMessage(error),
      });
    }
  };

  const wave = config.mode === "bulk" ? createTranslationWave() : undefined;
  const processJob = async (job: TranslationJobRow) => {
    let stored = 0;
    try {
      signal.throwIfAborted();
      const { kind, slug } = parseTranslationJobSlug(job.slug);
      const reads: typeof adapter = { ...adapter, getPublicContributorProfiles: () => profilesFor(Number(job.requested_at)) };
      const linkFence = { readAt: Date.now(), job };
      const record = await readTranslationRecord(reads, kind, slug);
      if (!record) {
        await replaceRecordSegments(job.slug, [], linkFence);
        if (await completeTranslationJob(job)) run.completed += 1;
        return;
      }
      const outcome = await refreshRecordTranslations(
        { ...record, slug },
        await contextFor(job),
        kind,
        apiKey,
        { signal, requestPool, wave, deadline: started + RUN_BUDGET_MS, onUsage: onUsageFor(job), onSent: onSentFor(job), onStored: (count) => { stored += count; }, linkFence, generation: Number(job.requested_at) },
      );
      run.skippedApproved += outcome.skippedApproved;
      signal.throwIfAborted();
      if (outcome.deferred > 0) {
        const message = `Run deadline reached with ${outcome.deferred} ${outcome.deferred === 1 ? "segment" : "segments"} left to retry`;
        console.error("[translation-worker] job:deferred", { locale: job.locale, slug: job.slug, mode: job.mode, attempts: job.attempts, stored: outcome.stored, deferred: outcome.deferred });
        await failTranslationJob(job, message, { progressed: outcome.stored > 0 });
        run.failed += 1;
        if (outcome.stored === 0 && job.attempts >= MAX_TRANSLATION_JOB_ATTEMPTS) run.exhausted += 1;
        run.firstError ??= message;
        run.outcomes.push(outcome);
        return;
      }
      const terminalDetail = outcome.rejected.length > 0
        ? `Translation completed with ${outcome.rejected.length} rejected ${outcome.rejected.length === 1 ? "segment" : "segments"}`
        : null;
      const targets = translationPublicationTargets(kind, slug, job.locale);
      if (await completeTranslationJob(job, terminalDetail, targets)) {
        run.completed += 1;
        if (targets.length > 0) {
          run.cachePending += 1;
          expireLocally(job, targets);
        }
      }
      run.outcomes.push(outcome);
    } catch (error) {
      if (isInsufficientCredits(error) || run.creditsExhausted) {
        stopForCredits();
        console.error("[translation-worker] job:released", { locale: job.locale, slug: job.slug, mode: job.mode, reason: "insufficient-credits" });
        await release(job);
        return;
      }
      const message = errorMessage(error);
      const progressed = signal.aborted && stored > 0;
      const exhausted = !progressed && job.attempts >= MAX_TRANSLATION_JOB_ATTEMPTS;
      const tagged = error && typeof error === "object" ? error as { code?: unknown; status?: unknown } : {};
      console.error("[translation-worker] job:failed", {
        locale: job.locale, slug: job.slug, mode: job.mode, attempts: job.attempts, exhausted, message,
        ...(typeof tagged.code === "string" ? { code: tagged.code } : {}),
        ...(typeof tagged.status === "number" ? { status: tagged.status } : {}),
      });
      await failTranslationJob(job, message, { progressed });
      run.failed += 1;
      if (exhausted) run.exhausted += 1;
      run.firstError ??= message;
      run.outcomes.push({ slug: job.slug, locale: job.locale, error: message });
    }
  };

  const workers = await Promise.allSettled(Array.from({ length: config.jobsPerRun }, async () => {
    while (!signal.aborted && Date.now() - started < RUN_BUDGET_MS - MIN_JOB_BUDGET_MS) {
      const jobs = await claimTranslationJobs(CLAIM_BATCH_SIZE, config.mode);
      if (jobs.length === 0) break;
      for (const job of jobs) {
        if (signal.aborted || Date.now() - started >= RUN_BUDGET_MS - MIN_JOB_BUDGET_MS) {
          for (const pending of jobs.slice(jobs.indexOf(job))) {
            if (run.creditsExhausted) await releaseTranslationJob(pending);
            else await failTranslationJob(pending, "Released before processing: run budget exhausted", { progressed: true });
          }
          return;
        }
        run.claimed += 1;
        await processJob(job);
      }
    }
  }));
  const failure = workers.find((worker) => worker.status === "rejected");
  if (failure?.status === "rejected") throw failure.reason;
}
