#!/usr/bin/env bun
import { createHash } from "node:crypto";
import { open, readFile, type FileHandle } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { Pool, type PoolClient } from "pg";
import { z } from "zod";

import type { QueryCtx } from "../../lib/postgres/runtime/server.ts";
import { requireRole } from "../../server/lib/auth";
import { PostgresDatabaseReader, serialExecutor } from "../../lib/postgres/runtime/db";
import { POOL_ACQUISITION_TIMEOUT_MS, setTransactionTimeouts } from "../../lib/postgres/transactionTimeouts";
import { assertDataWritesNotFrozen } from "../../lib/runtime/dataWriteFreeze";
import { assertNoCollisions, inspectGlossaryCollisions, type TranslationGlossaryRow } from "../../lib/translation/glossary";
import { projectPublicEffectPreviews } from "../../lib/data/publicData.readProjections";
import { glossaryDetailsOfRow, glossaryDetailsOfSnapshot, GLOSSARY_DETAIL_LIMITS, sameGlossaryDetails } from "../../lib/translation/glossaryDetails";
import { planGlossaryApprovals, plansNewGlossaryTerm, type ListedGlossaryTerm } from "../../lib/translation/glossaryProposalPlan";
import { glossaryReviewOptions } from "../../lib/translation/glossaryReview";
import { collectGlossaryTerms } from "../../lib/translation/glossaryTerms";
import { mutateReviewEntryInTransaction, SEGMENT_STAMP_UPGRADE_MESSAGE } from "../../lib/translation/reviewStore";
import { unsettledStampLocales } from "../../lib/translation/segmentStampGuard";
import type { ReviewSnapshot } from "../../lib/translation/reviewTypes";
import { getPublicPreviews } from "../../server/subjectiveEffects";
import { requireAdminIntentToken } from "../lib/data-ops-run-context.mjs";
import { authorizeProductionWrite, createProductionWriteCommand } from "../lib/production-write-command.mjs";
import { guardTarget } from "../postgres/targetGuard";
import { resolveLocale } from "./locales.mjs";

const OPERATION = "approve-glossary-drafts";
const INTENT = "editorArticleWrite";
const REASON_MAX = 500;
const ROWS_READ = 'SELECT * FROM "public"."translationGlossary" WHERE "locale" = $1 AND lower("term") = ANY($2::text[]) ORDER BY "term"';
const ROWS_LOCK = `${ROWS_READ} FOR UPDATE`;
const LOCALE_STAMPS = 'SELECT "term", "updated_at" FROM "public"."translationGlossary" WHERE "locale" = $1 ORDER BY "term"';
const ENTRIES_READ = `SELECT * FROM "public"."translationReviewEntries" WHERE "locale" = $1 AND "scope" = 'glossary' AND lower("source_id") = ANY($2::text[]) ORDER BY "source_id"`;
const ENTRIES_LOCK = `${ENTRIES_READ} FOR UPDATE`;
const text = (max: number) => z.string().min(1).max(max).refine(
  (value) => value === value.trim() && !/[\u0000-\u001f\u007f\uD800-\uDFFF]/u.test(value),
  "Must be trimmed text without controls or unpaired surrogates",
);
const planSchema = z.strictObject({
  locale: text(32),
  note: z.string().optional(),
  changes: z.array(z.strictObject({
    term: text(200),
    current: text(400).nullable().optional(),
    proposed: text(400),
    reason: text(1000),
    variants: z.array(text(GLOSSARY_DETAIL_LIMITS.variantChars)).max(GLOSSARY_DETAIL_LIMITS.variants).optional(),
    usageNote: z.string().max(GLOSSARY_DETAIL_LIMITS.usageNoteChars).optional(),
    reference: z.string().max(GLOSSARY_DETAIL_LIMITS.referenceChars).optional(),
    labelOnly: z.boolean().optional(),
    matchCase: z.enum(["auto", "exact", "any"]).optional(),
    replaceDraft: text(400).optional(),
  })).min(1).max(200),
});

