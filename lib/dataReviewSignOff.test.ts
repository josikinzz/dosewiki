import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeHandler } from "../server/articleLifecycle";
import { articleBaseHash, loadArticle, publishedArticleRevision } from "../server/lib/articleRevisionJournal";
import { articleDocument } from "../server/lib/articleLifecycleValidation";
import {
  recommendEditorialReviewHandler,
  setEditorialReviewHandler,
  signOffEditorialReviewsHandler,
} from "../server/lib/substanceReviewHandlers";
import { deriveReviewState } from "../src/schema/substance/editorial";
import { SERVER_KEY, admin, createCtx, editor, proposedLsd, storedLsd, type Row } from "./changeProposalReviewFixture";

const asAdmin = { apiKey: SERVER_KEY, actorEmail: "admin@example.com" };
const asEditor = { apiKey: SERVER_KEY, actorEmail: "editor@example.com" };
const storedMdma: Row = { ...storedLsd, _id: "s2", id: 2, slug: "mdma", title: "MDMA", name: "MDMA" };

beforeEach(() => {
  vi.stubEnv("DATA_WRITES_FROZEN", "0");
  process.env.DATA_ADMIN_KEY = SERVER_KEY;
});

afterEach(() => {
  vi.unstubAllEnvs();
  delete process.env.DATA_ADMIN_KEY;
});

type Ctx = ReturnType<typeof createCtx>["ctx"];

async function publish(ctx: Ctx, summary: string, changeId: string) {
  const before = articleDocument(await loadArticle(ctx, "lsd"));
  return writeHandler(ctx, {
    ...asAdmin,
    action: "publish",
    slug: "lsd",
    baseHash: await articleBaseHash(ctx, before),
    changeId,
    article: { ...before, ...structuredClone(proposedLsd), summary, editorial_review: before.editorial_review } as never,
    summary: `Set the summary to ${summary}`,
  });
}

function reviewOf(rowsOf: ReturnType<typeof createCtx>["rowsOf"], id = "s1") {
  return rowsOf("substanceIndex").get(id)!.editorial_review as Record<string, unknown>;
}

