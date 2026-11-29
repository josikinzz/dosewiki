import "server-only";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import { assertDataWritesNotFrozen } from "../runtime/dataWriteFreeze";
import type { GlossaryMention } from "./glossaryConflicts";
import { glossaryMentionsFor } from "./glossaryConflictCheck";
import type { TranslationRecordKind } from "./liveTranslation";
import type { ReviewTransaction } from "./reviewStore";
import type { ReviewSnapshot } from "./reviewTypes";
import { memoizedSubset } from "./glossaryConflicts";

export type ApprovalChangeGlossaryRow = { term: string; target: string; variants: string[]; earlier: string | null; next: string | null };

export type ApprovalChange = {
  id: number;
  locale: string;
  kind: TranslationRecordKind;
  slug: string;
  sourceId: string;
  field: string;
  english: string;
  earlierSource: string;
  earlierTarget: string;
  earlierApprover: string;
  earlierApproverName: string;
  nextTarget: string;
  actor: string;
  actorName: string;
  glossary: ApprovalChangeGlossaryRow[];
  createdAt: number;
};

function renderingIn(text: string, forms: readonly string[]): string | null {
  return forms.find((form) => form && text.includes(form)) ?? null;
}

export function differingGlossaryRows(index: readonly GlossaryMention[], english: string, earlier: string, next: string): ApprovalChangeGlossaryRow[] {
  return glossaryMentionsFor(english, memoizedSubset(index, "approved-running-text", (row) => row.approved && !row.labelOnly)).flatMap((row) => {
    const forms = [row.target, ...(row.variants ?? [])];
    const before = renderingIn(earlier, forms);
    const after = renderingIn(next, forms);
    return before === after ? [] : [{ term: row.term, target: row.target, variants: [...(row.variants ?? [])], earlier: before, next: after }];
  });
}

export type ApprovalChangeInput = {
  locale: string;
  kind: TranslationRecordKind;
  slug: string;
  sourceId: string;
  field: string;
  english: string;
  earlier: ReviewSnapshot | null;
  nextTarget: string;
  actor: string;
  revision: number;
  glossary: readonly GlossaryMention[];
};

export async function recordApprovalChangeInTransaction(tx: ReviewTransaction, input: ApprovalChangeInput): Promise<boolean> {
  assertDataWritesNotFrozen("recordApprovalChange");
  const earlier = input.earlier;
  if (!earlier || earlier.target.trim() === input.nextTarget.trim()) return false;
  const approver = await tx.query(
    `SELECT "actor" FROM "translationReviewHistory" WHERE "locale" = $1 AND "scope" = 'narrative' AND "source_id" = $2 AND "action" IN ('approve','page-approve') ORDER BY "revision" DESC LIMIT 1`,
    [input.locale, input.sourceId],
  );
  const earlierApprover = (approver.rows[0] as { actor?: string } | undefined)?.actor;
  if (!earlierApprover || earlierApprover === input.actor) return false;
  const glossary = differingGlossaryRows(input.glossary, input.english, earlier.target, input.nextTarget);
  await tx.query(
    `INSERT INTO "translationApprovalChanges" ("locale","kind","slug","source_id","field","english","earlier_source","earlier_target","earlier_approver","next_target","actor","revision","glossary","created_at") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14)`,
    [input.locale, input.kind, input.slug, input.sourceId, input.field, input.english, earlier.source, earlier.target, earlierApprover, input.nextTarget, input.actor, input.revision, JSON.stringify(glossary), Date.now()],
  );
  return true;
}

type StoredChange = {
  id: string | number; locale: string; kind: TranslationRecordKind; slug: string; source_id: string; field: string; english: string;
  earlier_source: string; earlier_target: string; earlier_approver: string; next_target: string; actor: string;
  glossary: ApprovalChangeGlossaryRow[]; created_at: string | number; earlier_name: string | null; actor_name: string | null;
};

export async function readOpenApprovalChanges(locale: string, viewer: string): Promise<ApprovalChange[]> {
  const rows = await getPostgresClient().sql<StoredChange>(
    `SELECT c.*, coalesce(e."name", e."username") AS earlier_name, coalesce(a."name", a."username") AS actor_name
       FROM "translationApprovalChanges" c
       LEFT JOIN "memberships" e ON e."email" = c."earlier_approver"
       LEFT JOIN "memberships" a ON a."email" = c."actor"
      WHERE c."locale" = $1 AND c."seen_at" IS NULL
        AND (c."earlier_approver" = $2 OR (c."actor" = $2 AND jsonb_array_length(c."glossary") > 0))
      ORDER BY c."id" DESC LIMIT 200`,
    [locale, viewer],
  );
  return rows.map((row) => ({
    id: Number(row.id), locale: row.locale, kind: row.kind, slug: row.slug, sourceId: row.source_id, field: row.field, english: row.english,
    earlierSource: row.earlier_source, earlierTarget: row.earlier_target, earlierApprover: row.earlier_approver,
    earlierApproverName: row.earlier_name ?? "another translator", nextTarget: row.next_target, actor: row.actor,
    actorName: row.actor_name ?? "another translator", glossary: Array.isArray(row.glossary) ? row.glossary : [], createdAt: Number(row.created_at),
  }));
}

export async function markApprovalChangeSeen(input: { id: number; locale: string; viewer: string }): Promise<boolean> {
  assertDataWritesNotFrozen("markApprovalChangeSeen");
  const rows = await getPostgresClient().sql<{ id: string }>(
    `UPDATE "translationApprovalChanges" SET "seen_by" = $3, "seen_at" = $4 WHERE "id" = $1 AND "locale" = $2 AND "seen_at" IS NULL AND ("earlier_approver" = $3 OR "actor" = $3) RETURNING "id"`,
    [input.id, input.locale, input.viewer, Date.now()],
  );
  return rows.length > 0;
}
