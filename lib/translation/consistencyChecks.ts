import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { assertDataWritesNotFrozen } from "../runtime/dataWriteFreeze";
import { resolveLocale } from "../../scripts/translation/locales.mjs";
import { estimateModelCost, type CostEstimate } from "./checkEstimate";
import { costUsd } from "../../scripts/translation/model-pricing.mjs";
import { isInsufficientCredits } from "./providerBalance";
import { FLUENCY_MODEL, FluencyProviderError, runFluencyReview } from "./fluencyReview";
import { FLUENCY_CHUNK_CHARS, MAX_FLUENCY_CHUNKS } from "./fluencyReviewPrompt";
import {
  readTranslationRecord,
  segmentsOf,
  translationJobSlug,
  TRANSLATION_MODEL,
  TRANSLATION_RECORD_KINDS,
  type TranslationRecordKind,
} from "./liveTranslation";
import { humanCoveredHashes, readApprovedNarratives, readPageApprovals } from "./narrativeOverlay";
import { readLockedPages } from "./pageReviewStore";
import { narrativePageHref, narrativeSegmentHref } from "./reviewInboxTypes";
import { storedTargetRevision } from "./reviewInboxFindings";
import { readReviewEntries, TranslationReviewError } from "./reviewStore";
import { narrativeOverlayApplies, type ReviewSnapshot } from "./reviewTypes";
import { resolvePageNarratives } from "./narrativeIdentity";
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
  SAFETY_CHECK_KINDS,
  STYLE_CHECK_LOGIC_REVISION,
  type StyleCheck,
} from "./styleChecks";
import { evaluateStyleCheck } from "./styleCheckRules";
import { getCoverageInventory, type CoverageInventory } from "./translationCoverage";
import { readLinkedInventory } from "./linkedInventory";
import { readLocaleSegmentRows } from "./localeSegmentRows";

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
  CheckStopReason,
  FindingRecord,
  ApplyEstimate,
  ApplyOutcome,
  ModelCheckEstimate,
} from "./consistencyCheckTypes";
export type { CheckFindingView, CheckGroup, CheckRun, CheckRunKind, CheckScope } from "./consistencyCheckTypes";

import { CHECK_FINDINGS_PAGE_SIZE, CHECK_SELECTION_MAX, CHECK_SPEND_CEILING } from "./consistencyCheckTypes";
import { markInboxStale } from "./inboxStaleness";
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

export function findingKey(ruleId: string, digest: string, paragraph: string, sourceDigest: string, targetDigest: string): string {
  return sha(JSON.stringify([ruleId, digest, paragraph, sourceDigest, targetDigest])).slice(0, 40);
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
  pages: FindingRecord[] | null; skipped: number; stop_reason: CheckStopReason | null;
};

const num = (value: string | number | null) => (value === null ? null : Number(value));

