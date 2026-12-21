import { assertDataWritesNotFrozen } from "../lib/runtime/dataWriteFreeze";
import { commitArticleChange, withStoredEditorialReview } from "./lib/articleWrite";
import { PostgresError, v } from "../lib/postgres/runtime/values";
import { query, type MutationCtx, type QueryCtx } from "../lib/postgres/runtime/server";
import { mutation, internalMutation } from "./lib/indexedMutation";
import { requireRole } from "./lib/auth";
import { contentHash } from "../lib/proposals/contentHash";
import { substanceArticleLightValidator } from "./lib/validators";
import { articleConflict, articleDocument, sameArticleValue, validateArticleChange } from "./lib/articleLifecycleValidation";
import { articleBaseHash, articleRevisionHash, articleRevisionResult, findArticleBase, loadArticle, revisionResultHash, type ArticleBaseLookup } from "./lib/articleRevisionJournal";
import { submitHandler } from "./changeProposals";
import { proposalHashDocument } from "./lib/changeProposalTargets";
import type { Id } from "../lib/postgres/runtime/dataModel";
import { projectProposalSummary } from "../lib/proposals/proposalPublic";
import { articleFieldChanges } from "../lib/proposals/articlePatch";
import { recordFeedbackCorrectionLink } from "./articleFeedback";
import { isArticleEditorSection } from "../src/features/article/articleSections";
import type { FeedbackRef } from "../src/features/intake/feedbackCorrection";

const authArgs = { apiKey: v.optional(v.string()), actorEmail: v.optional(v.string()) };
export const get = query({
  args: { ...authArgs, slug: v.string(), baseHash: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, { ...args, adminIntent: "editorArticleWrite" }, "editor");
    const row = await loadArticle(ctx, args.slug);
    const article = articleDocument(row);
    const [draft, history, proposalLinks] = await Promise.all([
      ctx.db.query("articleDrafts").withIndex("by_owner_slug", (q) => q.eq("ownerEmail", actor.email).eq("slug", args.slug)).unique(),
      ctx.db.query("articleRevisions").withIndex("by_slug", (q) => q.eq("slug", args.slug)).order("desc").take(4),
      actor.role === "admin"
        ? ctx.db.query("articleProposalTargets").withIndex("by_slug_created", (q) => q.eq("slug", args.slug)).order("desc").take(4)
        : ctx.db.query("articleProposalTargets").withIndex("by_owner_slug_created", (q) => q.eq("ownerEmail", actor.email).eq("slug", args.slug)).order("desc").take(4),
    ]);
    const baseHash = articleRevisionHash(article, history[0]?._id ?? null);
    const proposals = await Promise.all(proposalLinks.map((link) => ctx.db.get(link.proposalId)));
    const draftBaseHash = args.baseHash?.trim() || (draft?.article ? draft.baseHash : null);
    const base: ArticleBaseLookup = draftBaseHash ? await findArticleBase(ctx, article, baseHash, draftBaseHash) : { status: "current", article: null };
    return {
      article, baseHash,
      draft: draft?.article ? { article: draft.article, baseHash: draft.baseHash, version: draft.version, updatedAt: draft.updatedAt, revisionOf: draft.revisionOf } : null,
      draftVersion: draft?.version ?? 0,
      draftBaseHash: draftBaseHash ?? baseHash,
      draftBaseStatus: base.status,
      draftBaseArticle: base.article,
      history: history.map((row) => ({
        revisionId: row._id, actorEmail: row.actorEmail, createdAt: row.createdAt, changes: articleFieldChanges(row.before, row.after),
        summary: row.summary, baseHash: row.baseHash, resultHash: revisionResultHash(row),
      })),
      proposals: proposals.filter((proposal) => proposal && (actor.role === "admin" || proposal.proposedBy === actor.email))
        .map((proposal) => projectProposalSummary(proposal!, actor.email)),
    };
  },
});

export async function mineHandler(ctx: QueryCtx, args: { apiKey?: string; actorEmail?: string }) {
  if (!args.actorEmail?.trim()) {
    throw new PostgresError({ code: "ACTOR_REQUIRED", message: "A signed-in member is required to list their drafts and proposals." });
  }
  const actor = await requireRole(ctx, { ...args, adminIntent: "editorArticleWrite" }, "editor");
  const [drafts, submitted, returned] = await Promise.all([
    ctx.db.query("articleDrafts").withIndex("by_owner_slug", (q) => q.eq("ownerEmail", actor.email)).collect(),
    ctx.db.query("changeProposals").withIndex("by_proposed_by_status", (q) => q.eq("proposedBy", actor.email).eq("status", "submitted")).collect(),
    ctx.db.query("changeProposals").withIndex("by_proposed_by_status", (q) => q.eq("proposedBy", actor.email).eq("status", "changes_requested")).collect(),
  ]);
  return {
    drafts: drafts
      .filter((row) => row.ownerEmail === actor.email && row.article)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map((row) => ({ slug: row.slug, title: row.article?.title ?? row.slug, updatedAt: row.updatedAt })),
    proposals: [...submitted, ...returned]
      .filter((row) => row.proposedBy === actor.email)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map((row) => projectProposalSummary(row, actor.email)),
  };
}
export const mine = query({ args: authArgs, handler: mineHandler });

