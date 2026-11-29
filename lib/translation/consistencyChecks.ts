import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { assertDataWritesNotFrozen } from "../runtime/dataWriteFreeze";
import { resolveLocale } from "../../scripts/translation/locales.mjs";
import { estimateModelCost, type CostEstimate } from "./checkEstimate";
import { FLUENCY_MODEL, runFluencyReview } from "./fluencyReview";
import { FLUENCY_CHUNK_CHARS, MAX_FLUENCY_CHUNKS } from "./fluencyReviewPrompt";
import {
  readTranslationRecord,
  segmentsOf,
  translationJobSlug,
  TRANSLATION_MODEL,
  TRANSLATION_RECORD_KINDS,
  type TranslationRecordKind,
} from "./liveTranslation";
import { humanCoveredHashes, readApprovedNarratives } from "./narrativeOverlay";
import { readLockedPages } from "./pageReviewStore";
import { narrativePageHref, narrativeSegmentHref } from "./reviewInboxTypes";
import { storedTargetRevision } from "./reviewInboxFindings";
import { readReviewEntries, TranslationReviewError } from "./reviewStore";
import { narrativeOverlayApplies, type ReviewSnapshot } from "./reviewTypes";
import { approvedNarrativeDecisions, narrativeIdentity } from "./narrativeIdentity";
import {
  enqueueTranslationJobs,
  markSegmentsForReapply,
  readRecordsOfSegments,
  readTranslationCoverageRows,
  acquireTranslationWorkerLease,
  releaseTranslationWorkerLease,
} from "./segmentStore";
import { readStyleGuideSnapshot, STYLE_GUIDE_SOURCE_ID } from "./styleGuideTypes";
import {
  checkApplies,
  effectiveStyleChecks,
  STYLE_CHECK_LOGIC_REVISION,
  type StyleCheck,
} from "./styleChecks";
import { evaluateStyleCheck } from "./styleCheckRules";
import { getCoverageInventory, type CoverageInventory } from "./translationCoverage";

import type {
  CheckFindingView,
  CheckGroup,
  CheckLayer,
  CheckRule,
  CheckRun,
  CheckRunKind,
  CheckRunStatus,
  CheckRunTrigger,
  CheckScope,
  FindingRecord,
  ApplyEstimate,
  ApplyOutcome,
  ModelCheckEstimate,
} from "./consistencyCheckTypes";
export type { CheckFindingView, CheckGroup, CheckRun, CheckRunKind, CheckScope } from "./consistencyCheckTypes";

import { CHECK_FINDINGS_PAGE_SIZE, CHECK_SELECTION_MAX } from "./consistencyCheckTypes";
const MACHINE_BATCH = 1000;
const APPROVED_BATCH = 25;
const RECORDS_KEPT = 50;
const SAMPLE_SIZE = 3;
const RUN_BUDGET_MS = 200_000;
const MODEL_PAGE_BUDGET_MS = 75_000;
const LEASE = "consistency-checks";
const RUN_HISTORY = 10;

const sha = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

export function ruleDigest(check: StyleCheck): string {
  return sha(JSON.stringify([check.kind, STYLE_CHECK_LOGIC_REVISION[check.kind], check.words ?? [], check.source ?? [], check.kinds ?? []])).slice(0, 16);
}

export function findingKey(ruleId: string, digest: string, paragraph: string, targetDigest: string): string {
  return sha(JSON.stringify([ruleId, digest, paragraph, targetDigest])).slice(0, 40);
}

export function checkRulesOf(locale: string, document: { checks?: StyleCheck[] } | null): { checks: StyleCheck[]; rules: CheckRule[]; digest: string } {
  const checks = effectiveStyleChecks(locale, document);
  const rules = checks.filter((check) => !check.off).map((check) => ({ ...check, digest: ruleDigest(check) }));
  return { checks, rules, digest: sha(JSON.stringify(rules.map((rule) => [rule.id, rule.digest]))).slice(0, 16) };
}

export async function loadCheckRules(locale: string) {
  const rows = await getPostgresClient().sql<{ approved: ReviewSnapshot | null }>(
    'SELECT "approved" FROM "translationReviewEntries" WHERE "locale" = $1 AND "scope" = \'style-guide\' AND "source_id" = $2',
    [locale, STYLE_GUIDE_SOURCE_ID],
  );
  return checkRulesOf(locale, readStyleGuideSnapshot(rows[0]?.approved?.target));
}

type RunRow = {
  id: string; locale: string; check_kind: CheckRunKind; scope: CheckScope; trigger: CheckRunTrigger; status: CheckRunStatus;
  rules: CheckRule[]; rules_digest: string; cursor: string | null; total: number; processed: number; checked: number; found: number;
  estimate: CostEstimate | null; usage: CheckRun["usage"]; requested_by: string; requested_at: string; started_at: string | null;
  updated_at: string; finished_at: string | null; cancelled_by: string | null; error: string | null;
};

const num = (value: string | number | null) => (value === null ? null : Number(value));

function runOf(row: RunRow): CheckRun {
  return {
    id: row.id, locale: row.locale, check: row.check_kind, scope: row.scope, trigger: row.trigger, status: row.status,
    rulesDigest: row.rules_digest, rules: Array.isArray(row.rules) ? row.rules.length : 0,
    total: row.total, processed: row.processed, checked: row.checked, found: row.found,
    estimate: row.estimate, usage: row.usage, requestedBy: row.requested_by, requestedAt: Number(row.requested_at),
    startedAt: num(row.started_at), updatedAt: Number(row.updated_at), finishedAt: num(row.finished_at),
    cancelledBy: row.cancelled_by, error: row.error,
  };
}

