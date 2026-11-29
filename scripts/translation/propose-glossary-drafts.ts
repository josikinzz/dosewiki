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
import { projectPublicEffectPreviews } from "../../lib/data/publicData.readProjections";
import { glossaryDetailsForSnapshot, glossaryDetailsOfRow, glossaryDetailsOfSnapshot, GLOSSARY_DETAIL_LIMITS, sameGlossaryDetails } from "../../lib/translation/glossaryDetails";
import { planGlossaryProposals, plansNewGlossaryTerm, type ListedGlossaryTerm } from "../../lib/translation/glossaryProposalPlan";
import { saveGlossaryImportDraft } from "../../lib/translation/glossaryReview";
import { collectGlossaryTerms } from "../../lib/translation/glossaryTerms";
import { mutateReviewEntryInTransaction } from "../../lib/translation/reviewStore";
import type { ReviewSnapshot } from "../../lib/translation/reviewTypes";
import { getPublicPreviews } from "../../server/subjectiveEffects";
import { requireAdminIntentToken } from "../lib/data-ops-run-context.mjs";
import { authorizeProductionWrite, createProductionWriteCommand } from "../lib/production-write-command.mjs";
import { guardTarget } from "../postgres/targetGuard";
import { resolveLocale } from "./locales.mjs";

const OPERATION = "propose-glossary-drafts";
const INTENT = "editorArticleWrite";
const ROWS_READ = 'SELECT "term", "target", "kind", "status", "source", "updated_at", "variants", "usage_note", "reference", "label_only", "match_case" FROM "public"."translationGlossary" WHERE "locale" = $1 AND lower("term") = ANY($2::text[]) ORDER BY "term"';
const ROWS_LOCK = `${ROWS_READ} FOR UPDATE`;
const ENTRIES_READ = `SELECT "source_id", "revision", "draft", "approved" FROM "public"."translationReviewEntries" WHERE "locale" = $1 AND "scope" = 'glossary' AND lower("source_id") = ANY($2::text[]) ORDER BY "source_id"`;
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