const actionValidator = v.union(v.literal("saveDraft"), v.literal("discardDraft"), v.literal("publish"), v.literal("submit"), v.literal("restore"));
const writeArgs = {
  ...authArgs, action: actionValidator, slug: v.string(), baseHash: v.string(), changeId: v.string(),
  article: v.optional(substanceArticleLightValidator), summary: v.optional(v.string()),
  revisionId: v.optional(v.id("articleRevisions")), revisionOf: v.optional(v.id("changeProposals")), draftVersion: v.optional(v.number()),
  feedbackRef: v.optional(v.object({ id: v.string(), section: v.optional(v.string()) })),
  autosave: v.optional(v.boolean()),
};
type WriteArgs = {
  apiKey?: string; actorEmail?: string; action: "saveDraft" | "discardDraft" | "publish" | "submit" | "restore";
  slug: string; baseHash: string; changeId: string; article?: { id: number | null; title: string; slug?: string } & Record<string, unknown>;
  summary?: string; revisionId?: Id<"articleRevisions">; revisionOf?: Id<"changeProposals">; draftVersion?: number;
  feedbackRef?: FeedbackRef;
  autosave?: boolean;
};

async function checkedFeedbackRef(ctx: MutationCtx, ref: FeedbackRef | undefined, slug: string): Promise<FeedbackRef | undefined> {
  if (!ref) return undefined;
  const feedback = await ctx.db.query("articleFeedback").withIndex("by_public_id", (q) => q.eq("id", ref.id)).first();
  if (!feedback || feedback.substance_slug !== slug) {
    throw new PostgresError({ code: "FEEDBACK_REF_INVALID", message: "The reader feedback this correction answers is not about this article." });
  }
  const section = isArticleEditorSection(ref.section) ? ref.section : undefined;
  return section ? { id: ref.id, section } : { id: ref.id };
}