export function describeCheckScope(scope: CheckScope): string {
  if (scope.kind === "record") return `${scope.recordKind} ${scope.slug}`;
  if (scope.kind === "kind") return `every ${scope.recordKind}`;
  return "every kind of page";
}

function sameScope(a: CheckScope, b: CheckScope): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export async function readCheckRuns(locale: string): Promise<CheckRun[]> {
  const rows = await getPostgresClient().sql<RunRow>(
    'SELECT * FROM "translationCheckRuns" WHERE "locale" = $1 ORDER BY "requested_at" DESC LIMIT $2',
    [locale, RUN_HISTORY],
  );
  return rows.map(runOf);
}

export async function readCheckRun(locale: string, id: string): Promise<CheckRun | null> {
  const rows = await getPostgresClient().sql<RunRow>('SELECT * FROM "translationCheckRuns" WHERE "locale" = $1 AND "id" = $2', [locale, id]);
  return rows[0] ? runOf(rows[0]) : null;
}

export type QueueCheckRun = {
  locale: string;
  check: CheckRunKind;
  scope: CheckScope;
  trigger: CheckRunTrigger;
  actor: string;
  estimate?: CostEstimate & { digest: string };
};

export async function queueCheckRun(input: QueueCheckRun): Promise<CheckRun> {
  assertDataWritesNotFrozen("queueCheckRun");
  resolveLocale(input.locale);
  const { rules, digest } = await loadCheckRules(input.locale);
  if (input.check === "mechanical" && rules.length === 0)
    throw new TranslationReviewError("No mechanical check is switched on for this language. Add or switch one on in the style guide first.", 409, "CHECK_NO_RULES");
  const id = randomUUID();
  const now = Date.now();
  return getPostgresClient().sqlTransaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`translation-check-runs:${input.locale}`]);
    const active = (await tx.query<RunRow>(
      `SELECT * FROM "translationCheckRuns" WHERE "locale" = $1 AND "status" IN ('queued', 'running') FOR UPDATE`, [input.locale],
    )).rows;
    if (input.check === "model" && active.some((run) => run.check_kind === "model"))
      throw new TranslationReviewError("A model check is already running for this language. Cancel it or wait for it to finish.", 409, "CHECK_MODEL_RUNNING");
    const superseded = active.filter((run) => run.check_kind === "mechanical" && input.check === "mechanical"
      && (input.scope.kind === "all" || sameScope(run.scope, input.scope)));
    if (superseded.length) {
      await tx.query(
        `UPDATE "translationCheckRuns" SET "status" = 'cancelled', "cancelled_by" = 'superseded', "finished_at" = $2, "updated_at" = $2 WHERE "id" = ANY($1::text[])`,
        [superseded.map((run) => run.id), now],
      );
    }
    const inserted = await tx.query<RunRow>(
      `INSERT INTO "translationCheckRuns" ("id", "locale", "check_kind", "scope", "trigger", "status", "rules", "rules_digest", "estimate", "requested_by", "requested_at", "updated_at")
       VALUES ($1, $2, $3, $4::jsonb, $5, 'queued', $6::jsonb, $7, $8::jsonb, $9, $10, $10) RETURNING *`,
      [id, input.locale, input.check, JSON.stringify(input.scope), input.trigger, JSON.stringify(input.check === "mechanical" ? rules : []), input.check === "mechanical" ? digest : "model",
        input.estimate ? JSON.stringify(input.estimate) : null, input.actor, now],
    );
    return runOf(inserted.rows[0]);
  });
}

export async function cancelCheckRun(locale: string, id: string, actor: string): Promise<CheckRun> {
  assertDataWritesNotFrozen("cancelCheckRun");
  const now = Date.now();
  const rows = await getPostgresClient().sql<RunRow>(
    `UPDATE "translationCheckRuns" SET "status" = 'cancelled', "cancelled_by" = $3, "finished_at" = $4, "updated_at" = $4
     WHERE "locale" = $1 AND "id" = $2 AND "status" IN ('queued', 'running') RETURNING *`,
    [locale, id, actor, now],
  );
  if (rows[0]) return runOf(rows[0]);
  const existing = await readCheckRun(locale, id);
  if (!existing) throw new TranslationReviewError("That check run does not exist.", 404, "CHECK_RUN_MISSING");
  return existing;
}

function inScope(record: FindingRecord, scope: CheckScope): boolean {
  if (scope.kind === "all") return true;
  if (scope.kind === "kind") return record.kind === scope.recordKind;
  return record.kind === scope.recordKind && record.slug === scope.slug;
}

const recordKey = (record: FindingRecord) => translationJobSlug(record.kind, record.slug);

function recordOfContext(context: string): FindingRecord | null {
  try {
    const value = JSON.parse(context) as { kind?: unknown; slug?: unknown };
    return (TRANSLATION_RECORD_KINDS as readonly unknown[]).includes(value.kind) && typeof value.slug === "string"
      ? { kind: value.kind as TranslationRecordKind, slug: value.slug }
      : null;
  } catch {
    return null;
  }
}

