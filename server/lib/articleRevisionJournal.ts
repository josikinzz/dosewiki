import { PostgresError } from "../../lib/postgres/runtime/values"
import type { Doc, Id } from "../../lib/postgres/runtime/dataModel"
import type { MutationCtx, QueryCtx } from "../../lib/postgres/runtime/server"
import type { AuthorizedActor } from "./auth";
import { contentHash } from "../../lib/proposals/contentHash";
import { deriveSubmittedBy } from "../../lib/changelog/submitterStamp";
import { articleChangePatch, articleDocument, sameArticleValue, type ArticleDocument } from "./articleLifecycleValidation";
import { articleContentFingerprint, articleContentForHash, articleFingerprintOf, articleReviewRevision } from "./articleReviewRevision";
import { encodeFieldPathKey, getArticleValueByPath } from "../../src/data/schema/fieldPath";
import { REVIEW_INITIAL_REVISION, deriveReviewState, type ReviewState } from "../../src/schema/substance/editorial";
import { articleFieldChanges } from "../../lib/proposals/articlePatch";
import { synthesizeChangeNote } from "../../src/features/article/editing/changeNote";

export const CHANGELOG_SESSION_WINDOW_MS = 10 * 60 * 1000;
export const AUTOSAVE_COALESCE_WINDOW_MS = CHANGELOG_SESSION_WINDOW_MS;
export const AUTOSAVE_COALESCE_MAX_AGE_MS = 60 * 60 * 1000;
export const ARTICLE_BASE_LOOKUP_LIMIT = 200;
const ARTICLE_BASE_LOOKUP_PAGE = 25;
const AUTOSAVE_CHANGE_PREFIX = "autosave-";
const CHANGELOG_SESSION_PREFIX = "article-session-";
const CHANGELOG_SESSION_SCAN_LIMIT = 8;

function changedFieldsLine(changed: string[], title: string): string {
  return `Changed ${changed.join(", ")} on ${title}.`;
}

async function openChangelogSession(ctx: MutationCtx, slug: string, actorEmail: string, now: Date) {
  const recent = await ctx.db.query("changelog").withIndex("by_submitted_by", (q) => q.eq("submittedBy", deriveSubmittedBy(actorEmail)))
    .order("desc").take(CHANGELOG_SESSION_SCAN_LIMIT);
  const entry = recent.find((row) => row.articles.some((article) => article.slug === slug));
  if (!entry || !entry.entryId.startsWith(CHANGELOG_SESSION_PREFIX)) return null;
  const head = await ctx.db.get(entry.entryId.slice(CHANGELOG_SESSION_PREFIX.length) as Id<"articleRevisions">);
  if (!head || head.slug !== slug || head.actorEmail !== actorEmail || !head.before) return null;
  const age = now.getTime() - Date.parse(head.createdAt);
  if (!(age >= 0 && age <= CHANGELOG_SESSION_WINDOW_MS)) return null;
  const latestQuery = ctx.db.query("articleRevisions").withIndex("by_slug", (q) => q.eq("slug", slug)).order("desc");
  const latest = await (typeof latestQuery.select === "function"
    ? latestQuery.select({ columns: ["_id", "actorEmail", "createdAt"] })
    : latestQuery).first();
  if (!latest || latest.actorEmail !== actorEmail || Date.parse(latest.createdAt) !== Date.parse(entry.createdAt)) return null;
  return { entry, before: head.before as ArticleDocument };
}

export async function loadArticle(ctx: QueryCtx | MutationCtx, slug: string) {
  const rows = await ctx.db.query("substanceIndex").withIndex("by_slug", (q) => q.eq("slug", slug)).take(2);
  if (rows.length !== 1) throw new PostgresError({ code: "ARTICLE_NOT_FOUND", message: "The article is missing or its slug is ambiguous." });
  return rows[0];
}

export function articleRevisionHash(article: Record<string, unknown>, revision: string | null): string {
  return contentHash({ article: articleContentForHash(article), revision });
}