function runOf(row: RunRow): CheckRun {
  return {
    id: row.id, locale: row.locale, check: row.check_kind, scope: row.scope, trigger: row.trigger, status: row.status,
    rulesDigest: row.rules_digest, rules: Array.isArray(row.rules) ? row.rules.length : 0,
    total: row.total, processed: row.processed, checked: row.checked, found: row.found,
    estimate: row.estimate, usage: row.usage, requestedBy: row.requested_by, requestedAt: Number(row.requested_at),
    startedAt: num(row.started_at), updatedAt: Number(row.updated_at), finishedAt: num(row.finished_at),
    cancelledBy: row.cancelled_by, error: row.error, skipped: row.skipped ?? 0, stopReason: row.stop_reason ?? null,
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
  model?: ModelCheckPlan;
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
    if (input.check === "model" && !input.model) throw new TranslationReviewError("Review the estimate before starting a model check.", 400, "CHECK_ESTIMATE_REQUIRED");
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
    const model = input.check === "model" ? input.model! : null;
    const estimate = model ? (({ pageList: _pageList, cursor: _cursor, ...rest }) => rest)(model) : null;
    const inserted = await tx.query<RunRow>(
      `INSERT INTO "translationCheckRuns" ("id", "locale", "check_kind", "scope", "trigger", "status", "rules", "rules_digest", "estimate", "requested_by", "requested_at", "updated_at", "pages", "cursor", "total")
       VALUES ($1, $2, $3, $4::jsonb, $5, 'queued', $6::jsonb, $7, $8::jsonb, $9, $10, $10, $11::jsonb, $12, $13) RETURNING *`,
      [id, input.locale, input.check, JSON.stringify(input.scope), input.trigger, JSON.stringify(input.check === "mechanical" ? rules : []), input.check === "mechanical" ? digest : "model",
        estimate ? JSON.stringify(estimate) : null, input.actor, now, model ? JSON.stringify(model.pageList) : null, model?.cursor ?? null, model ? model.pageList.length : 0],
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

type ApprovedView = { id: string; hash: string; source: string; target: string; section: string; safety: boolean };
type ApprovedPage = { record: FindingRecord; key: string; views: ApprovedView[] };
type HashUse = { source: string; records: FindingRecord[]; section: string | null; safety: boolean };
type WorkList = { hashes: string[]; uses: Map<string, HashUse>; covered: Map<string, Set<string>>; approved: ApprovedPage[] };

async function buildWorkList(reads: PublicDataReadAdapter, locale: string, scope: CheckScope, inventory: CoverageInventory): Promise<WorkList> {
  const uses = new Map<string, HashUse>();
  const inScopeHashes = new Set<string>();
  const present = new Set<string>();
  for (const record of inventory.records) {
    const where = { kind: record.kind, slug: record.slug };
    const scoped = inScope(where, scope);
    if (scoped) present.add(recordKey(where));
    const sections = new Map<string, { group: string; safety: boolean }>();
    for (const segment of record.segments) {
      const known = sections.get(segment.hash);
      if (!known || (!known.safety && segment.contextClass === "safety")) sections.set(segment.hash, { group: segment.group, safety: segment.contextClass === "safety" });
    }
    for (const unit of record.units) {
      if (scoped) inScopeHashes.add(unit.hash);
      const use = uses.get(unit.hash) ?? { source: unit.source, records: [], section: null, safety: false };
      if (!use.records.some((other) => other.kind === where.kind && other.slug === where.slug)) use.records.push(where);
      const section = sections.get(unit.hash);
      if (section && (use.section === null || (!use.safety && section.safety))) {
        use.section = section.group;
        use.safety = section.safety;
      }
      uses.set(unit.hash, use);
    }
  }
  const byRecord = new Map<string, { record: FindingRecord; approvals: Map<string, ReviewSnapshot> }>();
  for (const entry of await readReviewEntries(locale, "narrative")) {
    if (!entry.approved) continue;
    const record = recordOfContext(entry.approved.context);
    if (!record) continue;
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
    if (!present.has(key)) continue;
    const views: ApprovedView[] = [];
    for (const { segment, id, decision, approved: snapshot } of resolvePageNarratives(record.kind, segments, approvals))
      if (snapshot && narrativeOverlayApplies(decision))
        views.push({ id, hash: segment.hash, source: segment.source, target: snapshot.target, section: segment.group, safety: segment.contextClass === "safety" });
    if (views.length) approved.push({ record, key, views });
  }
  return { hashes: [...inScopeHashes].sort(), uses, covered, approved };
}

type FindingRow = {
  key: string; rule_id: string; rule_digest: string; layer: CheckLayer; paragraph: string; hash: string; target_digest: string;
  source: string; target: string; detail: { message: string; found: string[]; fixed?: string; kinds: TranslationRecordKind[] };
  records: FindingRecord[]; pages: number; section: string | null; priority: number;
};

type CheckView = {
  locale: string; layer: CheckLayer; paragraph: string; hash: string; source: string; target: string; records: FindingRecord[];
  section?: string | null; safety?: boolean;
};

export function evaluateView(rules: readonly CheckRule[], view: CheckView): FindingRow[] {
  const kinds = [...new Set(view.records.map((record) => record.kind))];
  const digest = storedTargetRevision(view.target);
  const sourceDigest = storedTargetRevision(view.source);
  const rows: FindingRow[] = [];
  for (const rule of rules) {
    if (!checkApplies(rule, kinds)) continue;
    const hit = evaluateStyleCheck(rule, { source: view.source, target: view.target, locale: view.locale });
    if (!hit) continue;
    rows.push({
      key: findingKey(rule.id, rule.digest, `${view.layer}:${view.paragraph}`, sourceDigest, digest),
      rule_id: rule.id, rule_digest: rule.digest, layer: view.layer, paragraph: view.paragraph, hash: view.hash, target_digest: digest,
      source: view.source, target: view.target,
      detail: { message: hit.message, found: hit.found.slice(0, 20), ...(hit.fixed && hit.fixed !== view.target ? { fixed: hit.fixed } : {}), kinds },
      records: view.records.slice(0, RECORDS_KEPT), pages: view.records.length,
      section: view.section ?? null, priority: view.safety ? 0 : 1,
    });
  }
  return rows;
}

const JOB_SLUG_SQL = `CASE WHEN r->>'kind' = 'article' THEN r->>'slug' ELSE (r->>'kind') || '/' || (r->>'slug') END`;

async function writeFindings(locale: string, runId: string, rows: readonly FindingRow[]): Promise<number> {
  if (!rows.length) return 0;
  const now = Date.now();
  const keys = rows.map((row) => row.key);
  await getPostgresClient().sql(
    `UPDATE "translationCheckFindings" AS f SET "status" = 'open', "reopened_at" = $3, "updated_at" = $3
     WHERE f."locale" = $1 AND f."key" = ANY($2::text[]) AND f."status" = 'applied'
       AND NOT EXISTS (
         SELECT 1 FROM "translationJobs" AS j
         WHERE j."locale" = f."locale" AND j."completed_at" IS NULL
           AND j."slug" IN (SELECT ${JOB_SLUG_SQL} FROM jsonb_array_elements(f."records") AS r)
       )`,
    [locale, keys, now],
  );
  const result = await getPostgresClient().sql<{ status: string }>(
    `INSERT INTO "translationCheckFindings" ("locale", "key", "rule_id", "rule_digest", "layer", "paragraph", "hash", "target_digest", "source", "target", "detail", "records", "pages", "section", "priority", "status", "run_id", "found_at", "updated_at")
     SELECT $1, x.key, x.rule_id, x.rule_digest, x.layer, x.paragraph, x.hash, x.target_digest, x.source, x.target, x.detail, x.records, x.pages, x.section, x.priority, 'open', $2, $3, $3
     FROM jsonb_to_recordset($4::jsonb) AS x("key" text, "rule_id" text, "rule_digest" text, "layer" text, "paragraph" text, "hash" text, "target_digest" text, "source" text, "target" text, "detail" jsonb, "records" jsonb, "pages" integer, "section" text, "priority" integer)
     ON CONFLICT ("locale", "key") DO UPDATE SET "detail" = EXCLUDED."detail", "records" = EXCLUDED."records", "pages" = EXCLUDED."pages",
       "source" = EXCLUDED."source", "target" = EXCLUDED."target", "section" = EXCLUDED."section", "priority" = EXCLUDED."priority",
       "run_id" = EXCLUDED."run_id", "updated_at" = EXCLUDED."updated_at"
     RETURNING "status"`,
    [locale, runId, now, JSON.stringify(rows)],
  );
  markInboxStale([locale]);
  return result.filter((row) => row.status === "open").length;
}

type BatchResult = { cursor: string | null; processed: number; checked: number; found: number };

async function mechanicalBatch(locale: string, run: RunRow, work: WorkList): Promise<BatchResult> {
  const rules = run.rules;
  const cursor = run.cursor;
  const full = run.scope.kind === "all";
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
        rows.push(...evaluateView(rules, { locale, layer: "machine", paragraph: hash, hash, source: use.source, target, records, section: use.section, safety: use.safety }));
      }
      const found = await writeFindings(locale, run.id, rows);
      if (full) {
        await getPostgresClient().sql(
          `DELETE FROM "translationCheckFindings" WHERE "locale" = $1 AND "layer" = 'machine' AND "status" = 'open' AND "hash" = ANY($2::text[]) AND NOT ("key" = ANY($3::text[]))`,
          [locale, batch, rows.map((row) => row.key)],
        );
      }
      return { cursor: `m:${batch[batch.length - 1]}`, processed: batch.length, checked, found };
    }
  }
  const afterPage = cursor?.startsWith("a:") ? cursor.slice(2) : "";
  const pages = work.approved.filter((page) => page.key > afterPage).slice(0, APPROVED_BATCH);
  if (!pages.length) return { cursor: null, processed: 0, checked: 0, found: 0 };
  const rows = pages.flatMap((page) => page.views.flatMap((view) => evaluateView(rules, {
    locale, layer: "approved", paragraph: view.id, hash: view.hash, source: view.source, target: view.target, records: [page.record], section: view.section, safety: view.safety,
  })));
  const found = await writeFindings(locale, run.id, rows);
  if (full) {
    await getPostgresClient().sql(
      `DELETE FROM "translationCheckFindings" WHERE "locale" = $1 AND "layer" = 'approved' AND "status" = 'open'
         AND ("records"->0->>'kind') || '/' || ("records"->0->>'slug') = ANY($2::text[]) AND NOT ("key" = ANY($3::text[]))`,
      [locale, pages.map((page) => `${page.record.kind}/${page.record.slug}`), rows.map((row) => row.key)],
    );
  }
  return { cursor: `a:${pages[pages.length - 1].key}`, processed: pages.length, checked: pages.reduce((sum, page) => sum + page.views.length, 0), found };
}