type StoredRow = { term: string; target: string; kind: string; status: string; source: string; updated_at: string; variants: unknown; usage_note: string; reference: string; label_only: boolean; match_case: string };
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
      target: { type: "string" },
      "allow-remote": { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      write: { type: "boolean", default: false },
      "confirm-write": { type: "string" },
      "expected-deployment": { type: "string" },
      "confirm-plan": { type: "string" },
      "actor-email": { type: "string" },
      "recovery-out": { type: "string" },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) {
    console.log(`Usage: translate:glossary:propose-drafts --locale <code> --plan <changes.json> --target <postgres-url> [--dry-run]\nSaves each proposed wording and its details (variants, usageNote, reference, labelOnly, matchCase) as a workbench draft on an approved glossary term. Omitted details keep their current value. Live wording does not change until a reviewer approves the draft. A row with a waiting draft is refused unless the change names that draft's exact rendering in replaceDraft.\nA change with "current": null (or no current) introduces a term the code lists but this locale has no row for: it creates a draft row through the same path as the workbench CSV import, so the term feeds no prompt until a reviewer approves it. Omitted details start empty.\nWrites additionally require --write --confirm-write=${OPERATION} --expected-deployment=<host/database> --confirm-plan=<dry-run planDigest> --actor-email=<admin> --recovery-out=<new journal>.`);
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
  const actorEmail = values["actor-email"]?.trim().toLowerCase();
  if (values.write) {
    authorizeProductionWrite(command);
    requireAdminIntentToken(INTENT, { allowLegacy: false });
    if (!actorEmail || !values["recovery-out"] || !/^[a-f0-9]{64}$/.test(values["confirm-plan"] ?? "")) {
      throw new Error("Writes require --actor-email, --recovery-out, and the dry-run --confirm-plan digest");
    }
  }
  if (!values.plan) throw new Error("Pass --plan <path> to the reviewed JSON list of { term, current, proposed, reason } changes");
  const bytes = await readFile(values.plan);
  const document = planSchema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  if (document.locale !== locale) throw new Error(`${values.plan}: locale does not match ${locale}`);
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
      const terms = [...new Set(document.changes.map((change) => change.term.toLowerCase()))];
      const rows = (await client.query<StoredRow>(values.write ? ROWS_LOCK : ROWS_READ, [locale, terms])).rows;
      const entries = (await client.query<StoredEntry>(ENTRIES_READ, [locale, terms])).rows;
      const listed = plansNewGlossaryTerm(document.changes) ? await listedTerms(client) : [];
      const { planned, blocked } = planGlossaryProposals(
        document.changes,
        rows.map((row) => ({ term: row.term, target: row.target, kind: row.kind, status: row.status, updatedAt: Number(row.updated_at), details: glossaryDetailsOfRow(row) })),
        entries.map((entry) => ({ sourceId: entry.source_id, revision: Number(entry.revision), draft: entry.draft ? { target: entry.draft.target, details: glossaryDetailsOfSnapshot(entry.draft) } : null, approved: entry.approved })),
        listed,
      );
      const created = planned.filter((change) => change.creates);
      const plan = {
        operation: OPERATION,
        target: endpoint,
        deployment: command.deploymentFingerprint,
        locale,
        file: { sha256: digest(bytes), count: document.changes.length },
        changes: planned.map(({ term, creates, kind, current, proposed, updatedAt, reviewRevision, currentDetails, details, replacesDraft }) => ({ term, action: creates ? "create-draft-row" : "save-draft", kind, current, proposed, updatedAt, reviewRevision, currentDetails, details, replacesDraft })),
        blocked,
        totals: { saveDraft: planned.length, createRow: created.length, blocked: blocked.length, approve: 0, liveWordingChanged: 0, enqueue: 0 },
      };
      const planDigest = digest(JSON.stringify(plan));
      console.log(JSON.stringify({ mode: values.write ? "write-requested" : "dry-run", ...plan, planDigest }, null, 2));
      if (!values.write) {
        await client.query("ROLLBACK");
        return;
      }
      if (blocked.length > 0) throw new Error(`Refusing to write: ${blocked.length} plan rows are blocked`);
      if (values["confirm-plan"] !== planDigest) throw new Error("Plan changed or was not reviewed. Run dry-run and review the new digest");
      journal = await open(values["recovery-out"]!, "wx", 0o600);
      await appendJournal(journal, { state: "prepared", planDigest, plan, actorEmail, before: { rows, entries } });
      const directory = await open(path.dirname(path.resolve(values["recovery-out"]!)), "r");
      try { await directory.sync(); } finally { await directory.close(); }
      authorizeProductionWrite(command);
      const tx = serialExecutor(client);
      for (const change of planned) {
        if (change.creates) {
          await saveGlossaryImportDraft(tx, locale, {
            proposed: { term: change.term, target: change.proposed, kind: change.kind },
            current: undefined,
            reviewRevision: change.reviewRevision,
            details: change.details,
            actor: actorEmail!,
            now: Date.now(),
            reason: { kind: "terminology", note: change.reason },
          });
          continue;
        }
        await mutateReviewEntryInTransaction(
          tx,
          {
            locale,
            scope: "glossary",
            sourceId: change.term,
            source: change.term,
            context: change.kind,
            target: change.proposed,
            glossary: change.details,
            expectedRevision: change.reviewRevision,
            action: "save",
            actor: actorEmail!,
            reason: { kind: "terminology", note: change.reason },
          },
          { seedApproved: { source: change.term, target: change.current!, context: change.kind, ...glossaryDetailsForSnapshot(change.currentDetails) } },
        );
      }
      const savedEntries = (await client.query<StoredEntry>(ENTRIES_READ, [locale, terms])).rows;
      const liveRows = (await client.query<StoredRow>(ROWS_READ, [locale, terms])).rows;
      const saved = new Map(savedEntries.map((entry) => [entry.source_id, entry]));
      const live = new Map(liveRows.map((row) => [row.term, row]));
      for (const change of planned) {
        const entry = saved.get(change.term);
        const row = live.get(change.term);
        if (entry?.draft?.target !== change.proposed || !sameGlossaryDetails(glossaryDetailsOfSnapshot(entry.draft), change.details) || Number(entry.revision) !== change.reviewRevision + 1) {
          throw new Error(`Saved draft for ${change.term} differs from the reviewed plan; rolling back`);
        }
        if (change.creates) {
          if (entry.approved !== null || row?.status !== "draft" || row.source !== "human" || row.target !== change.proposed || row.kind !== change.kind) {
            throw new Error(`New draft row for ${change.term} differs from the reviewed plan; rolling back`);
          }
          continue;
        }
        if (row?.target !== change.current || !sameGlossaryDetails(glossaryDetailsOfRow(row), change.currentDetails) || Number(row.updated_at) !== change.updatedAt || row.status !== "approved") {
          throw new Error(`Live wording for ${change.term} changed during the write; rolling back`);
        }
      }
      await appendJournal(journal, { state: "saved-uncommitted", entries: savedEntries });
      assertDataWritesNotFrozen(OPERATION);
      commitStarted = true;
      await client.query("COMMIT");
      committed = true;
      await appendJournal(journal, { state: "committed", drafts: planned.length, createdRows: created.length });
      console.log(JSON.stringify({ state: "committed", drafts: planned.length, createdRows: created.length, liveWordingChanged: 0, recoveryFile: path.resolve(values["recovery-out"]!), terms: planned.map(({ term }) => term) }));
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
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message.replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "[redacted Postgres URL]"));
  process.exitCode = 1;
});