type ApprovedView = { id: string; hash: string; source: string; target: string };
type ApprovedPage = { record: FindingRecord; key: string; views: ApprovedView[] };
type HashUse = { source: string; records: FindingRecord[] };
type WorkList = { hashes: string[]; uses: Map<string, HashUse>; covered: Map<string, Set<string>>; approved: ApprovedPage[] };

async function buildWorkList(reads: PublicDataReadAdapter, locale: string, scope: CheckScope, inventory: CoverageInventory): Promise<WorkList> {
  const uses = new Map<string, HashUse>();
  const present = new Set<string>();
  for (const record of inventory.records) {
    const where = { kind: record.kind, slug: record.slug };
    if (!inScope(where, scope)) continue;
    present.add(recordKey(where));
    for (const unit of record.units) {
      const use = uses.get(unit.hash) ?? { source: unit.source, records: [] };
      if (!use.records.some((other) => other.kind === where.kind && other.slug === where.slug)) use.records.push(where);
      uses.set(unit.hash, use);
    }
  }
  const byRecord = new Map<string, { record: FindingRecord; approvals: Map<string, ReviewSnapshot> }>();
  for (const entry of await readReviewEntries(locale, "narrative")) {
    if (!entry.approved) continue;
    const record = recordOfContext(entry.approved.context);
    if (!record || !present.has(recordKey(record))) continue;
    const group = byRecord.get(recordKey(record)) ?? { record, approvals: new Map() };
    group.approvals.set(entry.sourceId, entry.approved);
    byRecord.set(recordKey(record), group);
  }
  const covered = new Map<string, Set<string>>();
  const approved: ApprovedPage[] = [];
  for (const [key, { record, approvals }] of [...byRecord].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const source = await readTranslationRecord(reads, record.kind, record.slug);
    if (!source) continue;
    const segments = segmentsOf({ ...(source as Record<string, unknown>), slug: record.slug }, record.kind);
    covered.set(key, humanCoveredHashes(record.kind, segments, approvals));
    const decisions = approvedNarrativeDecisions(record.kind, segments, approvals);
    const views: ApprovedView[] = [];
    for (const segment of segments) {
      const id = narrativeIdentity(record.kind, segment);
      const snapshot = approvals.get(id);
      if (snapshot && narrativeOverlayApplies(decisions.get(id))) views.push({ id, hash: segment.hash, source: segment.source, target: snapshot.target });
    }
    if (views.length) approved.push({ record, key, views });
  }
  return { hashes: [...uses.keys()].sort(), uses, covered, approved };
}

type FindingRow = {
  key: string; rule_id: string; rule_digest: string; layer: CheckLayer; paragraph: string; hash: string; target_digest: string;
  source: string; target: string; detail: { message: string; found: string[]; fixed?: string; kinds: TranslationRecordKind[] };
  records: FindingRecord[]; pages: number;
};

export function evaluateView(rules: readonly CheckRule[], view: { layer: CheckLayer; paragraph: string; hash: string; source: string; target: string; records: FindingRecord[] }): FindingRow[] {
  const kinds = [...new Set(view.records.map((record) => record.kind))];
  const digest = storedTargetRevision(view.target);
  const rows: FindingRow[] = [];
  for (const rule of rules) {
    if (!checkApplies(rule, kinds)) continue;
    const hit = evaluateStyleCheck(rule, view);
    if (!hit) continue;
    rows.push({
      key: findingKey(rule.id, rule.digest, `${view.layer}:${view.paragraph}`, digest),
      rule_id: rule.id, rule_digest: rule.digest, layer: view.layer, paragraph: view.paragraph, hash: view.hash, target_digest: digest,
      source: view.source, target: view.target,
      detail: { message: hit.message, found: hit.found.slice(0, 20), ...(hit.fixed && hit.fixed !== view.target ? { fixed: hit.fixed } : {}), kinds },
      records: view.records.slice(0, RECORDS_KEPT), pages: view.records.length,
    });
  }
  return rows;
}

async function writeFindings(locale: string, runId: string, rows: readonly FindingRow[]): Promise<number> {
  if (!rows.length) return 0;
  const now = Date.now();
  const result = await getPostgresClient().sql<{ status: string }>(
    `INSERT INTO "translationCheckFindings" ("locale", "key", "rule_id", "rule_digest", "layer", "paragraph", "hash", "target_digest", "source", "target", "detail", "records", "pages", "status", "run_id", "found_at", "updated_at")
     SELECT $1, x.key, x.rule_id, x.rule_digest, x.layer, x.paragraph, x.hash, x.target_digest, x.source, x.target, x.detail, x.records, x.pages, 'open', $2, $3, $3
     FROM jsonb_to_recordset($4::jsonb) AS x("key" text, "rule_id" text, "rule_digest" text, "layer" text, "paragraph" text, "hash" text, "target_digest" text, "source" text, "target" text, "detail" jsonb, "records" jsonb, "pages" integer)
     ON CONFLICT ("locale", "key") DO UPDATE SET "detail" = EXCLUDED."detail", "records" = EXCLUDED."records", "pages" = EXCLUDED."pages",
       "source" = EXCLUDED."source", "target" = EXCLUDED."target", "run_id" = EXCLUDED."run_id", "updated_at" = EXCLUDED."updated_at"
     RETURNING "status"`,
    [locale, runId, now, JSON.stringify(rows)],
  );
  return result.filter((row) => row.status === "open").length;
}

