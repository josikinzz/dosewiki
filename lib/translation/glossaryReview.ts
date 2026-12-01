import "server-only";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import { assertDataWritesNotFrozen } from "../runtime/dataWriteFreeze";
import {
  assertNoCollisions,
  readGlossaryRows,
  type GlossaryDraft,
  type TranslationGlossaryRow,
} from "./glossary";
import { reviewedBeforeHistory } from "./preHistoryGlossaryReview";
import {
  mutateReviewEntryInTransaction,
  readReviewEntries,
  readReviewHistory,
  TranslationReviewConflictError,
  TranslationReviewError,
} from "./reviewStore";
import type { ReviewMutationOptions, ReviewTransaction } from "./reviewStore";
import type {
  ReviewEntry,
  ReviewMutation,
  ReviewSnapshot,
} from "./reviewTypes";
import type { ReviewReason } from "./reviewReason";
import {
  GlossaryDetailsError,
  glossaryDetailsForSnapshot,
  glossaryDetailsOfRow,
  glossaryDetailsOfSnapshot,
  normalizeGlossaryDetails,
  sameGlossaryDetails,
  type GlossaryDetails,
  type GlossaryDetailsInput,
} from "./glossaryDetails";
import { assertSegmentStampsSettled } from "./segmentStampGuard";

export type GlossaryReviewRow = TranslationGlossaryRow & {
  revision: string;
  approved_target: string | null;
  approved_details: GlossaryDetails | null;
  review_provenance: "human_review" | "legacy_unverified" | "unreviewed";
};
export type GlossaryLiveRow = Pick<TranslationGlossaryRow, "term" | "target" | "kind" | "status" | "updated_at" | "variants" | "usage_note" | "reference" | "label_only" | "match_case">;
const liveDetails = (row: GlossaryLiveRow): GlossaryDetails => glossaryDetailsOfRow(row);
const snapshot = (row: GlossaryDraft, details?: GlossaryDetails): ReviewSnapshot => ({
  source: row.term,
  target: row.target,
  context: row.kind,
  ...glossaryDetailsForSnapshot(details),
});
const liveSnapshot = (row: GlossaryLiveRow): ReviewSnapshot => snapshot(row, liveDetails(row));
const lockGlossaryRow =
  (locale: string, row: GlossaryLiveRow) => async (tx: ReviewTransaction) => {
    const result = await tx.query(
      'SELECT "updated_at" FROM "translationGlossary" WHERE "locale" = $1 AND "term" = $2 FOR UPDATE',
      [locale, row.term],
    );
    if (
      !result.rows[0] ||
      Number(result.rows[0].updated_at) !== row.updated_at
    )
      throw new TranslationReviewConflictError();
  };