type Usage = NonNullable<CheckRun["usage"]>;

async function saveProgress(run: RunRow, step: BatchResult & { total?: number; usage?: Usage; skipped?: number }): Promise<boolean> {
  const rows = await getPostgresClient().sql<{ id: string }>(
    `UPDATE "translationCheckRuns" SET "cursor" = $2, "processed" = "processed" + $3, "checked" = "checked" + $4, "found" = "found" + $5,
       "total" = COALESCE($6, "total"), "usage" = COALESCE($7::jsonb, "usage"), "skipped" = "skipped" + $9, "updated_at" = $8
     WHERE "id" = $1 AND "status" = 'running' RETURNING "id"`,
    [run.id, step.cursor, step.processed, step.checked, step.found, step.total ?? null, step.usage ? JSON.stringify(step.usage) : null, Date.now(), step.skipped ?? 0],
  );
  return rows.length > 0;
}

type Finish = { status: "done" | "failed" | "stopped"; error?: string; stopReason?: CheckStopReason; usage?: Usage };

async function finishRun(run: RunRow, finish: Finish): Promise<void> {
  const now = Date.now();
  await getPostgresClient().sql(
    `UPDATE "translationCheckRuns" SET "status" = $2, "error" = $3, "finished_at" = $4, "updated_at" = $4, "stop_reason" = $5, "usage" = COALESCE($6::jsonb, "usage")
     WHERE "id" = $1 AND "status" = 'running'`,
    [run.id, finish.status, finish.error?.slice(0, 2000) ?? null, now, finish.stopReason ?? null, finish.usage ? JSON.stringify(finish.usage) : null],
  );
  if (finish.status === "done" && run.check_kind === "mechanical" && run.scope.kind === "all") {
    await getPostgresClient().sql(
      `DELETE FROM "translationCheckFindings" WHERE "locale" = $1 AND "status" = 'open' AND "run_id" <> $2`,
      [run.locale, run.id],
    );
  }
  markInboxStale([run.locale]);
}