export async function writeHandler(ctx: MutationCtx, args: WriteArgs) {
  assertDataWritesNotFrozen("articleLifecycle:write");
  const actor = await requireRole(ctx, { apiKey: args.apiKey, actorEmail: args.actorEmail, adminIntent: "editorArticleWrite" }, args.action === "publish" || args.action === "restore" ? "admin" : "editor");
  if (args.action === "publish" && args.revisionOf) throw new PostgresError({ code: "PROPOSAL_SELF_APPROVAL", message: "Changes linked to a proposal must use its independent review workflow." });
  if (!/^[A-Za-z0-9][A-Za-z0-9:_-]{7,159}$/.test(args.changeId)) throw new PostgresError({ code: "ARTICLE_CHANGE_ID", message: "Supply one stable change ID for this operation and retain it when retrying." });
  const { apiKey: _secret, actorEmail: _email, ...request } = args;
  const fingerprint = contentHash(request);
  const receipt = await ctx.db.query("articleDraftReceipts").withIndex("by_owner_change", (q) => q.eq("ownerEmail", actor.email).eq("changeId", args.changeId)).unique();
  if (receipt) {
    if (receipt.fingerprint !== fingerprint) throw new PostgresError({ code: "ARTICLE_CHANGE_REUSED", message: "This change ID was used for different content. Keep the original request when retrying." });
    if (receipt.result.revisionId) {
      const revision = await ctx.db.get(receipt.result.revisionId as Id<"articleRevisions">);
      if (!revision) throw new PostgresError({ code: "ARTICLE_REVISION_MISSING", message: "The committed revision is unavailable." });
      return { ...articleRevisionResult(revision), draftVersion: receipt.result.draftVersion };
    }
    return receipt.result;
  }
  const row = await loadArticle(ctx, args.slug);
  const before = articleDocument(row);
  const baseHash = await articleBaseHash(ctx, before);
  const draft = await ctx.db.query("articleDrafts").withIndex("by_owner_slug", (q) => q.eq("ownerEmail", actor.email).eq("slug", args.slug)).unique();
  const checkDraftVersion = () => {
    if ((args.draftVersion ?? 0) !== (draft?.version ?? 0)) articleConflict("Your private draft changed in another tab. Reload the saved draft before saving or discarding it.");
  };
  let result: Record<string, unknown>;
  if (args.action === "discardDraft") {
    checkDraftVersion();
    const draftVersion = draft ? draft.version + 1 : 0;
    if (draft) await ctx.db.patch(draft._id, { article: undefined, revisionOf: undefined, version: draftVersion, updatedAt: new Date().toISOString() });
    result = { discarded: true, draft: null, draftVersion, baseHash, changeId: args.changeId };
  } else if (args.action === "saveDraft") {
    checkDraftVersion();
    const baseLookup = args.baseHash !== baseHash ? await findArticleBase(ctx, before, baseHash, args.baseHash) : null;
    const article = validateArticleChange(before, withStoredEditorialReview(before, args.article), false, false, baseLookup?.article ? { baseArticle: baseLookup.article } : undefined);
    const version = (draft?.version ?? 0) + 1;
    const document = { slug: args.slug, ownerEmail: actor.email, article, baseHash: args.baseHash, version, updatedAt: new Date().toISOString(), ...(args.revisionOf ? { revisionOf: args.revisionOf } : {}) };
    if (draft) await ctx.db.replace(draft._id, document); else await ctx.db.insert("articleDrafts", document);
    result = { draft: { version, baseHash: args.baseHash }, draftVersion: version, baseHash: args.baseHash, changeId: args.changeId };
  } else {
    if (args.baseHash !== baseHash) articleConflict();
    if (args.action === "publish" && args.autosave && draft?.article) articleConflict("You have a saved private draft of this article. Load the latest version to continue from it; autosave stays off until you publish or discard that draft.");
    const summary = args.summary?.trim() ?? "";
    if (!summary || summary.length > 500) throw new PostgresError({ code: "ARTICLE_SUMMARY_REQUIRED", message: "Describe this change in 1–500 characters." });
    let proposed = args.article;
    if (args.action === "restore") {
      if (!args.revisionId) throw new PostgresError({ code: "ARTICLE_REVISION_REQUIRED", message: "Choose the revision to restore." });
      const revision = await ctx.db.get(args.revisionId);
      if (!revision || revision.slug !== args.slug) throw new PostgresError({ code: "ARTICLE_REVISION_MISMATCH", message: "This revision does not belong to this article." });
      if (revisionResultHash(revision) !== baseHash) articleConflict("Newer work follows this revision. Its inverse cannot overwrite that work; open a fresh edit and reconcile the desired fields instead.");
      proposed = revision.before;
    }
    const article = validateArticleChange(
      before,
      withStoredEditorialReview(before, proposed),
      true,
      args.action === "restore",
      { tolerateWarnings: args.action === "submit" },
    );
    if (sameArticleValue(article, before)) throw new PostgresError({ code: "ARTICLE_UNCHANGED", message: "No article content changed." });
    const feedbackRef = args.action === "restore" ? undefined : await checkedFeedbackRef(ctx, args.feedbackRef, args.slug);
    if (args.action === "submit") {
      const proposal = await submitHandler(ctx, {
        apiKey: args.apiKey, actorEmail: args.actorEmail, payload: { articles: [article] }, summary,
        baselines: [{ kind: "article", key: args.slug, document: proposalHashDocument("article", before) }],
        ...(args.revisionOf ? { revisionOf: args.revisionOf } : {}),
        ...(feedbackRef ? { feedbackRef } : {}),
      }, {
        actor,
        preloadedArticles: new Map([[args.slug, { row, validated: article }]]),
      });
      if (feedbackRef) {
        await recordFeedbackCorrectionLink(ctx, { feedbackId: feedbackRef.id, slug: args.slug, actor: actor.email, change: { kind: "proposal", id: proposal.proposalId } });
      }
      result = { ...proposal, status: "submitted", changeId: args.changeId, baseHash };
    } else {
      result = await commitArticleChange(ctx, {
        row, before, after: article, actor, changeId: args.changeId, baseHash, verifiedBaseHash: baseHash, summary,
        ...(args.action === "restore" ? { restoredFrom: args.revisionId } : {}),
        ...(args.action === "publish" && args.autosave ? { changelogSession: true, autosave: true } : {}),
      });
      if (feedbackRef) {
        await recordFeedbackCorrectionLink(ctx, { feedbackId: feedbackRef.id, slug: args.slug, actor: actor.email, change: { kind: "revision", id: String(result.revisionId) } });
      }
    }
    let draftVersion = draft?.version ?? 0;
    if (draft?.article && args.draftVersion === draft.version) {
      draftVersion += 1;
      await ctx.db.patch(draft._id, { article: undefined, revisionOf: undefined, version: draftVersion, updatedAt: new Date().toISOString() });
    }
    result.draftVersion = draftVersion;
  }
  const receiptResult = "revisionId" in result ? { revisionId: result.revisionId, draftVersion: result.draftVersion } : result;
  await ctx.db.insert("articleDraftReceipts", { ownerEmail: actor.email, changeId: args.changeId, fingerprint, result: receiptResult });
  return result;
}
export const write = mutation({ args: writeArgs, handler: writeHandler });

export const backfillArticleProposalTargets = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, args) => {
    const page = await ctx.db.query("changeProposals").withIndex("by_created_at").paginate({ cursor: args.cursor ?? null, numItems: 8 });
    for (const proposal of page.page) {
      for (const target of proposal.targets) {
        if (target.kind !== "article") continue;
        const existing = await ctx.db.query("articleProposalTargets").withIndex("by_proposal_slug", (q) => q.eq("proposalId", proposal._id).eq("slug", target.key)).unique();
        if (!existing) await ctx.db.insert("articleProposalTargets", { proposalId: proposal._id, ownerEmail: proposal.proposedBy, slug: target.key, createdAt: proposal.createdAt });
      }
    }
    return { cursor: page.continueCursor, isDone: page.isDone };
  },
});