export function glossaryReviewOptions(
  locale: string,
  row: GlossaryLiveRow,
  actor: string,
  action: "save" | "approve" | "restore",
  waiting: ReviewSnapshot | null | undefined,
): ReviewMutationOptions {
  const current = waiting ? glossaryDetailsOfSnapshot(waiting) : liveDetails(row);
  return {
    completeRestored: (restored: ReviewSnapshot) =>
      restored.glossary ? restored : { ...restored, ...glossaryDetailsForSnapshot(current) },
    ...(row.status === "approved"
      ? {
          seedApproved: liveSnapshot(row),
          ...(action === "approve"
            ? { seedDraft: liveSnapshot(row) }
            : {}),
        }
      : { seedDraft: liveSnapshot(row) }),
    beforeTransition: lockGlossaryRow(locale, row),
    onApprove: async (tx: ReviewTransaction, approved: ReviewSnapshot) => {
      await assertSegmentStampsSettled(tx, [locale]);
      const now = Math.max(Date.now(), row.updated_at + 1);
      const details = glossaryDetailsOfSnapshot(approved);
      await tx.query(
        `UPDATE "translationGlossary" SET "target" = $3, "kind" = $4, "status" = 'approved', "source" = 'human', "reviewed_at" = $5, "reviewed_by" = $6, "updated_at" = $5, "variants" = $7::jsonb, "usage_note" = $8, "reference" = $9, "label_only" = $10, "match_case" = $11 WHERE "locale" = $1 AND "term" = $2`,
        [locale, row.term, approved.target, approved.context, now, actor, JSON.stringify(details.variants), details.usageNote, details.reference, details.labelOnly, details.matchCase],
      );
    },
  };
}
export function carryGlossaryDetails(
  current: GlossaryDetails,
  input: GlossaryDetailsInput | undefined,
  target: string,
): GlossaryDetails {
  const merged: GlossaryDetailsInput = { ...current };
  for (const key of ["variants", "usageNote", "reference", "labelOnly", "matchCase"] as const)
    if (input && input[key] !== undefined) merged[key] = input[key];
  try {
    return normalizeGlossaryDetails(merged, target);
  } catch (error) {
    if (error instanceof GlossaryDetailsError) throw new TranslationReviewError(error.message);
    throw error;
  }
}
export function glossaryRevision(
  base: Pick<TranslationGlossaryRow, "updated_at">,
  review?: ReviewEntry,
): string {
  return `${base.updated_at}:${review?.revision ?? 0}`;
}
export function projectGlossaryReviewRows(
  rows: TranslationGlossaryRow[],
  entries: ReviewEntry[],
  humanApprovals: ReadonlySet<string> = new Set(),
): GlossaryReviewRow[] {
  const reviews = new Map(entries.map((entry) => [entry.sourceId, entry]));
  return rows.map((row) => {
    const review = reviews.get(row.term);
    const details = review?.draft ? glossaryDetailsOfSnapshot(review.draft) : liveDetails(row);
    return {
      ...row,
      variants: details.variants,
      usage_note: details.usageNote,
      reference: details.reference,
      label_only: details.labelOnly,
      match_case: details.matchCase,
      reviewed_by: null,
      target: review?.draft?.target ?? row.target,
      kind: review?.draft?.context ?? row.kind,
      status: review?.draft ? "draft" : row.status,
      source: review ? "human" : row.source,
      revision: glossaryRevision(row, review),
      approved_target: row.status === "approved" ? row.target : null,
      approved_details: row.status === "approved" ? liveDetails(row) : null,
      review_provenance:
        (humanApprovals.has(row.term) &&
          review?.approved &&
          review.approved.target === row.target &&
          row.status === "approved") ||
        (!review?.draft && reviewedBeforeHistory(row))
          ? "human_review"
          : row.status === "approved"
            ? "legacy_unverified"
            : "unreviewed",
    };
  });
}
export async function readGlossaryReviewRows(
  locale: string,
  baseRows?: TranslationGlossaryRow[],
): Promise<GlossaryReviewRow[]> {
  const [rows, entries] = await Promise.all([
    baseRows ?? readGlossaryRows(locale),
    readReviewEntries(locale, "glossary"),
  ]);
  return projectGlossaryReviewRows(
    rows,
    entries,
    await humanApprovedTerms(locale, rows),
  );
}
async function humanApprovedTerms(
  locale: string,
  rows: readonly TranslationGlossaryRow[],
): Promise<Set<string>> {
  const approvals = await getPostgresClient().sql<{
    source_id: string;
    target: string;
    actor: string;
  }>(
    `SELECT DISTINCT ON ("source_id") "source_id", "after_state"->'approved'->>'target' AS "target", "actor" FROM "translationReviewHistory" WHERE "locale" = $1 AND "scope" = 'glossary' AND "action" = 'approve' ORDER BY "source_id", "revision" DESC`,
    [locale],
  );
  const byTerm = new Map(rows.map((row) => [row.term, row]));
  return new Set(
    approvals
      .filter((a) => {
        const row = byTerm.get(a.source_id);
        return row?.target === a.target && row.reviewed_by === a.actor;
      })
      .map((a) => a.source_id),
  );
}
export { readReviewHistory as readGlossaryReviewHistory };

type GlossaryMutation = {
  term: string;
  expectedRevision: string;
  action: "save" | "approve" | "restore" | "confirm";
  target?: string;
  restoreRevision?: number;
  kind?: string;
  details?: GlossaryDetailsInput;
  reason?: ReviewReason | string;
};

export class GlossaryNotUncheckedError extends TranslationReviewError {
  constructor(term: string) {
    super(
      `"${term}" is not live wording waiting for a check. Reload the glossary and review the latest revision.`,
      409,
      "GLOSSARY_NOT_UNCHECKED",
    );
  }
}