type ModelPage = { record: FindingRecord; paragraphs: number; requests: number; sourceChars: number; targetChars: number };

async function humanCoverage(reads: PublicDataReadAdapter, locale: string): Promise<Map<string, Set<string>>> {
  const byRecord = new Map<string, { record: FindingRecord; approvals: Map<string, ReviewSnapshot> }>();
  for (const entry of await readReviewEntries(locale, "narrative")) {
    if (!entry.approved) continue;
    const record = recordOfContext(entry.approved.context);
    if (!record) continue;
    const group = byRecord.get(recordKey(record)) ?? { record, approvals: new Map() };
    group.approvals.set(entry.sourceId, entry.approved);
    byRecord.set(recordKey(record), group);
  }
  const covered = new Map<string, Set<string>>();
  for (const [key, { record, approvals }] of [...byRecord].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const source = await readTranslationRecord(reads, record.kind, record.slug);
    if (!source) continue;
    covered.set(key, humanCoveredHashes(record.kind, segmentsOf({ ...(source as Record<string, unknown>), slug: record.slug }, record.kind), approvals));
  }
  return covered;
}

async function modelPages(reads: PublicDataReadAdapter, locale: string, scope: CheckScope): Promise<ModelPage[]> {
  const linked = await readLinkedInventory();
  const { rows } = await readLocaleSegmentRows(locale);
  const covered = await humanCoverage(reads, locale);
  const pages: ModelPage[] = [];
  for (const record of linked.records) {
    const where = { kind: record.kind, slug: record.slug };
    if (!inScope(where, scope)) continue;
    const human = covered.get(recordKey(where));
    let paragraphs = 0, sourceChars = 0, targetChars = 0;
    for (const hash of record.hashes) {
      const row = rows.get(hash);
      if (!row?.target.trim() || human?.has(hash)) continue;
      paragraphs += 1;
      sourceChars += row.source.length;
      targetChars += row.target.length;
    }
    if (!paragraphs) continue;
    const requests = Math.min(MAX_FLUENCY_CHUNKS, Math.max(1, Math.ceil((sourceChars + targetChars) / FLUENCY_CHUNK_CHARS)));
    pages.push({ record: where, paragraphs, requests, sourceChars, targetChars });
  }
  return pages.sort((a, b) => (recordKey(a.record) < recordKey(b.record) ? -1 : 1));
}

