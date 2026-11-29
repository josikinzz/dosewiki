import "server-only";
import { createHash } from "node:crypto";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { enqueuePublications } from "../postgres/publicationOutboxStore";
import type { PublicationTarget } from "../next/publicationWire";
import { assertDataWritesNotFrozen } from "../runtime/dataWriteFreeze";
import { loadTranslationContext, type TranslationRecordKind } from "./liveTranslation";
import { planNarrativeReview, readReviewRows, type ReviewRowState } from "./narrativeReview";
import { checkWording } from "./wordingChecks";
import { resolveLocale } from "../../scripts/translation/locales.mjs";
import { mutateReviewEntryInTransaction, TranslationReviewError, type ReviewTransaction } from "./reviewStore";
import type { ReviewEntry } from "./reviewTypes";
import type { ReviewReason } from "./reviewReason";
import { noteCreditLocaleInTransaction, PROPOSER_FALLBACK, PROPOSER_LABEL_SQL, proposerLabelInTransaction } from "./translationCredit";
import {
  checkProposal,
  SuggestionRuleError,
  SUGGESTION_DAILY_LIMIT,
  SUGGESTION_PENDING_LIMIT,
  type SuggestionFlags,
  type SuggestionStatus,
} from "./suggestionRules";

export class SuggestionError extends TranslationReviewError {
  constructor(message: string, status = 400, code = "SUGGESTION_INVALID", readonly payload: Record<string, unknown> = {}) { super(message, status, code); }
}

export type SuggestionCurrent = { source: string; shown: string | null; revision: number; version: string };

export type SuggestionView = {
  id: number;
  locale: string;
  kind: TranslationRecordKind;
  slug: string;
  sourceId: string;
  field: string;
  source: string;
  baseTarget: string | null;
  proposal: string;
  note: string | null;
  flags: SuggestionFlags;
  proposer: string;
  status: SuggestionStatus;
  decisionReason: string | null;
  acceptedTarget: string | null;
  decidedAt: number | null;
  createdAt: number;
};

export type QueueSuggestion = SuggestionView & { current: SuggestionCurrent | null; changed: boolean };
export type QueuePage = { kind: TranslationRecordKind; slug: string; suggestions: QueueSuggestion[] };