describe("batch review sign-off", () => {
  it("signs off every article whose published revision still matches, under the admin's name", async () => {
    const { ctx, rowsOf } = createCtx({ memberships: [admin, editor], substanceIndex: [storedLsd, storedMdma] });
    const lsd = await publishedArticleRevision(ctx, "lsd");
    const mdma = await publishedArticleRevision(ctx, "mdma");

    const outcome = await signOffEditorialReviewsHandler(ctx, {
      ...asAdmin,
      items: [{ slug: "lsd", publishedRevision: lsd }, { slug: "mdma", publishedRevision: mdma }],
    });

    expect(outcome.signed).toEqual(["lsd", "mdma"]);
    expect(outcome.skipped).toEqual([]);
    for (const [id, revision] of [["s1", lsd], ["s2", mdma]] as const) {
      const review = reviewOf(rowsOf, id);
      expect(review).toMatchObject({ status: "completed", reviewed_by: "admin@example.com", reviewed_revision: revision });
      expect(typeof review.reviewed_at).toBe("string");
      expect(deriveReviewState(review, revision)).toBe("completed");
    }
  });

  it("brings a stale sign-off back to completed at the current version", async () => {
    const { ctx, rowsOf } = createCtx({ memberships: [admin], substanceIndex: [storedLsd] });
    await setEditorialReviewHandler(ctx, { ...asAdmin, slug: "lsd", status: "completed" });
    await publish(ctx, "Edited after sign-off", "change-after-0001");
    const current = await publishedArticleRevision(ctx, "lsd");
    expect(deriveReviewState(reviewOf(rowsOf), current)).toBe("stale");

    const outcome = await signOffEditorialReviewsHandler(ctx, { ...asAdmin, items: [{ slug: "lsd", publishedRevision: current }] });

    expect(outcome.signed).toEqual(["lsd"]);
    expect(deriveReviewState(reviewOf(rowsOf), current)).toBe("completed");
  });

  it("skips an article edited after the admin loaded it instead of signing the new text blind", async () => {
    const { ctx, rowsOf } = createCtx({ memberships: [admin], substanceIndex: [storedLsd, storedMdma] });
    const loaded = await publishedArticleRevision(ctx, "lsd");
    const mdma = await publishedArticleRevision(ctx, "mdma");
    await publish(ctx, "Edited mid-flight", "change-mid-0001");

    const outcome = await signOffEditorialReviewsHandler(ctx, {
      ...asAdmin,
      items: [{ slug: "lsd", publishedRevision: loaded }, { slug: "mdma", publishedRevision: mdma }],
    });

    expect(outcome.signed).toEqual(["mdma"]);
    expect(outcome.skipped).toEqual([{ slug: "lsd", reason: expect.stringContaining("changed after you loaded it") }]);
    expect(reviewOf(rowsOf).status).not.toBe("completed");
  });

  it("skips held and missing articles", async () => {
    const { ctx, rowsOf } = createCtx({ memberships: [admin], substanceIndex: [storedLsd] });
    await setEditorialReviewHandler(ctx, { ...asAdmin, slug: "lsd", status: "in_progress" });
    const revision = await publishedArticleRevision(ctx, "lsd");

    const outcome = await signOffEditorialReviewsHandler(ctx, {
      ...asAdmin,
      items: [{ slug: "lsd", publishedRevision: revision }, { slug: "ghost", publishedRevision: "abc" }],
    });

    expect(outcome.signed).toEqual([]);
    expect(outcome.skipped.map((entry) => entry.slug)).toEqual(["lsd", "ghost"]);
    expect(reviewOf(rowsOf).status).toBe("in_progress");
  });

  it("keeps an editor's recommendation credit for the version it covers", async () => {
    const { ctx, rowsOf } = createCtx({ memberships: [admin, editor], substanceIndex: [storedLsd] });
    await recommendEditorialReviewHandler(ctx, { ...asEditor, slug: "lsd", note: "Doses match" });
    const revision = await publishedArticleRevision(ctx, "lsd");

    await signOffEditorialReviewsHandler(ctx, { ...asAdmin, items: [{ slug: "lsd", publishedRevision: revision }] });

    const review = reviewOf(rowsOf);
    expect(review).toMatchObject({ status: "completed", recommended_by: "editor@example.com", recommendation_note: "Doses match" });
    expect(review).not.toHaveProperty("recommendation");
  });

  it("refuses an editor before touching any article", async () => {
    const { ctx, rowsOf } = createCtx({ memberships: [admin, editor], substanceIndex: [storedLsd] });
    const revision = await publishedArticleRevision(ctx, "lsd");
    await expect(
      signOffEditorialReviewsHandler(ctx, { ...asEditor, items: [{ slug: "lsd", publishedRevision: revision }] }),
    ).rejects.toThrow("Admin access required");
    expect(reviewOf(rowsOf).status).not.toBe("completed");
  });

  it("fails closed while writes are frozen", async () => {
    const { ctx, rowsOf } = createCtx({ memberships: [admin], substanceIndex: [storedLsd] });
    const revision = await publishedArticleRevision(ctx, "lsd");
    vi.stubEnv("DATA_WRITES_FROZEN", "1");
    await expect(
      signOffEditorialReviewsHandler(ctx, { ...asAdmin, items: [{ slug: "lsd", publishedRevision: revision }] }),
    ).rejects.toMatchObject({ code: "DATA_WRITES_FROZEN" });
    expect(reviewOf(rowsOf).status).not.toBe("completed");
  });

  it("refuses an empty or oversized batch", async () => {
    const { ctx } = createCtx({ memberships: [admin], substanceIndex: [storedLsd] });
    await expect(signOffEditorialReviewsHandler(ctx, { ...asAdmin, items: [] }))
      .rejects.toMatchObject({ data: { code: "INVALID_REVIEW_SIGN_OFF" } });
    const items = Array.from({ length: 51 }, (_, index) => ({ slug: `s-${index}`, publishedRevision: "abc" }));
    await expect(signOffEditorialReviewsHandler(ctx, { ...asAdmin, items }))
      .rejects.toMatchObject({ data: { code: "INVALID_REVIEW_SIGN_OFF" } });
  });
});