export async function mutateGlossaryReview(
  locale: string,
  changes: GlossaryMutation[],
  actor: string,
  collisionConfirmation?: string,
  reason: ReviewReason | string = "Glossary review",
): Promise<GlossaryReviewRow[]> {
  assertDataWritesNotFrozen("mutateGlossaryReview");
  const [baseRows, entries] = await Promise.all([
    readGlossaryRows(locale),
    readReviewEntries(locale, "glossary"),
  ]);
  const base = new Map(baseRows.map((row) => [row.term, row]));
  const reviews = new Map(entries.map((row) => [row.sourceId, row]));
  const checked = changes.some((change) => change.action === "confirm")
    ? await humanApprovedTerms(locale, baseRows)
    : new Set<string>();
  const candidates: GlossaryDraft[] = [];
  for (const change of changes) {
    const row = base.get(change.term);
    if (
      !row ||
      glossaryRevision(row, reviews.get(change.term)) !==
        change.expectedRevision
    )
      throw new TranslationReviewConflictError();
    if (
      change.action === "confirm" &&
      (row.status !== "approved" ||
        reviews.get(row.term)?.draft ||
        checked.has(row.term))
    )
      throw new GlossaryNotUncheckedError(row.term);
    if (change.action === "approve" || change.action === "confirm")
      candidates.push({
        term: row.term,
        target: reviews.get(row.term)?.draft?.target ?? row.target,
        kind: reviews.get(row.term)?.draft?.context ?? row.kind,
      });
  }
  if (candidates.length)
    await assertNoCollisions(locale, candidates, collisionConfirmation);
  const inputs = changes.map((change): ReviewMutation => {
    const row = base.get(change.term)!;
    const confirm = change.action === "confirm";
    const draft = reviews.get(row.term)?.draft;
    const glossary = change.action === "save"
      ? carryGlossaryDetails(draft ? glossaryDetailsOfSnapshot(draft) : liveDetails(row), change.details, change.target ?? "")
      : confirm
        ? liveDetails(row)
        : undefined;
    return {
      locale,
      scope: "glossary",
      sourceId: row.term,
      source: row.term,
      context: confirm
        ? row.kind
        : (change.kind ?? reviews.get(row.term)?.draft?.context ?? row.kind),
      expectedRevision: reviews.get(row.term)?.revision ?? 0,
      action: change.action === "confirm" ? "approve" : change.action,
      target: confirm ? undefined : change.target,
      ...(glossary ? { glossary } : {}),
      restoreRevision: change.restoreRevision,
      actor,
      reason: change.reason ?? reason,
    };
  });
  const options: ReviewMutationOptions[] = changes.map((change) => {
    const row = base.get(change.term)!;
    if (change.action === "confirm")
      return {
        seedApproved: liveSnapshot(row),
        seedDraft: liveSnapshot(row),
        beforeTransition: lockGlossaryRow(locale, row),
        onApprove: async (tx, approved) => {
          if (approved.target !== row.target || approved.context !== row.kind || !sameGlossaryDetails(glossaryDetailsOfSnapshot(approved), liveDetails(row)))
            throw new TranslationReviewConflictError();
          await tx.query(
            `UPDATE "translationGlossary" SET "source" = 'human', "reviewed_by" = $3, "updated_at" = $4 WHERE "locale" = $1 AND "term" = $2`,
            [locale, row.term, actor, Math.max(Date.now(), row.updated_at + 1)],
          );
        },
      };
    return glossaryReviewOptions(locale, row, actor, change.action, reviews.get(row.term)?.draft);
  });
  await getPostgresClient().sqlTransaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `translation-glossary:${locale}`,
    ]);
    if (candidates.length)
      await assertNoCollisions(locale, candidates, collisionConfirmation, tx);
    for (const i of inputs
      .map((_, i) => i)
      .sort((a, b) => inputs[a].sourceId.localeCompare(inputs[b].sourceId))) {
      const review = reviews.get(inputs[i].sourceId);
      if (changes[i].action === "confirm" && review) {
        await mutateReviewEntryInTransaction(
          tx,
          { ...inputs[i], action: "save", target: base.get(changes[i].term)!.target, glossary: liveDetails(base.get(changes[i].term)!) },
          { beforeTransition: options[i].beforeTransition },
        );
        await mutateReviewEntryInTransaction(
          tx,
          { ...inputs[i], expectedRevision: review.revision + 1 },
          options[i],
        );
      } else await mutateReviewEntryInTransaction(tx, inputs[i], options[i]);
    }
  });
  return readGlossaryReviewRows(locale);
}