type BatchResult = { cursor: string | null; processed: number; checked: number; found: number };

async function mechanicalBatch(locale: string, run: RunRow, work: WorkList): Promise<BatchResult> {
  const rules = run.rules;
  const cursor = run.cursor;
  if (!cursor || cursor.startsWith("m:")) {
    const after = cursor ? cursor.slice(2) : "";
    let start = 0;
    while (start < work.hashes.length && work.hashes[start] <= after) start += 1;
    const batch = work.hashes.slice(start, start + MACHINE_BATCH);
    if (batch.length) {
      const stored = new Map((await readTranslationCoverageRows(locale, batch)).map((row) => [row.hash, row.target]));
      const rows: FindingRow[] = [];
      let checked = 0;
      for (const hash of batch) {
        const target = stored.get(hash);
        const use = work.uses.get(hash)!;
        const records = use.records.filter((record) => !work.covered.get(recordKey(record))?.has(hash));
        if (!target?.trim() || !records.length) continue;
        checked += 1;
        rows.push(...evaluateView(rules, { layer: "machine", paragraph: hash, hash, source: use.source, target, records }));
      }
      const found = await writeFindings(locale, run.id, rows);
      await getPostgresClient().sql(
        `DELETE FROM "translationCheckFindings" WHERE "locale" = $1 AND "layer" = 'machine' AND "status" = 'open' AND "hash" = ANY($2::text[]) AND NOT ("key" = ANY($3::text[]))`,
        [locale, batch, rows.map((row) => row.key)],
      );
      return { cursor: `m:${batch[batch.length - 1]}`, processed: batch.length, checked, found };
    }
  }
  const afterPage = cursor?.startsWith("a:") ? cursor.slice(2) : "";
  const pages = work.approved.filter((page) => page.key > afterPage).slice(0, APPROVED_BATCH);
  if (!pages.length) return { cursor: null, processed: 0, checked: 0, found: 0 };
  const rows = pages.flatMap((page) => page.views.flatMap((view) => evaluateView(rules, {
    layer: "approved", paragraph: view.id, hash: view.hash, source: view.source, target: view.target, records: [page.record],
  })));
  const found = await writeFindings(locale, run.id, rows);
  await getPostgresClient().sql(
    `DELETE FROM "translationCheckFindings" WHERE "locale" = $1 AND "layer" = 'approved' AND "status" = 'open'
       AND ("records"->0->>'kind') || '/' || ("records"->0->>'slug') = ANY($2::text[]) AND NOT ("key" = ANY($3::text[]))`,
    [locale, pages.map((page) => `${page.record.kind}/${page.record.slug}`), rows.map((row) => row.key)],
  );
  return { cursor: `a:${pages[pages.length - 1].key}`, processed: pages.length, checked: pages.reduce((sum, page) => sum + page.views.length, 0), found };
}

async function saveProgress(run: RunRow, step: BatchResult & { total?: number; usage?: CheckRun["usage"] }): Promise<boolean> {
  const rows = await getPostgresClient().sql<{ id: string }>(
    `UPDATE "translationCheckRuns" SET "cursor" = $2, "processed" = "processed" + $3, "checked" = "checked" + $4, "found" = "found" + $5,
       "total" = COALESCE($6, "total"), "usage" = COALESCE($7::jsonb, "usage"), "updated_at" = $8
     WHERE "id" = $1 AND "status" = 'running' RETURNING "id"`,
    [run.id, step.cursor, step.processed, step.checked, step.found, step.total ?? null, step.usage ? JSON.stringify(step.usage) : null, Date.now()],
  );
  return rows.length > 0;
}

async function finishRun(run: RunRow, status: "done" | "failed", error?: string): Promise<void> {
  const now = Date.now();
  await getPostgresClient().sql(
    `UPDATE "translationCheckRuns" SET "status" = $2, "error" = $3, "finished_at" = $4, "updated_at" = $4 WHERE "id" = $1 AND "status" = 'running'`,
    [run.id, status, error?.slice(0, 2000) ?? null, now],
  );
  if (status === "done" && run.check_kind === "mechanical" && run.scope.kind === "all") {
    await getPostgresClient().sql(
      `DELETE FROM "translationCheckFindings" WHERE "locale" = $1 AND "status" = 'open' AND "run_id" <> $2`,
      [run.locale, run.id],
    );
  }
}

type ModelPage = { record: FindingRecord; paragraphs: number; requests: number; sourceChars: number; targetChars: number };

async function modelPages(reads: PublicDataReadAdapter, locale: string, scope: CheckScope, inventory: CoverageInventory): Promise<ModelPage[]> {
  const work = await buildWorkList(reads, locale, scope, inventory);
  const stored = new Map<string, string>();
  for (let start = 0; start < work.hashes.length; start += MACHINE_BATCH) {
    for (const row of await readTranslationCoverageRows(locale, work.hashes.slice(start, start + MACHINE_BATCH))) stored.set(row.hash, row.target);
  }
  const pages: ModelPage[] = [];
  for (const record of inventory.records) {
    const where = { kind: record.kind, slug: record.slug };
    if (!inScope(where, scope)) continue;
    const covered = work.covered.get(recordKey(where));
    let paragraphs = 0, sourceChars = 0, targetChars = 0;
    for (const unit of record.units) {
      const target = stored.get(unit.hash);
      if (!target?.trim() || covered?.has(unit.hash)) continue;
      paragraphs += 1;
      sourceChars += unit.source.length;
      targetChars += target.length;
    }
    if (!paragraphs) continue;
    const requests = Math.min(MAX_FLUENCY_CHUNKS, Math.max(1, Math.ceil((sourceChars + targetChars) / FLUENCY_CHUNK_CHARS)));
    pages.push({ record: where, paragraphs, requests, sourceChars, targetChars });
  }
  return pages.sort((a, b) => (recordKey(a.record) < recordKey(b.record) ? -1 : 1));
}