type StoredSuggestion = {
  id: string | number; locale: string; kind: TranslationRecordKind; slug: string; source_id: string; field: string; source: string;
  base_target: string | null; base_revision: number; proposal: string; note: string | null; flags: SuggestionFlags; proposer: string;
  status: SuggestionStatus; decided_by: string | null; decided_at: string | number | null; decision_reason: string | null;
  accepted_target: string | null; created_at: string | number; proposer_label?: string | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function view(row: StoredSuggestion, proposer: string): SuggestionView {
  return {
    id: Number(row.id), locale: row.locale, kind: row.kind, slug: row.slug, sourceId: row.source_id, field: row.field, source: row.source,
    baseTarget: row.base_target, proposal: row.proposal, note: row.note, flags: row.flags, proposer, status: row.status,
    decisionReason: row.decision_reason, acceptedTarget: row.accepted_target, decidedAt: row.decided_at === null ? null : Number(row.decided_at),
    createdAt: Number(row.created_at),
  };
}

export function currentVersionOf(row: Pick<ReviewRowState, "source" | "shown" | "revision">): string {
  return createHash("sha256").update(JSON.stringify([row.source, row.shown, row.revision])).digest("hex");
}

function currentOf(row: ReviewRowState | undefined): SuggestionCurrent | null {
  return row ? { source: row.source, shown: row.shown, revision: row.revision, version: currentVersionOf(row) } : null;
}

function changedSince(suggestion: Pick<StoredSuggestion, "source" | "base_target">, row: ReviewRowState | undefined): boolean {
  return !row || row.source !== suggestion.source || (row.shown ?? null) !== (suggestion.base_target ?? null);
}

export type CreateSuggestion = {
  locale: string;
  kind: TranslationRecordKind;
  slug: string;
  id: string;
  sourceVersion: string;
  proposal: unknown;
  note: unknown;
  proposer: string;
};

export async function createSuggestion(reads: PublicDataReadAdapter, input: CreateSuggestion): Promise<SuggestionView> {
  assertDataWritesNotFrozen("createSuggestion");
  const page = await readReviewRows(reads, input.locale, input.kind, input.slug);
  if (page.sourceVersion !== input.sourceVersion) throw new SuggestionError("The English page changed. Reload it before suggesting.", 409, "SUGGESTION_SOURCE_CHANGED");
  const row = page.rows.find((candidate) => candidate.id === input.id);
  if (!row) throw new SuggestionError("This paragraph is no longer on the page. Reload it.", 409, "SUGGESTION_SOURCE_CHANGED");
  const checked = checkProposal({ locale: input.locale, source: row.source, current: row.shown, proposal: input.proposal, note: input.note, markup: row.markup, safety: row.safety });
  return getPostgresClient().sqlTransaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`translation-suggestions:${input.proposer}`]);
    const counts = (await tx.query(
      `SELECT count(*) FILTER (WHERE "created_at" > $2) AS today, count(*) FILTER (WHERE "status" = 'pending') AS pending,
              count(*) FILTER (WHERE "status" = 'pending' AND "locale" = $3 AND "source_id" = $4) AS here
         FROM "translationSuggestions" WHERE "proposer" = $1`,
      [input.proposer, Date.now() - DAY_MS, input.locale, input.id],
    )).rows[0] as { today: string | number; pending: string | number; here: string | number };
    if (Number(counts.here) > 0) throw new SuggestionError("You already have a pending suggestion for this paragraph. Withdraw it first to suggest again.", 409, "SUGGESTION_DUPLICATE");
    if (Number(counts.today) >= SUGGESTION_DAILY_LIMIT) throw new SuggestionError(`You have made ${SUGGESTION_DAILY_LIMIT} suggestions in the last 24 hours, the daily limit. Thank you; try again tomorrow.`, 429, "SUGGESTION_DAILY_LIMIT");
    if (Number(counts.pending) >= SUGGESTION_PENDING_LIMIT) throw new SuggestionError(`You have ${SUGGESTION_PENDING_LIMIT} suggestions waiting. Wait for translators to review some before adding more.`, 429, "SUGGESTION_PENDING_LIMIT");
    const inserted = await tx.query(
      `INSERT INTO "translationSuggestions" ("locale","kind","slug","source_id","field","source","base_target","base_revision","proposal","note","flags","proposer","status","created_at")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,'pending',$13) RETURNING *`,
      [input.locale, input.kind, page.slug, input.id, row.field, row.source, row.shown, row.revision, checked.text, checked.note, JSON.stringify(checked.flags), input.proposer, Date.now()],
    );
    return view(inserted.rows[0] as StoredSuggestion, await proposerLabelInTransaction(tx, input.proposer));
  });
}

async function lockSuggestion(tx: ReviewTransaction, id: number): Promise<StoredSuggestion | null> {
  const locked = await tx.query('SELECT * FROM "translationSuggestions" WHERE "id" = $1 FOR UPDATE', [id]);
  return (locked.rows[0] as StoredSuggestion | undefined) ?? null;
}

function requirePending(row: StoredSuggestion | null, locale: string): StoredSuggestion {
  if (!row || row.locale !== locale) throw new SuggestionError("That suggestion does not exist.", 404, "SUGGESTION_UNKNOWN");
  if (row.status !== "pending") throw new SuggestionError(`That suggestion was already ${row.status}.`, 409, "SUGGESTION_DECIDED");
  return row;
}

export async function withdrawSuggestion(input: { id: number; locale: string; proposer: string }): Promise<SuggestionView> {
  assertDataWritesNotFrozen("withdrawSuggestion");
  return getPostgresClient().sqlTransaction(async (tx) => {
    const row = await lockSuggestion(tx, input.id);
    if (!row || row.proposer !== input.proposer) throw new SuggestionError("That suggestion does not exist.", 404, "SUGGESTION_UNKNOWN");
    requirePending(row, input.locale);
    const updated = await tx.query(`UPDATE "translationSuggestions" SET "status" = 'withdrawn', "decided_by" = $2, "decided_at" = $3 WHERE "id" = $1 RETURNING *`, [input.id, input.proposer, Date.now()]);
    return view(updated.rows[0] as StoredSuggestion, await proposerLabelInTransaction(tx, input.proposer));
  });
}

export async function declineSuggestion(input: { id: number; locale: string; actor: string; reason: string }): Promise<SuggestionView> {
  assertDataWritesNotFrozen("declineSuggestion");
  return getPostgresClient().sqlTransaction(async (tx) => {
    const row = requirePending(await lockSuggestion(tx, input.id), input.locale);
    const updated = await tx.query(
      `UPDATE "translationSuggestions" SET "status" = 'declined', "decided_by" = $2, "decided_at" = $3, "decision_reason" = $4 WHERE "id" = $1 RETURNING *`,
      [input.id, input.actor, Date.now(), input.reason],
    );
    return view(updated.rows[0] as StoredSuggestion, await proposerLabelInTransaction(tx, row.proposer));
  });
}

