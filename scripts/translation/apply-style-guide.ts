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
import { approvedStyleGuide } from "../../lib/translation/approvedStyleGuide";
import { CORRECTION_REASON_KINDS, isCorrectionReasonKind, REVIEW_REASON_NOTE_MAX, type ReviewReason } from "../../lib/translation/reviewReason";
import { parseStyleGuideDraft, writeStyleGuideInTransaction } from "../../lib/translation/styleGuide";
import { readStyleGuideSnapshot, STYLE_GUIDE_SOURCE_ID, type StyleGuideDocument, type StyleGuideExample } from "../../lib/translation/styleGuideTypes";
import type { ReviewSnapshot } from "../../lib/translation/reviewTypes";
import { requireAdminIntentToken } from "../lib/data-ops-run-context.mjs";
import { authorizeProductionWrite, createProductionWriteCommand } from "../lib/production-write-command.mjs";
import { guardTarget } from "../postgres/targetGuard";
import { resolveLocale } from "./locales.mjs";

const OPERATION = "apply-style-guide";
const INTENT = "editorArticleWrite";
const ENTRY_READ = `SELECT "revision", "draft", "approved" FROM "public"."translationReviewEntries" WHERE "locale" = $1 AND "scope" = 'style-guide' AND "source_id" = $2`;
const ENTRY_LOCK = `${ENTRY_READ} FOR UPDATE`;
const SEGMENT_COUNT = 'SELECT count(*)::int AS "count", (count(*) FILTER (WHERE "segment_version" IS NULL))::int AS "unstamped" FROM "public"."translationSegments" WHERE "locale" = $1';
const fileSchema = z.strictObject({
  locale: z.string().min(1).max(32),
  note: z.string().optional(),
  rules: z.array(z.string()),
  examples: z.array(z.strictObject({
    source: z.string().optional(),
    before: z.string(),
    after: z.string(),
    why: z.string(),
  })),
});

type StoredEntry = { revision: string | number; draft: ReviewSnapshot | null; approved: ReviewSnapshot | null };
type InputExample = z.infer<typeof fileSchema>["examples"][number];
const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const contentKey = (example: Pick<StyleGuideExample, "source" | "before" | "after" | "why">) =>
  JSON.stringify([example.source?.trim() ?? "", example.before.trim(), example.after.trim(), example.why.trim()]);
const describe = (document: StyleGuideDocument | null) => document ? { rules: document.rules.length, examples: document.examples.length, checks: document.checks?.length ?? null } : null;
const contentOf = (document: StyleGuideDocument) => JSON.stringify({ rules: document.rules, examples: document.examples.map(contentKey) });
const revisionOf = (document: StyleGuideDocument) =>
  approvedStyleGuide({ approved: { source: STYLE_GUIDE_SOURCE_ID, context: "", target: JSON.stringify(document) } })?.revision ?? null;

async function authorize(client: PoolClient, actorEmail: string) {
  const { token } = requireAdminIntentToken(INTENT, { allowLegacy: false });
  await client.query('SELECT "_id" FROM "public"."memberships" WHERE "email" = $1 FOR SHARE', [actorEmail]);
  const ctx = { db: new PostgresDatabaseReader(serialExecutor(client), new Map()) } as unknown as QueryCtx;
  await requireRole(ctx, { apiKey: token, actorEmail, adminIntent: INTENT }, "admin");
}

async function appendJournal(file: FileHandle, record: unknown) {
  await file.writeFile(`${JSON.stringify(record)}\n`);
  await file.sync();
}