export async function estimateModelCheck(reads: PublicDataReadAdapter, locale: string, scope: CheckScope): Promise<ModelCheckEstimate> {
  resolveLocale(locale);
  const pages = await modelPages(reads, locale, scope, await getCoverageInventory(reads));
  const guide = await getPostgresClient().sql<{ approved: ReviewSnapshot | null }>(
    'SELECT "approved" FROM "translationReviewEntries" WHERE "locale" = $1 AND "scope" = \'style-guide\' AND "source_id" = $2', [locale, STYLE_GUIDE_SOURCE_ID]);
  const document = readStyleGuideSnapshot(guide[0]?.approved?.target);
  const styleGuideChars = document ? document.rules.join("\n").length : 0;
  const total = pages.reduce((sum, page) => ({
    paragraphs: sum.paragraphs + page.paragraphs, requests: sum.requests + page.requests,
    sourceChars: sum.sourceChars + page.sourceChars, targetChars: sum.targetChars + page.targetChars,
  }), { paragraphs: 0, requests: 0, sourceChars: 0, targetChars: 0 });
  const estimate = estimateModelCost({ kind: "fluency", model: FLUENCY_MODEL, styleGuideChars, ...total });
  const digest = sha(JSON.stringify([scope, pages.length, total.paragraphs, total.requests])).slice(0, 16);
  return { ...estimate, digest, pages: pages.length, scope };
}

async function modelStep(reads: PublicDataReadAdapter, run: RunRow, apiKey: string, deadline: number): Promise<"more" | "done" | "stopped"> {
  const inventory = await getCoverageInventory(reads);
  const pages = await modelPages(reads, run.locale, run.scope, inventory);
  const after = run.cursor ?? "";
  const usage = run.usage ?? { prompt: 0, completion: 0, requests: 0 };
  let cursor = run.cursor;
  const total = pages.length;
  for (const page of pages) {
    const key = recordKey(page.record);
    if (key <= after) continue;
    if (Date.now() + MODEL_PAGE_BUDGET_MS > deadline) return "more";
    const status = await getPostgresClient().sql<{ status: string }>('SELECT "status" FROM "translationCheckRuns" WHERE "id" = $1', [run.id]);
    if (status[0]?.status !== "running") return "stopped";
    let step: BatchResult = { cursor: key, processed: 1, checked: 0, found: 0 };
    try {
      const summary = await runFluencyReview({
        reads, locale: run.locale, kind: page.record.kind, slug: page.record.slug, apiKey, actor: run.requested_by,
        signal: AbortSignal.timeout(Math.max(5_000, deadline - Date.now())), recordRun: false,
      });
      usage.prompt += summary.usage.prompt;
      usage.completion += summary.usage.completion;
      usage.requests += summary.usage.requests;
      step = { cursor: key, processed: 1, checked: summary.reviewed, found: summary.stored };
    } catch (error) {
      if (!(error instanceof TranslationReviewError) || (error.status !== 404 && error.code !== "FLUENCY_REVIEW_RUNNING")) throw error;
    }
    cursor = key;
    if (!(await saveProgress(run, { ...step, total, usage }))) return "stopped";
    run.cursor = cursor;
  }
  return "done";
}

export type CheckWorkerRun = { leaseHeld: boolean; runs: Array<{ id: string; check: CheckRunKind; status: string; batches: number }>; durationMs: number };