async function resumableModelRun(locale: string, scope: CheckScope): Promise<RunRow | null> {
  const rows = await getPostgresClient().sql<RunRow>(
    `SELECT * FROM "translationCheckRuns" WHERE "locale" = $1 AND "check_kind" = 'model' AND "scope" = $2::jsonb ORDER BY "requested_at" DESC LIMIT 1`,
    [locale, JSON.stringify(scope)],
  );
  const last = rows[0];
  return last && ["stopped", "failed", "cancelled"].includes(last.status) && last.cursor ? last : null;
}

export type ModelCheckPlan = ModelCheckEstimate & { pageList: FindingRecord[]; cursor: string | null };

export function spendCeiling(estimate: Pick<CostEstimate, "requests" | "usd">): { requests: number; usd: number | null } {
  return { requests: Math.ceil(estimate.requests * CHECK_SPEND_CEILING), usd: estimate.usd === null ? null : estimate.usd * CHECK_SPEND_CEILING };
}

export async function planModelCheck(reads: PublicDataReadAdapter, locale: string, scope: CheckScope): Promise<ModelCheckPlan> {
  resolveLocale(locale);
  const all = await modelPages(reads, locale, scope);
  const previous = await resumableModelRun(locale, scope);
  const cursor = previous?.cursor ?? null;
  const pages = cursor ? all.filter((page) => recordKey(page.record) > cursor) : all;
  const guide = await getPostgresClient().sql<{ approved: ReviewSnapshot | null }>(
    'SELECT "approved" FROM "translationReviewEntries" WHERE "locale" = $1 AND "scope" = \'style-guide\' AND "source_id" = $2', [locale, STYLE_GUIDE_SOURCE_ID]);
  const document = readStyleGuideSnapshot(guide[0]?.approved?.target);
  const styleGuideChars = document ? document.rules.join("\n").length : 0;
  const total = pages.reduce((sum, page) => ({
    paragraphs: sum.paragraphs + page.paragraphs, requests: sum.requests + page.requests,
    sourceChars: sum.sourceChars + page.sourceChars, targetChars: sum.targetChars + page.targetChars,
  }), { paragraphs: 0, requests: 0, sourceChars: 0, targetChars: 0 });
  const estimate = estimateModelCost({ kind: "fluency", model: FLUENCY_MODEL, styleGuideChars, ...total });
  const pageList = pages.map((page) => page.record);
  const digest = sha(JSON.stringify([scope, cursor, pageList.map(recordKey), total.paragraphs, total.requests])).slice(0, 16);
  const resume = previous && cursor ? { runId: previous.id, reviewed: all.length - pages.length } : undefined;
  return { ...estimate, digest, pages: pages.length, scope, ...(resume ? { resume } : {}), ceiling: spendCeiling(estimate), pageList, cursor };
}

export async function estimateModelCheck(reads: PublicDataReadAdapter, locale: string, scope: CheckScope): Promise<ModelCheckEstimate> {
  const { pageList: _pageList, cursor: _cursor, ...estimate } = await planModelCheck(reads, locale, scope);
  return estimate;
}

type ModelOutcome = { kind: "more" | "done" | "cancelled" } | { kind: "stopped"; reason: CheckStopReason; message: string };