type StoredRow = { term: string; target: string; kind: string; status: string; updated_at: string; reviewed_by: string | null; variants: unknown; usage_note: string; reference: string; label_only: boolean; match_case?: string | null };
type StoredEntry = { source_id: string; revision: string | number; draft: ReviewSnapshot | null; approved: ReviewSnapshot | null };
const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const readerCtx = (client: PoolClient) => ({ db: new PostgresDatabaseReader(serialExecutor(client), new Map()) }) as unknown as QueryCtx;

async function authorize(client: PoolClient, actorEmail: string) {
  const { token } = requireAdminIntentToken(INTENT, { allowLegacy: false });
  await client.query('SELECT "_id" FROM "public"."memberships" WHERE "email" = $1 FOR SHARE', [actorEmail]);
  await requireRole(readerCtx(client), { apiKey: token, actorEmail, adminIntent: INTENT }, "admin");
}

async function listedTerms(client: PoolClient): Promise<ListedGlossaryTerm[]> {
  const ctx = readerCtx(client);
  return collectGlossaryTerms({ getPublicEffects: async () => projectPublicEffectPreviews(await getPublicPreviews._handler(ctx, {})) });
}

function glossaryRowOf(row: StoredRow): TranslationGlossaryRow {
  const details = glossaryDetailsOfRow(row);
  return { ...row, updated_at: Number(row.updated_at), variants: details.variants, usage_note: details.usageNote, reference: details.reference, label_only: details.labelOnly, match_case: details.matchCase } as unknown as TranslationGlossaryRow;
}

function followUpCommand(locale: string, terms: readonly string[], deployment: string) {
  return `DATA_BACKEND=postgres bun --preload ./scripts/postgres/preload-server-only.ts scripts/translation/live-mirror.ts enqueue --locale=${locale} ${terms.map((term) => `--term=${JSON.stringify(term)}`).join(" ")} --target "$TARGET_POSTGRES_URL" --allow-remote --write --confirm-write=live-mirror-enqueue --expected-deployment=${deployment}`;
}

async function appendJournal(file: FileHandle, record: unknown) {
  await file.writeFile(`${JSON.stringify(record)}\n`);
  await file.sync();
}