export async function runConsistencyChecks(reads: PublicDataReadAdapter, options: { apiKey?: string; budgetMs?: number } = {}): Promise<CheckWorkerRun> {
  assertDataWritesNotFrozen("runConsistencyChecks");
  const started = Date.now();
  const deadline = started + (options.budgetMs ?? RUN_BUDGET_MS);
  const owner = randomUUID();
  const report: CheckWorkerRun = { leaseHeld: false, runs: [], durationMs: 0 };
  const pending = await getPostgresClient().sql<{ present: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM "translationCheckRuns" WHERE "status" IN ('queued', 'running')) AS "present"`,
  );
  if (!pending[0]?.present) return { ...report, durationMs: Date.now() - started };
  if (!(await acquireTranslationWorkerLease(LEASE, owner, (options.budgetMs ?? RUN_BUDGET_MS) + 30_000))) return { ...report, durationMs: Date.now() - started };
  report.leaseHeld = true;
  try {
    while (Date.now() < deadline) {
      const [next] = await getPostgresClient().sql<RunRow>(
        `SELECT * FROM "translationCheckRuns" WHERE "status" IN ('queued', 'running') ORDER BY ("status" = 'running') DESC, "requested_at" LIMIT 1`,
      );
      if (!next) break;
      const entry = { id: next.id, check: next.check_kind, status: next.status as string, batches: 0 };
      report.runs.push(entry);
      if (next.status === "queued") {
        const claimed = await getPostgresClient().sql<RunRow>(
          `UPDATE "translationCheckRuns" SET "status" = 'running', "started_at" = $2, "updated_at" = $2 WHERE "id" = $1 AND "status" = 'queued' RETURNING *`,
          [next.id, Date.now()],
        );
        if (!claimed[0]) continue;
        Object.assign(next, claimed[0]);
      }
      try {
        if (next.check_kind === "model") {
          if (!options.apiKey) {
            await finishRun(next, "failed", "Missing OPENROUTER_API_KEY on the server.");
            entry.status = "failed";
            continue;
          }
          const outcome = await modelStep(reads, next, options.apiKey, deadline);
          entry.batches += 1;
          if (outcome === "done") await finishRun(next, "done");
          entry.status = outcome === "done" ? "done" : outcome === "stopped" ? "cancelled" : "running";
          if (outcome === "more") break;
          continue;
        }
        const inventory = await getCoverageInventory(reads);
        const work = await buildWorkList(reads, next.locale, next.scope, inventory);
        if (next.cursor === null && next.processed === 0) {
          await getPostgresClient().sql('UPDATE "translationCheckRuns" SET "total" = $2 WHERE "id" = $1', [next.id, work.hashes.length + work.approved.length]);
        }
        let finished = false;
        while (Date.now() < deadline) {
          const step = await mechanicalBatch(next.locale, next, work);
          entry.batches += 1;
          if (step.cursor === null) {
            finished = true;
            break;
          }
          if (!(await saveProgress(next, step))) {
            entry.status = "cancelled";
            break;
          }
          next.cursor = step.cursor;
        }
        if (finished) {
          await finishRun(next, "done");
          entry.status = "done";
        } else if (entry.status !== "cancelled") {
          entry.status = "running";
          break;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error("[consistency-checks] run:failed", { id: next.id, check: next.check_kind, message });
        await finishRun(next, "failed", message);
        entry.status = "failed";
      }
    }
  } finally {
    await releaseTranslationWorkerLease(LEASE, owner);
    report.durationMs = Date.now() - started;
  }
  return report;
}

type StoredFinding = FindingRow & { status: string; run_id: string; found_at: string; updated_at: string };

const KIND_LABEL: Record<TranslationRecordKind, string> = {
  article: "Substance", effect: "Effect", report: "Trip report", library: "Article", replication: "Replication", profile: "Profile",
};

function whereOf(row: Pick<FindingRow, "records" | "pages">): string {
  const first = row.records[0];
  if (!first) return "No page";
  const more = row.pages > 1 ? ` (and ${row.pages - 1} more ${row.pages === 2 ? "page" : "pages"})` : "";
  return `${KIND_LABEL[first.kind]} ${first.slug}${more}`;
}

function currentPairs(rules: readonly CheckRule[]): [string[], string[]] {
  return [rules.map((rule) => rule.id), rules.map((rule) => rule.digest)];
}

export async function readCheckGroups(locale: string): Promise<CheckGroup[]> {
  const { rules } = await loadCheckRules(locale);
  if (!rules.length) return [];
  const [ids, digests] = currentPairs(rules);
  type GroupRow = { row_kind: "count" | "sample" | "checked"; rule_id: string | null; layer: CheckLayer | null; n: number | null; key: string | null; source: string | null; target: string | null; message: string | null; finished_at: string | null };
  const rows = await getPostgresClient().sql<GroupRow>(
    `WITH open AS (
       SELECT "key", "rule_id", "layer", "source", "target", "detail"->>'message' AS "message" FROM "translationCheckFindings"
       WHERE "locale" = $1 AND "status" = 'open' AND ("rule_id", "rule_digest") IN (SELECT * FROM UNNEST($2::text[], $3::text[]))
     ), ranked AS (
       SELECT *, row_number() OVER (PARTITION BY "rule_id" ORDER BY "layer" DESC, "key") AS "rank" FROM open
     )
     SELECT 'count' AS "row_kind", "rule_id", "layer", count(*)::int AS "n", NULL AS "key", NULL AS "source", NULL AS "target", NULL AS "message", NULL AS "finished_at" FROM open GROUP BY "rule_id", "layer"
     UNION ALL SELECT 'sample', "rule_id", "layer", NULL, "key", "source", "target", "message", NULL FROM ranked WHERE "rank" <= $4
     UNION ALL SELECT 'checked', NULL, NULL, NULL, NULL, NULL, NULL, NULL,
       (SELECT max("finished_at")::text FROM "translationCheckRuns" WHERE "locale" = $1 AND "check_kind" = 'mechanical' AND "status" = 'done')`,
    [locale, ids, digests, SAMPLE_SIZE],
  );
  const counts = rows.filter((row) => row.row_kind === "count");
  if (!counts.length) return [];
  const samples = rows.filter((row) => row.row_kind === "sample");
  const checkedAt = num(rows.find((row) => row.row_kind === "checked")?.finished_at ?? null);
  return rules.flatMap((rule): CheckGroup[] => {
    const machine = counts.find((row) => row.rule_id === rule.id && row.layer === "machine")?.n ?? 0;
    const approved = counts.find((row) => row.rule_id === rule.id && row.layer === "approved")?.n ?? 0;
    if (!machine && !approved) return [];
    return [{
      ruleId: rule.id, label: rule.label, kind: rule.kind, ...(rule.rule ? { rule: rule.rule } : {}), digest: rule.digest,
      count: machine + approved, machine, approved, checkedAt,
      sample: samples.filter((row) => row.rule_id === rule.id)
        .map((row) => ({ key: row.key!, english: row.source ?? "", target: row.target ?? "", message: row.message ?? "", layer: row.layer! })),
    }];
  });
}

async function lockedKeys(locale: string): Promise<Set<string>> {
  return new Set((await readLockedPages(locale)).map((page) => translationJobSlug(page.kind as TranslationRecordKind, page.slug)));
}

async function liveState(locale: string, rows: readonly StoredFinding[]): Promise<Map<string, boolean>> {
  const machine = rows.filter((row) => row.layer === "machine");
  const approved = rows.filter((row) => row.layer === "approved");
  const stored = new Map((await readTranslationCoverageRows(locale, [...new Set(machine.map((row) => row.hash))])).map((row) => [row.hash, storedTargetRevision(row.target)]));
  const { approved: snapshots } = await readApprovedNarratives(locale, [...new Set(approved.map((row) => row.paragraph))]);
  const current = new Map<string, boolean>();
  for (const row of machine) current.set(row.key, stored.get(row.hash) === row.target_digest);
  for (const row of approved) {
    const snapshot = snapshots.get(row.paragraph);
    current.set(row.key, Boolean(snapshot && storedTargetRevision(snapshot.target) === row.target_digest));
  }
  return current;
}

function viewOf(locale: string, row: StoredFinding, current: boolean, locked: boolean): CheckFindingView {
  const first = row.records[0];
  const href = row.layer === "approved" && first
    ? narrativeSegmentHref(locale, first.slug, row.paragraph, first.kind)
    : first ? narrativePageHref(locale, first.slug, first.kind) : "";
  const why = !current ? "The wording changed after the check. Run the check again."
    : row.layer === "approved" ? "A person approved this wording. Edit it in the reader and approve again, or dismiss."
      : locked ? "On a locked page. Edit it there, or dismiss." : undefined;
  return {
    key: row.key, ruleId: row.rule_id, layer: row.layer, english: row.source, target: row.target, message: row.detail.message,
    ...(row.detail.fixed ? { fixed: row.detail.fixed } : {}),
    where: whereOf(row), pages: row.pages, href, current, locked,
    action: current && !locked && row.layer === "machine" ? "apply" : "suggestion",
    ...(why ? { why } : {}),
  };
}

export async function readCheckFindings(locale: string, ruleId: string, offset = 0): Promise<{ items: CheckFindingView[]; total: number; offset: number; pageSize: number }> {
  const { rules } = await loadCheckRules(locale);
  const rule = rules.find((candidate) => candidate.id === ruleId);
  if (!rule) return { items: [], total: 0, offset, pageSize: CHECK_FINDINGS_PAGE_SIZE };
  const [count] = await getPostgresClient().sql<{ total: number }>(
    `SELECT count(*)::int AS "total" FROM "translationCheckFindings" WHERE "locale" = $1 AND "status" = 'open' AND "rule_id" = $2 AND "rule_digest" = $3`,
    [locale, rule.id, rule.digest],
  );
  const rows = await getPostgresClient().sql<StoredFinding>(
    `SELECT * FROM "translationCheckFindings" WHERE "locale" = $1 AND "status" = 'open' AND "rule_id" = $2 AND "rule_digest" = $3
     ORDER BY "layer" DESC, "key" LIMIT $4 OFFSET $5`,
    [locale, rule.id, rule.digest, CHECK_FINDINGS_PAGE_SIZE, offset],
  );
  const [current, locked] = await Promise.all([liveState(locale, rows), lockedKeys(locale)]);
  const items = rows.map((row) => viewOf(locale, row, current.get(row.key) ?? false, row.records.some((record) => locked.has(recordKey(record)))));
  return { items, total: count?.total ?? 0, offset, pageSize: CHECK_FINDINGS_PAGE_SIZE };
}

export async function dismissFindings(locale: string, keys: readonly string[], actor: string, note: string): Promise<number> {
  assertDataWritesNotFrozen("dismissFindings");
  const rows = await getPostgresClient().sql<{ key: string }>(
    `UPDATE "translationCheckFindings" SET "status" = 'dismissed', "decided_by" = $3, "decided_at" = $4, "decision" = $5, "updated_at" = $4
     WHERE "locale" = $1 AND "key" = ANY($2::text[]) AND "status" = 'open' RETURNING "key"`,
    [locale, [...new Set(keys)], actor, Date.now(), note.slice(0, 500)],
  );
  return rows.length;
}

export type FindingSelection = { keys: string[] } | { ruleId: string };

export type ApplyPlan = ApplyEstimate & { hashes: string[]; records: string[] };

async function selectedFindings(locale: string, selection: FindingSelection): Promise<StoredFinding[]> {
  if ("keys" in selection) {
    return getPostgresClient().sql<StoredFinding>(
      `SELECT * FROM "translationCheckFindings" WHERE "locale" = $1 AND "key" = ANY($2::text[]) AND "status" = 'open'`,
      [locale, [...new Set(selection.keys)]],
    );
  }
  const { rules } = await loadCheckRules(locale);
  const rule = rules.find((candidate) => candidate.id === selection.ruleId);
  if (!rule) return [];
  return getPostgresClient().sql<StoredFinding>(
    `SELECT * FROM "translationCheckFindings" WHERE "locale" = $1 AND "status" = 'open' AND "layer" = 'machine' AND "rule_id" = $2 AND "rule_digest" = $3
     ORDER BY "key" LIMIT $4`,
    [locale, rule.id, rule.digest, CHECK_SELECTION_MAX + 1],
  );
}

async function coveredOnPage(reads: PublicDataReadAdapter, locale: string, jobSlug: string, cache: Map<string, Set<string>>): Promise<Set<string>> {
  const cached = cache.get(jobSlug);
  if (cached) return cached;
  const kind = (TRANSLATION_RECORD_KINDS.find((candidate) => candidate !== "article" && jobSlug.startsWith(`${candidate}/`)) ?? "article") as TranslationRecordKind;
  const slug = kind === "article" ? jobSlug : jobSlug.slice(kind.length + 1);
  const record = await readTranslationRecord(reads, kind, slug);
  let covered = new Set<string>();
  if (record) {
    const segments = segmentsOf({ ...(record as Record<string, unknown>), slug }, kind);
    const { approved } = await readApprovedNarratives(locale, segments.map((segment) => narrativeIdentity(kind, segment)));
    covered = humanCoveredHashes(kind, segments, approved);
  }
  cache.set(jobSlug, covered);
  return covered;
}

export async function planApply(reads: PublicDataReadAdapter, locale: string, selection: FindingSelection): Promise<ApplyPlan> {
  resolveLocale(locale);
  const rows = await selectedFindings(locale, selection);
  if (rows.length > CHECK_SELECTION_MAX)
    throw new TranslationReviewError(`Apply at most ${CHECK_SELECTION_MAX} paragraphs at a time.`, 400, "CHECK_SELECTION_TOO_LARGE");
  const current = await liveState(locale, rows);
  const locked = await lockedKeys(locale);
  const machine = rows.filter((row) => row.layer === "machine");
  const links = new Map<string, Set<string>>();
  for (const { slug, hash } of await readRecordsOfSegments([...new Set(machine.map((row) => row.hash))])) {
    const set = links.get(hash) ?? new Set<string>();
    set.add(slug);
    links.set(hash, set);
  }
  const coverage = new Map<string, Set<string>>();
  const refused: ApplyPlan["refused"] = [];
  const applicable: StoredFinding[] = [];
  const records = new Set<string>();
  for (const row of rows) {
    if (row.layer === "approved") { refused.push({ key: row.key, why: "A person approved this wording. Edit it in the reader and approve again, or dismiss." }); continue; }
    if (!current.get(row.key)) { refused.push({ key: row.key, why: "The wording changed after the check. Run the check again." }); continue; }
    const linked = links.get(row.hash);
    const pages = linked ? [...linked] : row.pages <= row.records.length ? row.records.map(recordKey) : null;
    if (!pages) { refused.push({ key: row.key, why: "The pages that use this paragraph are not recorded yet. Retranslate once, then apply." }); continue; }
    const shownOn: string[] = [];
    for (const page of pages) {
      if (locked.has(page)) {
        if (!(await coveredOnPage(reads, locale, page, coverage)).has(row.hash)) shownOn.push(page);
      } else shownOn.push(page);
    }
    if (shownOn.some((page) => locked.has(page))) { refused.push({ key: row.key, why: "Readers see this wording on a locked page. Edit it there, or dismiss." }); continue; }
    if (!shownOn.length) { refused.push({ key: row.key, why: "No page shows this machine wording any more." }); continue; }
    applicable.push(row);
    for (const page of shownOn) records.add(page);
  }
  const hashes = [...new Set(applicable.map((row) => row.hash))].sort();
  const keys = applicable.map((row) => row.key).sort();
  return {
    digest: sha(JSON.stringify([locale, keys, hashes, [...records].sort()])).slice(0, 16),
    applicable: keys,
    refused,
    paragraphs: hashes.length,
    pages: records.size,
    estimate: estimateModelCost({ kind: "retranslate", model: TRANSLATION_MODEL, paragraphs: hashes.length }),
    hashes,
    records: [...records].sort(),
  };
}


export async function applyFindings(reads: PublicDataReadAdapter, locale: string, selection: FindingSelection, confirm: string, actor: string): Promise<ApplyOutcome> {
  assertDataWritesNotFrozen("applyFindings");
  const plan = await planApply(reads, locale, selection);
  if (plan.digest !== confirm)
    throw new TranslationReviewError("The selection changed since the count was shown. Review the new count before applying.", 409, "CHECK_APPLY_CHANGED");
  if (!plan.applicable.length) return { runId: null, applied: 0, paragraphs: 0, pages: 0, refused: plan.refused };
  await markSegmentsForReapply(locale, plan.hashes);
  const runId = randomUUID();
  const queued = await enqueueTranslationJobs([locale], plan.records, { run: { id: runId, mode: "bulk" } });
  const now = Date.now();
  const updated = await getPostgresClient().sql<{ key: string }>(
    `UPDATE "translationCheckFindings" SET "status" = 'applied', "decided_by" = $3, "decided_at" = $4, "decision" = $5, "updated_at" = $4
     WHERE "locale" = $1 AND "key" = ANY($2::text[]) AND "status" = 'open' RETURNING "key"`,
    [locale, plan.applicable, actor, now, `Retranslation queued in run ${runId}`],
  );
  return { runId, applied: updated.length, paragraphs: plan.paragraphs, pages: queued.queued, refused: plan.refused };
}