const STOP_MESSAGE: Record<CheckStopReason, string> = {
  credits: "The model provider reports insufficient credits. Add credits, then start the check again for the same scope to resume.",
  "rate-limited": "The model provider is rate limiting requests. Start the check again for the same scope later to resume.",
  ceiling: `The run passed ${CHECK_SPEND_CEILING} times the approved estimate and stopped. Start the check again for the same scope to resume with a new estimate.`,
};

class CeilingReached extends Error {}

function overCeiling(run: RunRow, usage: Usage): boolean {
  const estimate = run.estimate;
  if (!estimate) return false;
  const ceiling = spendCeiling(estimate);
  if (usage.requests > ceiling.requests) return true;
  const cost = costUsd(estimate.model, usage);
  return ceiling.usd !== null && cost !== null && cost > ceiling.usd;
}

async function modelStep(reads: PublicDataReadAdapter, run: RunRow, apiKey: string, deadline: number): Promise<ModelOutcome> {
  const pages = (Array.isArray(run.pages) ? run.pages : []).slice().sort((a, b) => (recordKey(a) < recordKey(b) ? -1 : 1));
  const usage: Usage = { prompt: 0, completion: 0, requests: 0, ...(run.usage ?? {}) };
  for (const page of pages) {
    const key = recordKey(page);
    if (run.cursor && key <= run.cursor) continue;
    if (Date.now() + MODEL_PAGE_BUDGET_MS > deadline) return { kind: "more" };
    const status = await getPostgresClient().sql<{ status: string }>('SELECT "status" FROM "translationCheckRuns" WHERE "id" = $1', [run.id]);
    if (status[0]?.status !== "running") return { kind: "cancelled" };
    if (overCeiling(run, usage)) {
      await saveProgress(run, { cursor: run.cursor, processed: 0, checked: 0, found: 0, usage });
      return { kind: "stopped", reason: "ceiling", message: STOP_MESSAGE.ceiling };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new DOMException("page deadline", "TimeoutError")), MODEL_PAGE_BUDGET_MS);
    let step: BatchResult & { skipped?: number } = { cursor: key, processed: 1, checked: 0, found: 0 };
    let stop: CheckStopReason | null = null;
    try {
      const summary = await runFluencyReview({
        reads, locale: run.locale, kind: page.kind, slug: page.slug, apiKey, actor: run.requested_by,
        signal: controller.signal, recordRun: false,
        onUsage: (used) => {
          usage.prompt += used.prompt;
          usage.completion += used.completion;
          usage.requests += 1;
          if (overCeiling(run, usage)) controller.abort(new CeilingReached("ceiling"));
        },
      });
      step = { cursor: key, processed: 1, checked: summary.reviewed, found: summary.stored };
    } catch (error) {
      const reason = controller.signal.aborted ? controller.signal.reason : null;
      if (reason instanceof CeilingReached) stop = "ceiling";
      else if (reason instanceof DOMException && reason.name === "TimeoutError") step = { cursor: key, processed: 1, checked: 0, found: 0, skipped: 1 };
      else if (isInsufficientCredits(error)) stop = "credits";
      else if (error instanceof FluencyProviderError && error.providerStatus === 429) stop = "rate-limited";
      else if (!(error instanceof TranslationReviewError) || (error.status !== 404 && error.code !== "FLUENCY_REVIEW_RUNNING")) {
        await saveProgress(run, { cursor: run.cursor, processed: 0, checked: 0, found: 0, usage });
        throw error;
      }
    } finally {
      clearTimeout(timer);
    }
    if (stop) {
      await saveProgress(run, { cursor: run.cursor, processed: 0, checked: 0, found: 0, usage });
      return { kind: "stopped", reason: stop, message: STOP_MESSAGE[stop] };
    }
    if (!(await saveProgress(run, { ...step, usage }))) return { kind: "cancelled" };
    run.cursor = key;
    run.usage = usage;
  }
  return { kind: "done" };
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
            await finishRun(next, { status: "failed", error: "Missing OPENROUTER_API_KEY on the server." });
            entry.status = "failed";
            continue;
          }
          const outcome = await modelStep(reads, next, options.apiKey, deadline);
          entry.batches += 1;
          if (outcome.kind === "done") await finishRun(next, { status: "done" });
          if (outcome.kind === "stopped") {
            console.warn("[consistency-checks] run:stopped", { id: next.id, reason: outcome.reason });
            await finishRun(next, { status: "stopped", stopReason: outcome.reason, error: outcome.message });
          }
          entry.status = outcome.kind;
          if (outcome.kind === "more") { entry.status = "running"; break; }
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
          markInboxStale([next.locale]);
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
          await finishRun(next, { status: "done" });
          entry.status = "done";
        } else if (entry.status !== "cancelled") {
          entry.status = "running";
          break;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error("[consistency-checks] run:failed", { id: next.id, check: next.check_kind, message });
        await finishRun(next, { status: "failed", error: message });
        entry.status = "failed";
      }
    }
  } finally {
    await releaseTranslationWorkerLease(LEASE, owner);
    report.durationMs = Date.now() - started;
  }
  return report;
}