async function main() {
  const { values } = parseArgs({
    strict: true,
    options: {
      locale: { type: "string" },
      plan: { type: "string" },
      reason: { type: "string" },
      target: { type: "string" },
      "allow-remote": { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      write: { type: "boolean", default: false },
      "confirm-write": { type: "string" },
      "expected-deployment": { type: "string" },
      "confirm-plan": { type: "string" },
      "confirm-collisions": { type: "string" },
      "actor-email": { type: "string" },
      "recovery-out": { type: "string" },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) {
    console.log(`Usage: translate:glossary:approve-drafts --locale <code> --plan <changes.json> --reason <note> --actor-email <admin> --target <postgres-url> [--dry-run]\nApproves the waiting workbench drafts that a reviewed plan describes, through the same review transition the workbench uses. A change is approvable only when the live wording still equals current, a draft is waiting, and that draft's wording and details equal the plan (omitted details carry forward from the live row). A change with "current": null approves a new term: the code must list it, its row must still be an unapproved draft, and the waiting draft must equal the plan (omitted details are empty). One blocked row refuses the whole write. replaceDraft is ignored. The dry run previews the retranslation (stored paragraphs and pages). After the commit the write queues those records in one bulk run through the same function the workbench approval uses, and the worker sends only the paragraphs whose stamp changed. If queueing fails, the approval stays committed and the script prints the exact live-mirror.ts enqueue --term command to run. While the locale still has unstamped rows that are current under the language digest (translate:segment-stamps has not run since the last deploy), the write is refused: translation storage upgrade in progress.\nThe planDigest covers the actor and the reason, so pass the same --actor-email and --reason to the dry run.\nWrites additionally require --write --confirm-write=${OPERATION} --expected-deployment=<host/database> --confirm-plan=<dry-run planDigest> --recovery-out=<new journal>, and --confirm-collisions=<dry-run collisionConfirmation> when the dry run lists shared renderings.`);
    return;
  }
  const command = createProductionWriteCommand({ operation: OPERATION, loadsEnvLocal: false });
  if (command.backend !== "postgres") throw new Error("Set DATA_BACKEND=postgres explicitly");
  if (!command.targetUrl) throw new Error("Pass --target <postgres-url> or set TARGET_POSTGRES_URL");
  if (values.write && values["dry-run"]) throw new Error("--write and --dry-run cannot be combined");
  const target = new URL(command.targetUrl);
  if ([...target.searchParams.keys()].some((name) => name !== "sslmode")) {
    throw new Error("Only sslmode is permitted in target URL query parameters");
  }
  guardTarget(command.targetUrl, values["allow-remote"]);
  const locale = values.locale?.trim() ?? "";
  if (!locale || locale === "en" || resolveLocale(locale).code !== locale) throw new Error("Pass --locale <code> for one translation locale");
  const actorEmail = values["actor-email"]?.trim().toLowerCase() || null;
  if (values.write) {
    authorizeProductionWrite(command);
    requireAdminIntentToken(INTENT, { allowLegacy: false });
    if (!actorEmail || !values["recovery-out"] || !/^[a-f0-9]{64}$/.test(values["confirm-plan"] ?? "")) {
      throw new Error("Writes require --actor-email, --recovery-out, and the dry-run --confirm-plan digest");
    }
  }
  const note = values.reason?.trim() ?? "";
  if (!note || note.length > REASON_MAX) throw new Error(`Pass --reason <note> of 1 to ${REASON_MAX} characters for the review history`);
  if (!values.plan) throw new Error("Pass --plan <path> to the reviewed JSON list of { term, current, proposed, reason } changes");
  const bytes = await readFile(values.plan);
  const document = planSchema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  if (document.locale !== locale) throw new Error(`${values.plan}: locale does not match ${locale}`);
  process.env.POSTGRES_POOLED_URL = command.targetUrl;
  delete process.env.POSTGRES_DIRECT_URL;
  const impactApi = await import("../../lib/translation/glossaryImpact");
  const { loadGlosses } = await import("../../lib/translation/glossaryGloss");
  const { getPostgresClient } = await import("../../lib/postgres/runtime/backend");
  const pool = new Pool({ connectionString: command.targetUrl, max: 1, connectionTimeoutMillis: POOL_ACQUISITION_TIMEOUT_MS });
  let journal: FileHandle | undefined;
  let commitStarted = false;
  let committed = false;
  try {
    const client = await pool.connect();
    try {
      await client.query(values.write ? "BEGIN ISOLATION LEVEL SERIALIZABLE" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      await setTransactionTimeouts(client);
      await client.query("SET LOCAL search_path = public, pg_catalog");
      const identity = (await client.query<{ database: string }>("SELECT current_database() AS database")).rows[0];
      const endpoint = { host: target.hostname, port: target.port || "5432", database: decodeURIComponent(target.pathname.slice(1)) };
      if (identity.database !== endpoint.database) throw new Error("Connected database does not match explicit target");
      if (values.write) {
        await authorize(client, actorEmail!);
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`translation-glossary:${locale}`]);
      }
      const tx = serialExecutor(client);
      const terms = [...new Set(document.changes.map((change) => change.term.toLowerCase()))];
      const stamps = new Map((await client.query<{ term: string; updated_at: string }>(LOCALE_STAMPS, [locale])).rows.map((row) => [row.term, Number(row.updated_at)]));
      const rows = (await client.query<StoredRow>(values.write ? ROWS_LOCK : ROWS_READ, [locale, terms])).rows;
      const entries = (await client.query<StoredEntry>(values.write ? ENTRIES_LOCK : ENTRIES_READ, [locale, terms])).rows;
      const listed = plansNewGlossaryTerm(document.changes) ? await listedTerms(client) : [];
      const { planned, blocked } = planGlossaryApprovals(
        document.changes,
        rows.map((row) => ({ term: row.term, target: row.target, kind: row.kind, status: row.status, updatedAt: Number(row.updated_at), details: glossaryDetailsOfRow(row) })),
        entries.map((entry) => ({ sourceId: entry.source_id, revision: Number(entry.revision), draft: entry.draft ? { target: entry.draft.target, context: entry.draft.context, details: glossaryDetailsOfSnapshot(entry.draft) } : null, approved: entry.approved })),
        listed,
      );
      const candidates = planned.map(({ term, proposed, kind }) => ({ term, target: proposed, kind }));
      const collisions = await inspectGlossaryCollisions(locale, candidates, tx);
      const storageUpgrade = (await unsettledStampLocales(tx, [locale])).length > 0;
      const plan = {
        operation: OPERATION,
        target: endpoint,
        deployment: command.deploymentFingerprint,
        locale,
        actorEmail,
        reason: { kind: "terminology", note },
        file: { sha256: digest(bytes), count: document.changes.length },
        changes: planned.map(({ term, kind, creates, current, currentDetails, proposed, details, updatedAt, reviewRevision }) => ({ term, action: creates ? "approve-new-term" : "approve-change", kind, live: creates ? null : { target: current, details: currentDetails }, approve: { target: proposed, details }, updatedAt, reviewRevision })),
        blocked,
        collisions: collisions.collisions,
        collisionConfirmation: collisions.collisions.length ? collisions.collisionConfirmation : null,
        localeRows: stamps.size,
        storageUpgrade,
        totals: { approve: planned.length, newTerms: planned.filter(({ creates }) => creates).length, blocked: blocked.length, saveDraft: 0, enqueue: "affected records, queued after commit" },
      };
      const planDigest = digest(JSON.stringify(plan));
      console.log(JSON.stringify({ mode: values.write ? "write-requested" : "dry-run", ...plan, planDigest }, null, 2));
      const glosses = await loadGlosses();
      const beforeRows = new Map(rows.map((row) => [row.term, glossaryRowOf(row)]));
      const preview = await impactApi.glossaryChangeImpact(locale, planned.map((change) => {
        const live = beforeRows.get(change.term);
        return {
          term: change.term,
          previous: live && live.status === "approved" ? impactApi.glossaryPromptOf(live, glosses) : null,
          next: impactApi.glossaryPromptOf({ term: change.term, target: change.proposed, kind: change.kind, variants: change.details.variants, usage_note: change.details.usageNote, label_only: change.details.labelOnly, match_case: change.details.matchCase }, glosses),
        };
      }));
      console.log(`Retranslation preview: ${preview.total.segments} stored paragraph(s) on ${preview.total.pages} page(s) would be queued in one bulk run after the commit${preview.linked ? "" : " (pages found by rescanning public records; no complete stamp backfill is recorded)"}.`);
      if (storageUpgrade) console.log(`Refused while unstamped rows remain: ${SEGMENT_STAMP_UPGRADE_MESSAGE} Run translate:segment-stamps for ${locale} first.`);
      if (!values.write) {
        await client.query("ROLLBACK");
        return;
      }
      if (blocked.length > 0) throw new Error(`Refusing to write: ${blocked.length} plan rows are blocked`);
      if (storageUpgrade) throw new Error(`Refusing to write: ${SEGMENT_STAMP_UPGRADE_MESSAGE}`);
      if (planned.length === 0) throw new Error("Refusing to write: the plan approves nothing");
      if (values["confirm-plan"] !== planDigest) throw new Error("Plan changed or was not reviewed. Run dry-run and review the new digest");
      if (collisions.collisions.length > 0 && values["confirm-collisions"] !== collisions.collisionConfirmation) {
        throw new Error("Shared renderings need --confirm-collisions=<collisionConfirmation> from the dry run");
      }
      journal = await open(values["recovery-out"]!, "wx", 0o600);
      await appendJournal(journal, { state: "prepared", planDigest, plan, actorEmail, before: { rows, entries } });
      const directory = await open(path.dirname(path.resolve(values["recovery-out"]!)), "r");
      try { await directory.sync(); } finally { await directory.close(); }
      authorizeProductionWrite(command);
      await assertNoCollisions(locale, candidates, values["confirm-collisions"], tx);
      const byTerm = new Map(rows.map((row) => [row.term, row]));
      const waiting = new Map(entries.map((entry) => [entry.source_id, entry.draft]));
      for (const change of planned) {
        const row = byTerm.get(change.term)!;
        const details = glossaryDetailsOfRow(row);
        await mutateReviewEntryInTransaction(
          tx,
          {
            locale,
            scope: "glossary",
            sourceId: change.term,
            source: change.term,
            context: change.kind,
            expectedRevision: change.reviewRevision,
            action: "approve",
            actor: actorEmail!,
            reason: { kind: "terminology", note },
          },
          glossaryReviewOptions(
            locale,
            { term: row.term, target: row.target, kind: row.kind, status: change.creates ? "draft" : "approved", updated_at: Number(row.updated_at), variants: details.variants, usage_note: details.usageNote, reference: details.reference, label_only: details.labelOnly, match_case: details.matchCase },
            actorEmail!,
            "approve",
            waiting.get(change.term),
          ),
        );
      }
      const savedEntries = (await client.query<StoredEntry>(ENTRIES_READ, [locale, terms])).rows;
      const liveRows = (await client.query<StoredRow>(ROWS_READ, [locale, terms])).rows;
      const after = new Map((await client.query<{ term: string; updated_at: string }>(LOCALE_STAMPS, [locale])).rows.map((row) => [row.term, Number(row.updated_at)]));
      const saved = new Map(savedEntries.map((entry) => [entry.source_id, entry]));
      const live = new Map(liveRows.map((row) => [row.term, row]));
      for (const change of planned) {
        const entry = saved.get(change.term);
        const row = live.get(change.term);
        if (!row || row.target !== change.proposed || row.kind !== change.kind || row.status !== "approved" || row.reviewed_by !== actorEmail || !sameGlossaryDetails(glossaryDetailsOfRow(row), change.details) || !(Number(row.updated_at) > change.updatedAt)) {
          throw new Error(`Live wording for ${change.term} differs from the reviewed plan after approval; rolling back`);
        }
        if (!entry || entry.draft !== null || Number(entry.revision) !== change.reviewRevision + 1 || entry.approved?.target !== change.proposed || entry.approved.context !== change.kind || !sameGlossaryDetails(glossaryDetailsOfSnapshot(entry.approved), change.details)) {
          throw new Error(`Review entry for ${change.term} differs from the reviewed plan after approval; rolling back`);
        }
      }
      const approvedTerms = new Set(planned.map(({ term }) => term));
      const outside = [...new Set([...stamps.keys(), ...after.keys()])].filter((term) => !approvedTerms.has(term) && stamps.get(term) !== after.get(term));
      if (outside.length > 0 || after.size !== stamps.size) {
        throw new Error(`Glossary rows outside the plan changed during the write (${outside.length}); rolling back`);
      }
      await appendJournal(journal, { state: "approved-uncommitted", entries: savedEntries, rows: liveRows });
      assertDataWritesNotFrozen(OPERATION);
      commitStarted = true;
      await client.query("COMMIT");
      committed = true;
      await appendJournal(journal, { state: "committed", approved: planned.length });
      const approvedList = planned.map(({ term }) => term);
      const retranslation = await impactApi.queueApprovedTerms(locale, rows.map(glossaryRowOf), approvedList);
      await appendJournal(journal, { state: "retranslation", retranslation });
      console.log(JSON.stringify({ state: "committed", approved: planned.length, retranslation, recoveryFile: path.resolve(values["recovery-out"]!), terms: approvedList }));
      if (retranslation.status === "pending") {
        console.log(`Retranslation was not queued (${retranslation.reason}). It affects about ${preview.total.segments} stored paragraph(s) on ${preview.total.pages} page(s). Queue it with:\n  ${followUpCommand(locale, approvedList, command.deploymentFingerprint)}`);
        process.exitCode = 2;
      }
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      if (journal) {
        await appendJournal(journal, { state: committed ? "committed-report-failed" : commitStarted ? "commit-unknown" : "rolled-back" }).catch(() => {});
      }
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await journal?.close();
    await pool.end();
    await getPostgresClient().end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message.replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "[redacted Postgres URL]"));
  process.exitCode = 1;
});