export async function confirmLegacyGlossaryRows(
  locale: string,
  confirmations: readonly { term: string; expectedRevision: string }[],
  actor: string,
  options: { collisionConfirmation?: string; reason?: ReviewReason | string } = {},
): Promise<GlossaryReviewRow[]> {
  const chosen = typeof options.reason === "string" ? undefined : options.reason;
  const why = (typeof options.reason === "string" ? options.reason : options.reason?.note)?.trim() || "Confirmed live wording";
  return mutateGlossaryReview(
    locale,
    confirmations.map(({ term, expectedRevision }) => ({
      term,
      expectedRevision,
      action: "confirm" as const,
      reason: chosen ? { kind: chosen.kind, note: `${why} (revision ${expectedRevision})` } : `${why} (revision ${expectedRevision})`,
    })),
    actor,
    options.collisionConfirmation,
  );
}

export type GlossaryImportDraft = GlossaryDraft & { details?: GlossaryDetailsInput };

export type GlossaryImportDraftWrite = {
  proposed: GlossaryDraft;
  current: GlossaryLiveRow | undefined;
  reviewRevision: number;
  details: GlossaryDetails;
  actor: string;
  now: number;
  reason: ReviewReason | string;
};

export async function saveGlossaryImportDraft(
  tx: ReviewTransaction,
  locale: string,
  { proposed, current, reviewRevision, details, actor, now, reason }: GlossaryImportDraftWrite,
): Promise<ReviewEntry> {
  assertDataWritesNotFrozen("saveGlossaryImportDraft");
  if (!current)
    await tx.query(
      `INSERT INTO "translationGlossary" ("locale", "term", "target", "kind", "status", "source", "updated_at") VALUES ($1,$2,$3,$4,'draft','human',$5) ON CONFLICT DO NOTHING`,
      [locale, proposed.term, proposed.target, proposed.kind, now],
    );
  return mutateReviewEntryInTransaction(
    tx,
    {
      locale,
      scope: "glossary",
      sourceId: proposed.term,
      source: proposed.term,
      context: proposed.kind,
      target: proposed.target,
      glossary: details,
      expectedRevision: reviewRevision,
      action: "save",
      actor,
      reason,
    },
    {
      ...(current?.status === "approved"
        ? { seedApproved: liveSnapshot(current) }
        : { seedDraft: current ? liveSnapshot(current) : snapshot(proposed) }),
      beforeTransition: async (locked) => {
        const found = await locked.query(
          'SELECT "updated_at", "target", "source" FROM "translationGlossary" WHERE "locale"=$1 AND "term"=$2 FOR UPDATE',
          [locale, proposed.term],
        );
        const actual = found.rows[0];
        if (
          !actual ||
          Number(actual.updated_at) !== (current?.updated_at ?? now) ||
          (!current &&
            (actual.target !== proposed.target ||
              actual.source !== "human"))
        )
          throw new TranslationReviewConflictError();
      },
    },
  );
}

export async function importGlossaryDrafts(
  locale: string,
  rows: GlossaryImportDraft[],
  actor: string,
): Promise<number> {
  assertDataWritesNotFrozen("importGlossaryDrafts");
  const [baseRows, reviews] = await Promise.all([
    readGlossaryRows(locale),
    readReviewEntries(locale, "glossary"),
  ]);
  const base = new Map(baseRows.map((row) => [row.term, row]));
  const byReview = new Map(reviews.map((row) => [row.sourceId, row]));
  const details = new Map(rows.map((proposed) => {
    const current = base.get(proposed.term);
    const draft = byReview.get(proposed.term)?.draft;
    const carried = draft ? glossaryDetailsOfSnapshot(draft) : current ? liveDetails(current) : undefined;
    return [proposed.term, carryGlossaryDetails(carried ?? normalizeGlossaryDetails(undefined), proposed.details, proposed.target)];
  }));
  const now = Date.now();
  await getPostgresClient().sqlTransaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `translation-glossary:${locale}`,
    ]);
    for (const proposed of [...rows].sort((a, b) =>
      a.term.localeCompare(b.term),
    )) {
      await saveGlossaryImportDraft(tx, locale, {
        proposed: { term: proposed.term, target: proposed.target, kind: proposed.kind },
        current: base.get(proposed.term),
        reviewRevision: byReview.get(proposed.term)?.revision ?? 0,
        details: details.get(proposed.term)!,
        actor,
        now,
        reason: "CSV import; approval status was not imported",
      });
    }
  });
  return rows.length;
}