type StoredFinding = FindingRow & { status: string; run_id: string; found_at: string; updated_at: string; reopened_at: string | null };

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
  type GroupRow = {
    row_kind: "count" | "sample" | "checked"; rule_id: string | null; layer: CheckLayer | null; n: number | null; safety: number | null; reopened: number | null;
    key: string | null; source: string | null; target: string | null; message: string | null; section: string | null; priority: number | null; reopened_at: string | null; finished_at: string | null;
  };
  const rows = await getPostgresClient().sql<GroupRow>(
    `WITH open AS (
       SELECT "key", "rule_id", "layer", "source", "target", "detail"->>'message' AS "message", "section", "priority", "reopened_at" FROM "translationCheckFindings"
       WHERE "locale" = $1 AND "status" = 'open' AND ("rule_id", "rule_digest") IN (SELECT * FROM UNNEST($2::text[], $3::text[]))
     ), ranked AS (
       SELECT *, row_number() OVER (PARTITION BY "rule_id" ORDER BY "priority", "layer" DESC, "key") AS "rank" FROM open
     )
     SELECT 'count' AS "row_kind", "rule_id", "layer", count(*)::int AS "n", (count(*) FILTER (WHERE "priority" = 0))::int AS "safety",
       (count(*) FILTER (WHERE "reopened_at" IS NOT NULL))::int AS "reopened",
       NULL AS "key", NULL AS "source", NULL AS "target", NULL AS "message", NULL AS "section", NULL::int AS "priority", NULL AS "reopened_at", NULL AS "finished_at"
       FROM open GROUP BY "rule_id", "layer"
     UNION ALL SELECT 'sample', "rule_id", "layer", NULL, NULL, NULL, "key", "source", "target", "message", "section", "priority", "reopened_at"::text, NULL FROM ranked WHERE "rank" <= $4
     UNION ALL SELECT 'checked', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
       (SELECT max("finished_at")::text FROM "translationCheckRuns" WHERE "locale" = $1 AND "check_kind" = 'mechanical' AND "status" = 'done')`,
    [locale, ids, digests, SAMPLE_SIZE],
  );
  const counts = rows.filter((row) => row.row_kind === "count");
  if (!counts.length) return [];
  const samples = rows.filter((row) => row.row_kind === "sample");
  const checkedAt = num(rows.find((row) => row.row_kind === "checked")?.finished_at ?? null);
  return rules.flatMap((rule): CheckGroup[] => {
    const mine = counts.filter((row) => row.rule_id === rule.id);
    const machine = mine.find((row) => row.layer === "machine")?.n ?? 0;
    const approved = mine.find((row) => row.layer === "approved")?.n ?? 0;
    if (!machine && !approved) return [];
    return [{
      ruleId: rule.id, label: rule.label, kind: rule.kind, ...(rule.rule ? { rule: rule.rule } : {}), digest: rule.digest,
      count: machine + approved, machine, approved, checkedAt,
      safety: mine.reduce((sum, row) => sum + (row.safety ?? 0), 0),
      reopened: mine.reduce((sum, row) => sum + (row.reopened ?? 0), 0),
      safetyKind: SAFETY_CHECK_KINDS.has(rule.kind),
      sample: samples.filter((row) => row.rule_id === rule.id)
        .map((row) => ({
          key: row.key!, english: row.source ?? "", target: row.target ?? "", message: row.message ?? "", layer: row.layer!,
          section: row.section, safety: row.priority === 0, reopened: row.reopened_at !== null,
        })),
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
    current.set(row.key, Boolean(snapshot && snapshot.source === row.source && storedTargetRevision(snapshot.target) === row.target_digest));
  }
  return current;
}

const REOPENED_WHY = "Retranslation did not fix this. Edit it by hand in the reader and approve it, or dismiss.";

function viewOf(locale: string, row: StoredFinding, current: boolean, locked: boolean): CheckFindingView {
  const first = row.records[0];
  const href = row.layer === "approved" && first
    ? narrativeSegmentHref(locale, first.slug, row.paragraph, first.kind)
    : first ? narrativePageHref(locale, first.slug, first.kind) : "";
  const reopened = row.reopened_at !== null;
  const why = !current ? "The wording changed after the check. Run the check again."
    : row.layer === "approved" ? "A person approved this wording. Edit it in the reader and approve again, or dismiss."
      : locked ? "On a locked page. Edit it there, or dismiss."
        : reopened ? REOPENED_WHY : undefined;
  return {
    key: row.key, ruleId: row.rule_id, layer: row.layer, english: row.source, target: row.target, message: row.detail.message,
    ...(row.detail.fixed ? { fixed: row.detail.fixed } : {}),
    where: `${whereOf(row)}${row.section ? ` · ${row.section}` : ""}`, pages: row.pages, href, current, locked,
    section: row.section, safety: row.priority === 0, reopened,
    action: current && !locked && !reopened && row.layer === "machine" ? "apply" : "suggestion",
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
     ORDER BY "priority", "layer" DESC, "key" LIMIT $4 OFFSET $5`,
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
     ORDER BY "priority", "key" LIMIT $4`,
    [locale, rule.id, rule.digest, CHECK_SELECTION_MAX + 1],
  );
}

function recordOfJobSlug(jobSlug: string): FindingRecord {
  const kind = (TRANSLATION_RECORD_KINDS.find((candidate) => candidate !== "article" && jobSlug.startsWith(`${candidate}/`)) ?? "article") as TranslationRecordKind;
  return { kind, slug: kind === "article" ? jobSlug : jobSlug.slice(kind.length + 1) };
}

async function coveredOnPage(reads: PublicDataReadAdapter, locale: string, jobSlug: string, cache: Map<string, Set<string>>): Promise<Set<string>> {
  const cached = cache.get(jobSlug);
  if (cached) return cached;
  const { kind, slug } = recordOfJobSlug(jobSlug);
  const record = await readTranslationRecord(reads, kind, slug);
  let covered = new Set<string>();
  if (record) {
    const segments = segmentsOf({ ...(record as Record<string, unknown>), slug }, kind);
    const { approved } = await readPageApprovals(locale, kind, segments);
    covered = humanCoveredHashes(kind, segments, approved);
  }
  cache.set(jobSlug, covered);
  return covered;
}

async function pagesWithApprovals(locale: string): Promise<Set<string>> {
  const pages = new Set<string>();
  for (const entry of await readReviewEntries(locale, "narrative")) {
    const record = entry.approved ? recordOfContext(entry.approved.context) : null;
    if (record) pages.add(recordKey(record));
  }
  return pages;
}

export async function planApply(reads: PublicDataReadAdapter, locale: string, selection: FindingSelection): Promise<ApplyPlan> {
  resolveLocale(locale);
  const rows = await selectedFindings(locale, selection);
  if (rows.length > CHECK_SELECTION_MAX)
    throw new TranslationReviewError(`Apply at most ${CHECK_SELECTION_MAX} paragraphs at a time.`, 400, "CHECK_SELECTION_TOO_LARGE");
  const [current, locked, approvedPages] = await Promise.all([liveState(locale, rows), lockedKeys(locale), pagesWithApprovals(locale)]);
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
    if (row.reopened_at !== null) { refused.push({ key: row.key, why: REOPENED_WHY }); continue; }
    const linked = links.get(row.hash);
    const pages = linked ? [...linked] : row.pages <= row.records.length ? row.records.map(recordKey) : null;
    if (!pages) { refused.push({ key: row.key, why: "The pages that use this paragraph are not recorded yet. Retranslate once, then apply." }); continue; }
    const shownOn: string[] = [];
    for (const page of pages) {
      if (approvedPages.has(page) && (await coveredOnPage(reads, locale, page, coverage)).has(row.hash)) continue;
      shownOn.push(page);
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