export type AcceptSuggestion = {
  id: number;
  locale: string;
  actor: string;
  target?: string;
  confirmedVersion?: string;
  reason: ReviewReason | string;
  glossaryExceptions?: string[];
};

export type AcceptPublication = { publications?: (kind: TranslationRecordKind, slug: string) => readonly PublicationTarget[] };

export class SuggestionStaleError extends SuggestionError {
  constructor(current: SuggestionCurrent | null) {
    super(
      current
        ? "The paragraph changed since this suggestion was made. Check the new English and current wording, then confirm again."
        : "This paragraph is no longer on the page, so the suggestion cannot be accepted. Decline it instead.",
      409,
      "SUGGESTION_STALE",
      { current },
    );
  }
}

export async function acceptSuggestion(reads: PublicDataReadAdapter, input: AcceptSuggestion, publish: AcceptPublication = {}): Promise<{ suggestion: SuggestionView; entry: ReviewEntry; kind: TranslationRecordKind; slug: string }> {
  assertDataWritesNotFrozen("acceptSuggestion");
  const stored = (await getPostgresClient().sql<StoredSuggestion>('SELECT * FROM "translationSuggestions" WHERE "id" = $1', [input.id]))[0] ?? null;
  const suggestion = requirePending(stored, input.locale);
  const page = await readReviewRows(reads, input.locale, suggestion.kind, suggestion.slug);
  const row = page.rows.find((candidate) => candidate.id === suggestion.source_id);
  const current = currentOf(row);
  if (!row || !current) throw new SuggestionStaleError(null);
  if (input.confirmedVersion !== undefined ? input.confirmedVersion !== current.version : changedSince(suggestion, row)) throw new SuggestionStaleError(current);
  const edited = typeof input.target === "string" && input.target.trim() !== "" && input.target.trim() !== suggestion.proposal;
  const target = edited ? input.target!.trim() : suggestion.proposal;
  const wording = checkWording({ source: row.source, target, locale: resolveLocale(input.locale), markup: row.markup });
  if (wording.message) throw new SuggestionRuleError(wording.message, "SUGGESTION_FAILS_CHECKS");
  const base = { locale: input.locale, kind: suggestion.kind, slug: page.slug, id: suggestion.source_id, sourceVersion: page.sourceVersion, actor: input.actor, reason: input.reason };
  const save = await planNarrativeReview(reads, { ...base, action: "save", expectedRevision: row.revision, target, glossaryExceptions: input.glossaryExceptions });
  const approve = await planNarrativeReview(reads, { ...base, action: "approve", expectedRevision: row.revision + 1 });
  return getPostgresClient().sqlTransaction(async (tx) => {
    const locked = requirePending(await lockSuggestion(tx, input.id), input.locale);
    await mutateReviewEntryInTransaction(tx, save.mutation, save.options);
    const entry = await mutateReviewEntryInTransaction(tx, approve.mutation, approve.options);
    const status: SuggestionStatus = edited ? "edited" : "accepted";
    const updated = await tx.query(
      `UPDATE "translationSuggestions" SET "status" = $2, "decided_by" = $3, "decided_at" = $4, "accepted_target" = $5 WHERE "id" = $1 RETURNING *`,
      [input.id, status, input.actor, Date.now(), entry.approved?.target ?? target],
    );
    await noteCreditLocaleInTransaction(tx, locked.proposer, input.locale);
    const targets = publish.publications?.(suggestion.kind, page.slug) ?? [];
    if (targets.length > 0) await enqueuePublications(tx, targets.map((target) => ({ target })), { now: Date.now(), origin: "translation" });
    return { suggestion: view(updated.rows[0] as StoredSuggestion, await proposerLabelInTransaction(tx, locked.proposer)), entry, kind: suggestion.kind, slug: page.slug };
  });
}

export const QUEUE_PAGE_LIMIT = 20;