export function revisionResultHash(revision: Pick<Doc<"articleRevisions">, "_id" | "after">): string {
  return articleRevisionHash(revision.after as Record<string, unknown>, revision._id);
}

export async function articleBaseHash(ctx: QueryCtx | MutationCtx, article: ArticleDocument): Promise<string> {
  const latestQuery = ctx.db.query("articleRevisions").withIndex("by_slug", (q) => q.eq("slug", article.slug!)).order("desc");
  const latest = await (typeof latestQuery.select === "function"
    ? latestQuery.select({ columns: ["_id"] })
    : latestQuery).first();
  return articleRevisionHash(article, latest?._id ?? null);
}

export type ArticleBaseStatus = "current" | "exact" | "unknown";
export type ArticleBaseLookup = { status: ArticleBaseStatus; article: ArticleDocument | null };

export async function findArticleBase(
  ctx: QueryCtx | MutationCtx,
  current: ArticleDocument,
  currentHash: string,
  target: string,
  limit = ARTICLE_BASE_LOOKUP_LIMIT,
): Promise<ArticleBaseLookup> {
  if (target === currentHash) return { status: "current", article: null };
  let cursor: string | null = null;
  let scanned = 0;
  let newer: Doc<"articleRevisions"> | null = null;
  const beforeMatches = (row: Doc<"articleRevisions">, olderId: string | null) =>
    articleRevisionHash(row.before as Record<string, unknown>, olderId) === target;
  while (scanned < limit) {
    const page = await ctx.db.query("articleRevisions").withIndex("by_slug", (q) => q.eq("slug", current.slug!)).order("desc")
      .paginate({ cursor, numItems: Math.min(ARTICLE_BASE_LOOKUP_PAGE, limit - scanned) });
    for (const row of page.page) {
      if (scanned === 0 && contentHash({ article: current, revision: row._id }) === target) return { status: "exact", article: current };
      if (newer && beforeMatches(newer, row._id)) return { status: "exact", article: newer.before as ArticleDocument };
      scanned += 1;
      if (row.resultHash === target || revisionResultHash(row) === target) return { status: "exact", article: row.after as ArticleDocument };
      if (row.baseHash === target) return { status: "exact", article: row.before as ArticleDocument };
      newer = row;
    }
    if (page.isDone) {
      if (newer && beforeMatches(newer, null)) return { status: "exact", article: newer.before as ArticleDocument };
      break;
    }
    cursor = page.continueCursor;
  }
  return { status: "unknown", article: null };
}

async function coalescibleAutosave(ctx: MutationCtx, slug: string, actorEmail: string, baseHash: string, now: Date) {
  const latestQuery = ctx.db.query("articleRevisions").withIndex("by_slug", (q) => q.eq("slug", slug)).order("desc");
  const meta = await (typeof latestQuery.select === "function"
    ? latestQuery.select({ columns: ["_id", "_creationTime", "actorEmail", "restoredFrom", "changeId", "createdAt", "resultHash"] })
    : latestQuery).first();
  if (!meta || meta.actorEmail !== actorEmail || meta.restoredFrom || !meta.changeId.startsWith(AUTOSAVE_CHANGE_PREFIX)) return null;
  const idle = now.getTime() - Date.parse(meta.createdAt);
  const age = now.getTime() - meta._creationTime;
  if (!(idle >= 0 && idle <= AUTOSAVE_COALESCE_WINDOW_MS) || !(age >= 0 && age <= AUTOSAVE_COALESCE_MAX_AGE_MS)) return null;
  if (meta.resultHash && meta.resultHash !== baseHash) return null;
  const full = "after" in meta ? (meta as Doc<"articleRevisions">) : await ctx.db.get("articleRevisions", meta._id);
  if (!full || revisionResultHash(full) !== baseHash) return null;
  return full;
}