function problemsOf(rules: readonly string[], examples: readonly InputExample[]): string[] {
  const problems: string[] = [];
  const check = (label: string, raw: unknown) => {
    try {
      parseStyleGuideDraft(raw);
    } catch (error) {
      problems.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  rules.forEach((rule, index) => check(`rules[${index}]`, { rules: [rule], examples: [] }));
  examples.forEach((example, index) => check(`examples[${index}]`, { rules: [], examples: [example] }));
  if (problems.length === 0) check("document", { rules, examples });
  return problems;
}

function carryForward(examples: readonly InputExample[], stored: readonly StyleGuideExample[]): (InputExample & Partial<Pick<StyleGuideExample, "id" | "addedAt" | "origin">>)[] {
  const known = new Map(stored.map((example) => [contentKey(example), example]));
  return examples.map((example) => {
    const match = known.get(contentKey(example));
    return match ? { ...example, id: match.id, addedAt: match.addedAt, ...(match.origin ? { origin: match.origin } : {}) } : example;
  });
}

async function main() {
  const { values } = parseArgs({
    strict: true,
    options: {
      locale: { type: "string" },
      guide: { type: "string" },
      save: { type: "boolean", default: false },
      approve: { type: "boolean", default: false },
      reason: { type: "string" },
      "reason-kind": { type: "string", default: "fluency" },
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
    console.log(`Usage: translate:style-guide:apply --locale <code> --guide <guide.json> (--save | --approve | --save --approve) --reason <note> [--reason-kind ${CORRECTION_REASON_KINDS.join("|")}] --actor-email <admin> --target <postgres-url> [--dry-run]\nSaves a reviewed { locale, rules, examples: [{ source?, before, after, why }], note? } file as the locale's style guide draft, approves it, or both in one transaction, through the same store functions as the workbench. --approve alone approves only a waiting draft whose content equals the file. Examples whose content matches a stored example keep its id, time, and origin. Approving a changed guide reaches every new request but changes no segment stamp, so stored segments stay current; only segments without a stamp (not yet backfilled) read as stale. Nothing is enqueued; use live-mirror.ts enqueue --reapply to apply a guide wholesale.\nThe planDigest covers the actions, the actor, and the reason, so pass the same --save/--approve, --actor-email, and --reason to the dry run.\nWrites additionally require --write --confirm-write=${OPERATION} --expected-deployment=<host/database> --confirm-plan=<dry-run planDigest> --recovery-out=<new journal>.`);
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
  if (!values.save && !values.approve) throw new Error("Pass --save, --approve, or both");
  const note = values.reason?.trim() ?? "";
  if (!note || note.length > REVIEW_REASON_NOTE_MAX) throw new Error(`Pass --reason <note> of 1 to ${REVIEW_REASON_NOTE_MAX} characters for the review history`);
  const reasonKind = values["reason-kind"] ?? "fluency";
  if (!isCorrectionReasonKind(reasonKind)) throw new Error(`--reason-kind must be one of ${CORRECTION_REASON_KINDS.join(", ")}`);
  const reason: ReviewReason = { kind: reasonKind, note };
  if (!values.guide) throw new Error("Pass --guide <path> to the reviewed style guide JSON");
  const bytes = await readFile(values.guide);
  const file = fileSchema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  if (file.locale !== locale) throw new Error(`${values.guide}: locale does not match ${locale}`);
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
      if (values.write) await authorize(client, actorEmail!);
      const stored = (await client.query<StoredEntry>(values.write ? ENTRY_LOCK : ENTRY_READ, [locale, STYLE_GUIDE_SOURCE_ID])).rows[0] ?? null;
      const revision = stored ? Number(stored.revision) : 0;
      const draft = readStyleGuideSnapshot(stored?.draft?.target);
      const approved = readStyleGuideSnapshot(stored?.approved?.target);
      const currentApproved = approvedStyleGuide(stored);
      const counted = (await client.query<{ count: number; unstamped: number }>(SEGMENT_COUNT, [locale])).rows[0];
      const segments = counted?.count ?? 0;
      const unstamped = counted?.unstamped ?? 0;
      const problems = problemsOf(file.rules, file.examples);
      const resolved = carryForward(file.examples, [...(approved?.examples ?? []), ...(draft?.examples ?? [])]);
      const keptChecks = draft?.checks ?? approved?.checks;
      const proposed = problems.length === 0 ? parseStyleGuideDraft({ rules: file.rules, examples: resolved, ...(keptChecks ? { checks: keptChecks } : {}) }) : null;
      const blocked: string[] = [...problems];
      if (values.approve && !values.save) {
        if (!stored?.draft) blocked.push("No style guide draft is waiting; pass --save --approve to save and approve the file.");
        else if (!draft) blocked.push("The waiting draft is unreadable.");
        else if (proposed && stored.draft.target !== JSON.stringify(proposed)) blocked.push("The waiting draft differs from the file; review the draft or pass --save --approve.");
      }
      const proposedContent = proposed ? contentOf(proposed) : null;
      const allCarried = resolved.every((example) => example.addedAt !== undefined);
      const approvalChangesGuide = proposed !== null && !(allCarried && revisionOf(proposed) === (currentApproved?.revision ?? null));
      const plan = {
        operation: OPERATION,
        target: endpoint,
        deployment: command.deploymentFingerprint,
        locale,
        actorEmail,
        reason,
        actions: { save: values.save, approve: values.approve },
        file: { sha256: digest(bytes), rules: file.rules.length, examples: file.examples.length },
        current: {
          entryRevision: revision,
          draft: describe(draft),
          draftSha256: stored?.draft ? digest(stored.draft.target) : null,
          approved: describe(approved),
          approvedSha256: stored?.approved ? digest(stored.approved.target) : null,
          approvedRevision: currentApproved?.revision ?? null,
        },
        proposed: proposed ? {
          ...describe(proposed),
          rules: proposed.rules,
          examples: resolved.map((example, index) => ({ keeps: example.id ?? null, ...proposed.examples[index], id: undefined, addedAt: undefined })),
        } : null,
        problems,
        blocked,
        approvalChangesGuide,
      };
      const planDigest = digest(JSON.stringify(plan));
      const stale = { storedSegments: segments, staleIfApproved: approvalChangesGuide ? unstamped : 0 };
      console.log(JSON.stringify({ mode: values.write ? "write-requested" : "dry-run", ...plan, ...stale, planDigest }, null, 2));
      if (!values.write) {
        await client.query("ROLLBACK");
        return;
      }
      if (blocked.length > 0 || !proposed) throw new Error(`Refusing to write: ${blocked.length} problems block the plan`);
      if (values["confirm-plan"] !== planDigest) throw new Error("Plan changed or was not reviewed. Run dry-run and review the new digest");
      journal = await open(values["recovery-out"]!, "wx", 0o600);
      await appendJournal(journal, { state: "prepared", planDigest, plan, actorEmail, before: stored });
      const directory = await open(path.dirname(path.resolve(values["recovery-out"]!)), "r");
      try { await directory.sync(); } finally { await directory.close(); }
      authorizeProductionWrite(command);
      const tx = serialExecutor(client);
      let expectedRevision = revision;
      if (values.save) {
        await writeStyleGuideInTransaction(tx, { locale, action: "save", expectedRevision, guide: { rules: file.rules, examples: resolved, ...(keptChecks ? { checks: keptChecks } : {}) }, actor: actorEmail!, reason });
        expectedRevision += 1;
      }
      const waiting = (await client.query<StoredEntry>(ENTRY_READ, [locale, STYLE_GUIDE_SOURCE_ID])).rows[0];
      const savedDraft = readStyleGuideSnapshot(waiting?.draft?.target);
      if (!waiting?.draft || !savedDraft || contentOf(savedDraft) !== proposedContent) {
        throw new Error("The saved draft differs from the reviewed file; rolling back");
      }
      if (values.approve) {
        await writeStyleGuideInTransaction(tx, { locale, action: "approve", expectedRevision, actor: actorEmail!, reason });
        expectedRevision += 1;
      }
      const after = (await client.query<StoredEntry>(ENTRY_READ, [locale, STYLE_GUIDE_SOURCE_ID])).rows[0];
      if (!after || Number(after.revision) !== expectedRevision) throw new Error("The style guide revision differs from the plan after the write; rolling back");
      if (values.approve && (after.draft !== null || after.approved?.target !== waiting.draft.target)) {
        throw new Error("The approved style guide differs from the reviewed draft; rolling back");
      }
      await appendJournal(journal, { state: "written-uncommitted", entry: after });
      assertDataWritesNotFrozen(OPERATION);
      commitStarted = true;
      await client.query("COMMIT");
      committed = true;
      const approvedNow = values.approve ? approvedStyleGuide(after) : null;
      await appendJournal(journal, { state: "committed", revision: expectedRevision });
      console.log(JSON.stringify({
        state: "committed",
        saved: values.save,
        approved: values.approve,
        entryRevision: expectedRevision,
        approvedRevision: values.approve ? approvedNow?.revision ?? null : currentApproved?.revision ?? null,
        staleOnApproval: values.approve && approvedNow?.revision !== currentApproved?.revision ? unstamped : 0,
        enqueued: 0,
        recoveryFile: path.resolve(values["recovery-out"]!),
      }));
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