export async function readSuggestionQueue(reads: PublicDataReadAdapter, locale: string, offset = 0): Promise<{ pages: QueuePage[]; totalPages: number; totalSuggestions: number }> {
  const client = getPostgresClient();
  const [totals, rows] = await Promise.all([
    client.sql<{ pages: string | number; suggestions: string | number }>(
      `SELECT count(DISTINCT ("kind", "slug")) AS pages, count(*) AS suggestions FROM "translationSuggestions" WHERE "locale" = $1 AND "status" = 'pending'`,
      [locale],
    ),
    client.sql<StoredSuggestion>(
      `WITH page AS (
         SELECT "kind", "slug" FROM "translationSuggestions" WHERE "locale" = $1 AND "status" = 'pending'
          GROUP BY "kind", "slug" ORDER BY "kind", "slug" LIMIT $2 OFFSET $3
       )
       SELECT s.*, ${PROPOSER_LABEL_SQL.replace("PROPOSER", 's."proposer"')} AS proposer_label
         FROM "translationSuggestions" s JOIN page USING ("kind", "slug")
        WHERE s."locale" = $1 AND s."status" = 'pending' ORDER BY s."kind", s."slug", s."created_at", s."id"`,
      [locale, QUEUE_PAGE_LIMIT, offset],
    ),
  ]);
  const grouped = new Map<string, StoredSuggestion[]>();
  for (const row of rows) {
    const key = `${row.kind}\u0000${row.slug}`;
    grouped.set(key, [...(grouped.get(key) ?? []), row]);
  }
  const context = grouped.size ? await loadTranslationContext(locale) : undefined;
  const pages = await Promise.all([...grouped.values()].map(async (group): Promise<QueuePage> => {
    const { kind, slug } = group[0];
    const state = await readReviewRows(reads, locale, kind, slug, context).catch((error: unknown) => {
      if (error instanceof TranslationReviewError && error.status === 404) return null;
      throw error;
    });
    const byId = new Map((state?.rows ?? []).map((row) => [row.id, row]));
    return {
      kind, slug,
      suggestions: group.map((row) => {
        const live = byId.get(row.source_id);
        return { ...view(row, row.proposer_label ?? PROPOSER_FALLBACK), current: currentOf(live), changed: changedSince(row, live) };
      }),
    };
  }));
  return { pages, totalPages: Number(totals[0]?.pages ?? 0), totalSuggestions: Number(totals[0]?.suggestions ?? 0) };
}

export async function readMySuggestions(proposer: string, locale?: string): Promise<SuggestionView[]> {
  const rows = await getPostgresClient().sql<StoredSuggestion>(
    `SELECT s.*, ${PROPOSER_LABEL_SQL.replace("PROPOSER", 's."proposer"')} AS proposer_label FROM "translationSuggestions" s
      WHERE s."proposer" = $1 AND ($2::text IS NULL OR s."locale" = $2) ORDER BY s."created_at" DESC, s."id" DESC LIMIT 200`,
    [proposer, locale ?? null],
  );
  return rows.map((row) => view(row, row.proposer_label ?? PROPOSER_FALLBACK));
}

export async function readPendingSuggestionIds(proposer: string, locale: string, kind: TranslationRecordKind, slug: string): Promise<Record<string, number>> {
  const rows = await getPostgresClient().sql<{ id: string | number; source_id: string }>(
    `SELECT "id", "source_id" FROM "translationSuggestions" WHERE "proposer" = $1 AND "locale" = $2 AND "kind" = $3 AND "slug" = $4 AND "status" = 'pending'`,
    [proposer, locale, kind, slug],
  );
  return Object.fromEntries(rows.map((row) => [row.source_id, Number(row.id)]));
}

export async function countPendingSuggestions(locale: string): Promise<number> {
  const rows = await getPostgresClient().sql<{ count: string | number }>(`SELECT count(*) AS count FROM "translationSuggestions" WHERE "locale" = $1 AND "status" = 'pending'`, [locale]);
  return Number(rows[0]?.count ?? 0);
}

export type ProofreaderStats = { email: string; locale: string; accepted: number; edited: number; declined: number; pending: number; withdrawn: number };

export async function readProofreaderStats(email?: string): Promise<ProofreaderStats[]> {
  const rows = await getPostgresClient().sql<{ proposer: string; locale: string; status: SuggestionStatus; count: string | number }>(
    `SELECT "proposer", "locale", "status", count(*) AS count FROM "translationSuggestions" WHERE ($1::text IS NULL OR "proposer" = $1) GROUP BY "proposer", "locale", "status"`,
    [email ?? null],
  );
  const stats = new Map<string, ProofreaderStats>();
  for (const row of rows) {
    const key = `${row.proposer}\u0000${row.locale}`;
    const entry = stats.get(key) ?? { email: row.proposer, locale: row.locale, accepted: 0, edited: 0, declined: 0, pending: 0, withdrawn: 0 };
    entry[row.status] = Number(row.count);
    stats.set(key, entry);
  }
  return [...stats.values()].sort((a, b) => a.email.localeCompare(b.email) || a.locale.localeCompare(b.locale));
}