async function markChangedArticleEvidence(ctx: MutationCtx, before: ArticleDocument, after: ArticleDocument, actorEmail: string, changedSections: string[]) {
  if (!changedSections.length) return;
  const referencesChanged = changedSections.includes("references");
  const changedReferenceIds = referencesChanged ? new Set<string>() : null;
  if (changedReferenceIds) {
    const beforeById = new Map<string, unknown[]>();
    const afterById = new Map<string, unknown[]>();
    for (const reference of before.references ?? []) {
      const group = beforeById.get(reference.id);
      if (group) group.push(reference);
      else beforeById.set(reference.id, [reference]);
    }
    for (const reference of after.references ?? []) {
      const group = afterById.get(reference.id);
      if (group) group.push(reference);
      else afterById.set(reference.id, [reference]);
    }
    for (const [id, references] of beforeById) {
      const current = afterById.get(id);
      if (!current || !sameArticleValue(references, current)) changedReferenceIds.add(id);
    }
    for (const id of afterById.keys()) {
      if (!beforeById.has(id)) changedReferenceIds.add(id);
    }
  }
  const evidenceQuery = ctx.db.query("citationEvidence").withIndex("by_slug", (q) => q.eq("slug", after.slug!));
  const evidence = await (typeof evidenceQuery.select === "function"
    ? evidenceQuery.select({ columns: ["_id", "section", "fieldPath", "referenceIds"] })
    : evidenceQuery).take(1001);
  if (evidence.length > 1000) throw new PostgresError({ code: "ARTICLE_EVIDENCE_LIMIT", message: "This article has too much evidence for one atomic edit. Use the citation workbench to split its evidence first." });
  const fieldChangedCache = new Map<string, boolean>();
  const matchingIds: Id<"citationEvidence">[] = [];
  for (const row of evidence) {
    const section = row.fieldPath?.split(/[.[]/, 1)[0] ?? row.section;
    let fieldChanged = section !== "references" && changedSections.includes(section);
    if (fieldChanged && row.fieldPath) {
      const cached = fieldChangedCache.get(row.fieldPath);
      if (cached !== undefined) {
        fieldChanged = cached;
      } else {
        let beforeValue = getArticleValueByPath(before, row.fieldPath);
        let afterValue = getArticleValueByPath(after, row.fieldPath);
        if (beforeValue === undefined && afterValue === undefined) {
          const legacyPath = row.fieldPath.split(".").map(encodeFieldPathKey).join(".");
          beforeValue = getArticleValueByPath(before, legacyPath);
          afterValue = getArticleValueByPath(after, legacyPath);
        }
        if (beforeValue !== undefined || afterValue !== undefined) {
          fieldChanged = !sameArticleValue(beforeValue, afterValue);
        }
        fieldChangedCache.set(row.fieldPath, fieldChanged);
      }
    }
    if (!fieldChanged && (!changedReferenceIds || !row.referenceIds.some((id) => changedReferenceIds.has(id)))) continue;
    matchingIds.push(row._id);
  }
  if (!matchingIds.length) return;
  const patch = {
    status: "needs_review" as const,
    entailmentVerdict: "uncertain" as const,
    strictReviewEvidence: undefined,
    statusReason: "Article content or reference metadata changed; retained support must be rechecked against this revision.",
    updatedBy: actorEmail,
    updatedAt: new Date().toISOString(),
  };
  if (ctx.db.patchMany) {
    await ctx.db.patchMany("citationEvidence", matchingIds, patch);
  } else {
    for (const id of matchingIds) await ctx.db.patch(id, patch);
  }
}

export async function recordArticleRevision(ctx: MutationCtx, input: {
  before: ArticleDocument; after: ArticleDocument; actor: Pick<AuthorizedActor, "email" | "role">;
  changeId: string; baseHash: string; summary: string; restoredFrom?: Id<"articleRevisions">; publicChangelog?: boolean;
  markEvidence?: boolean; changelogSession?: boolean; autosave?: boolean; changed?: string[];
}) {
  const started = new Date();
  const now = started.toISOString();
  const changed = input.changed ?? Object.keys(articleChangePatch(input.before, input.after));
  if (input.markEvidence !== false) await markChangedArticleEvidence(ctx, input.before, input.after, input.actor.email, changed);
  const head = input.autosave && !input.restoredFrom
    ? await coalescibleAutosave(ctx, input.after.slug!, input.actor.email, input.baseHash, started)
    : null;
  const session = (input.changelogSession || head) && input.publicChangelog !== false
    ? await openChangelogSession(ctx, input.after.slug!, input.actor.email, started)
    : null;
  const articles = [{ id: input.after.id ?? 0, title: input.after.title, slug: input.after.slug! }];
  if (head) {
    const resultHash = articleRevisionHash(input.after, head._id);
    await ctx.db.patch(head._id, { after: input.after, resultHash, summary: input.summary, createdAt: now });
    if (input.publicChangelog !== false) {
      const entryId = `${CHANGELOG_SESSION_PREFIX}${head._id}`;
      const entry = session?.entry ?? await ctx.db.query("changelog").withIndex("by_entry_id", (q) => q.eq("entryId", entryId)).first();
      const sessionBefore = session?.before ?? head.before as ArticleDocument;
      const sessionChanged = Object.keys(articleChangePatch(sessionBefore, input.after));
      const note = {
        createdAt: now,
        message: synthesizeChangeNote(articleFieldChanges(sessionBefore, input.after)) || input.summary,
        markdown: changedFieldsLine(sessionChanged.length ? sessionChanged : changed, input.after.title),
        articles,
      };
      if (entry) await ctx.db.patch(entry._id, note);
      else await ctx.db.insert("changelog", { entryId, submittedBy: deriveSubmittedBy(input.actor.email), ...note });
    }
    return { revisionId: head._id, article: input.after, baseHash: resultHash, changeId: input.changeId };
  }
  const revisionDoc = {
    slug: input.after.slug!, changeId: input.autosave ? `${AUTOSAVE_CHANGE_PREFIX}${input.changeId}` : input.changeId,
    actorEmail: input.actor.email, actorRole: input.actor.role,
    before: input.before, after: input.after, baseHash: input.baseHash, summary: input.summary,
    createdAt: now, ...(input.restoredFrom ? { restoredFrom: input.restoredFrom } : {}),
  };
  let revisionId: Id<"articleRevisions">;
  let resultHash: string;
  if (ctx.db.mintId && ctx.db.insertWithId) {
    revisionId = ctx.db.mintId("articleRevisions");
    resultHash = articleRevisionHash(input.after, revisionId);
    await ctx.db.insertWithId("articleRevisions", revisionId, { ...revisionDoc, resultHash });
  } else {
    revisionId = await ctx.db.insert("articleRevisions", { ...revisionDoc, resultHash: "" });
    resultHash = articleRevisionHash(input.after, revisionId);
    await ctx.db.patch(revisionId, { resultHash });
  }
  if (session) {
    const sessionChanged = Object.keys(articleChangePatch(session.before, input.after));
    await ctx.db.patch(session.entry._id, {
      createdAt: now,
      message: synthesizeChangeNote(articleFieldChanges(session.before, input.after)) || input.summary,
      markdown: changedFieldsLine(sessionChanged.length ? sessionChanged : changed, input.after.title),
      articles,
    });
  } else if (input.publicChangelog !== false) {
    await ctx.db.insert("changelog", {
      entryId: `${input.changelogSession ? CHANGELOG_SESSION_PREFIX : "article-"}${revisionId}`, createdAt: now, message: input.summary,
      markdown: changedFieldsLine(changed, input.after.title),
      submittedBy: deriveSubmittedBy(input.actor.email),
      articles,
    });
  }
  return { revisionId, article: input.after, baseHash: resultHash, changeId: input.changeId };
}

export function articleRevisionResult(revision: Doc<"articleRevisions">) {
  return { revisionId: revision._id, article: revision.after, baseHash: revisionResultHash(revision), changeId: revision.changeId };
}

const REVIEW_REVISION_SCAN_LIMIT = 1000;

async function moleculeChemistry(ctx: QueryCtx | MutationCtx, slug: string) {
  return ctx.db.query("moleculeOverrides").withIndex("by_slug", (q) => q.eq("slug", slug)).first();
}

export async function publishedArticleRevision(ctx: QueryCtx | MutationCtx, slug: string): Promise<string> {
  const article = await loadArticle(ctx, slug);
  return articleReviewRevision(articleDocument(article), await moleculeChemistry(ctx, slug));
}

export type PublicReviewFields = { review_state: ReviewState; reviewed_revision?: string };

export async function publicReviewFields(ctx: QueryCtx | MutationCtx, slug: string, status: unknown): Promise<PublicReviewFields> {
  if (status !== "completed") return { review_state: deriveReviewState({ status }, "") };
  const article = await loadArticle(ctx, slug);
  const review = article.editorial_review as { status?: unknown; reviewed_revision?: unknown } | undefined;
  const revision = articleReviewRevision(articleDocument(article), await moleculeChemistry(ctx, slug));
  const signed = review?.reviewed_revision;
  return { review_state: deriveReviewState(review, revision), ...(typeof signed === "string" ? { reviewed_revision: signed } : {}) };
}

async function articleRevisionsOldestFirst(ctx: QueryCtx | MutationCtx, slug: string) {
  const revisions = await ctx.db.query("articleRevisions").withIndex("by_slug", (q) => q.eq("slug", slug)).order("asc").take(REVIEW_REVISION_SCAN_LIMIT + 1);
  if (revisions.length > REVIEW_REVISION_SCAN_LIMIT) {
    throw new PostgresError({ code: "ARTICLE_REVISION_LIMIT", message: "This article has too many revisions to locate a review sign-off." });
  }
  return revisions;
}

export async function journalStoredArticle(ctx: MutationCtx, slug: string, actor: Pick<AuthorizedActor, "email" | "role">) {
  const current = articleDocument(await loadArticle(ctx, slug));
  const latest = await ctx.db.query("articleRevisions").withIndex("by_slug", (q) => q.eq("slug", slug)).order("desc").first();
  const fingerprint = articleContentFingerprint(current);
  if (latest && articleContentFingerprint(latest.after as ArticleDocument) === fingerprint) return;
  await recordArticleRevision(ctx, {
    before: (latest?.after as ArticleDocument | undefined) ?? current,
    after: current,
    actor,
    changeId: `review-snapshot-${Date.now().toString(36)}-${fingerprint.slice(0, 12)}`,
    baseHash: await articleBaseHash(ctx, current),
    summary: "Recorded the stored article for a review",
    publicChangelog: false,
    markEvidence: false,
  });
}

export async function articleAtRevision(
  ctx: QueryCtx | MutationCtx,
  slug: string,
  revision: string,
  current: ArticleDocument,
): Promise<ArticleDocument | null> {
  const revisions = await articleRevisionsOldestFirst(ctx, slug);
  if (revision === REVIEW_INITIAL_REVISION) return (revisions[0]?.before as ArticleDocument | undefined) ?? current;
  const fingerprint = articleFingerprintOf(revision);
  if (fingerprint === null) {
    const signed = revisions.find((row) => row.resultHash === revision);
    return signed ? (signed.after as ArticleDocument) : null;
  }
  if (articleContentFingerprint(current) === fingerprint) return current;
  for (let index = revisions.length - 1; index >= 0; index -= 1) {
    const after = revisions[index].after as ArticleDocument;
    if (articleContentFingerprint(after) === fingerprint) return after;
  }
  const first = revisions[0]?.before as ArticleDocument | undefined;
  return first && articleContentFingerprint(first) === fingerprint ? first : null;
}

export async function isArticleRevision(ctx: QueryCtx | MutationCtx, slug: string, revision: string): Promise<boolean> {
  const current = articleDocument(await loadArticle(ctx, slug));
  return (await articleAtRevision(ctx, slug, revision, current)) !== null;
}
