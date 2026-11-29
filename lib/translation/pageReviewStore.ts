import "server-only";

import { getPostgresClient } from "@server/postgres/runtime/backend";
import { assertDataWritesNotFrozen } from "../runtime/dataWriteFreeze";
import type { ReviewTransaction } from "./reviewStore";
import { TranslationReviewConflictError, TranslationReviewError } from "./reviewStore";
import { encodeReviewReason, decodeReviewReason, parseReviewReason, type ReviewReason } from "./reviewReason";

export type PageLockAction = "lock" | "unlock";

export type PageLock = {
  locale: string;
  kind: string;
  slug: string;
  revision: number;
  locked: boolean;
  lockedAt: number | null;
  lockedBy: string | null;
  updatedAt: number;
};

export type PageReviewHistoryEntry = {
  revision: number;
  action: PageLockAction;
  actor: string;
  reason: ReviewReason;
  detail: { approved?: number; paragraphs?: number };
  createdAt: number;
};

type StoredLock = { locale: string; kind: string; slug: string; revision: number; locked: boolean; locked_at: string | null; locked_by: string | null; updated_at: string };

const JOB_SLUG_SQL = `CASE WHEN p."kind" = 'article' THEN p."slug" ELSE p."kind" || '/' || p."slug" END`;

function lockOf(row: StoredLock): PageLock {
  return {
    locale: row.locale, kind: row.kind, slug: row.slug, revision: Number(row.revision), locked: row.locked === true,
    lockedAt: row.locked_at === null ? null : Number(row.locked_at), lockedBy: row.locked_by, updatedAt: Number(row.updated_at),
  };
}

export function unlockedPage(locale: string, kind: string, slug: string): PageLock {
  return { locale, kind, slug, revision: 0, locked: false, lockedAt: null, lockedBy: null, updatedAt: 0 };
}

export async function readPageLock(locale: string, kind: string, slug: string): Promise<PageLock> {
  const [row] = await getPostgresClient().sql<StoredLock>(
    'SELECT "locale", "kind", "slug", "revision", "locked", "locked_at"::text, "locked_by", "updated_at"::text FROM "translationPageReviews" WHERE "locale" = $1 AND "kind" = $2 AND "slug" = $3',
    [locale, kind, slug],
  );
  return row ? lockOf(row) : unlockedPage(locale, kind, slug);
}

export async function readLockedPages(locale: string): Promise<PageLock[]> {
  const rows = await getPostgresClient().sql<StoredLock>(
    'SELECT "locale", "kind", "slug", "revision", "locked", "locked_at"::text, "locked_by", "updated_at"::text FROM "translationPageReviews" WHERE "locale" = $1 AND "locked" ORDER BY "kind", "slug"',
    [locale],
  );
  return rows.map(lockOf);
}

export async function readPageLockRevision(locale: string): Promise<string> {
  const [row] = await getPostgresClient().sql<{ n: string; at: string | null }>(
    'SELECT COUNT(*)::text AS n, MAX("updated_at")::text AS at FROM "translationPageReviews" WHERE "locale" = $1',
    [locale],
  );
  return `${row?.n ?? 0}:${row?.at ?? 0}`;
}

export async function readPageReviewHistory(locale: string, kind: string, slug: string): Promise<PageReviewHistoryEntry[]> {
  const rows = await getPostgresClient().sql<{ revision: number; action: PageLockAction; actor: string; reason: string; detail: PageReviewHistoryEntry["detail"]; created_at: string }>(
    'SELECT "revision", "action", "actor", "reason", "detail", "created_at"::text FROM "translationPageReviewHistory" WHERE "locale" = $1 AND "kind" = $2 AND "slug" = $3 ORDER BY "revision" DESC',
    [locale, kind, slug],
  );
  return rows.map((row) => ({ revision: Number(row.revision), action: row.action, actor: row.actor, reason: decodeReviewReason(row.reason).reason, detail: row.detail ?? {}, createdAt: Number(row.created_at) }));
}

export const LOCKED_JOB_FILTER_SQL = `NOT EXISTS (SELECT 1 FROM "translationPageReviews" p WHERE p."locale" = pending.l AND p."locked" AND ${JOB_SLUG_SQL} = pending.s)`;

export type PageLockMutation = {
  locale: string;
  kind: string;
  slug: string;
  expectedRevision: number;
  action: PageLockAction;
  actor: string;
  reason: ReviewReason | string;
  detail?: PageReviewHistoryEntry["detail"];
};

export async function mutatePageLockInTransaction(tx: ReviewTransaction, input: PageLockMutation): Promise<PageLock> {
  assertDataWritesNotFrozen("mutatePageLock");
  const reason = parseReviewReason(input.reason);
  if (!input.actor?.trim() || !reason) throw new TranslationReviewError("An actor and a reason of up to 1000 characters are required.");
  if (input.action !== "lock" && input.action !== "unlock") throw new TranslationReviewError("Choose lock or unlock.");
  if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0) throw new TranslationReviewError("An expected page revision is required.");
  const keys = [input.locale, input.kind, input.slug];
  await tx.query('INSERT INTO "translationPageReviews" ("locale", "kind", "slug", "revision", "locked", "updated_at") VALUES ($1,$2,$3,0,false,0) ON CONFLICT DO NOTHING', keys);
  const locked = await tx.query('SELECT "locale", "kind", "slug", "revision", "locked", "locked_at"::text, "locked_by", "updated_at"::text FROM "translationPageReviews" WHERE "locale" = $1 AND "kind" = $2 AND "slug" = $3 FOR UPDATE', keys);
  const current = lockOf(locked.rows[0] as StoredLock);
  if (current.revision !== input.expectedRevision) throw new TranslationReviewConflictError();
  if (input.action === "unlock" && !current.locked) throw new TranslationReviewError("This page is not locked.", 409);
  const now = Date.now();
  const revision = current.revision + 1;
  const lock = input.action === "lock";
  await tx.query(
    'UPDATE "translationPageReviews" SET "revision" = $4, "locked" = $5, "locked_at" = $6, "locked_by" = $7, "updated_at" = $8 WHERE "locale" = $1 AND "kind" = $2 AND "slug" = $3',
    [...keys, revision, lock, lock ? now : null, lock ? input.actor : null, now],
  );
  await tx.query(
    'INSERT INTO "translationPageReviewHistory" ("locale", "kind", "slug", "revision", "action", "actor", "reason", "detail", "created_at") VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)',
    [...keys, revision, input.action, input.actor, encodeReviewReason(reason), JSON.stringify(input.detail ?? {}), now],
  );
  return { ...current, revision, locked: lock, lockedAt: lock ? now : null, lockedBy: lock ? input.actor : null, updatedAt: now };
}
