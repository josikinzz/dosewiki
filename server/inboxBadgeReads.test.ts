import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { migratedPGlite, pglitePool } from "../src/test/pglite";
import { PostgresClient } from "../lib/postgres/runtime/client";
import { PostgresDatabaseWriter, serialExecutor } from "../lib/postgres/runtime/db";
import { api } from "../lib/postgres/runtime/api";
import { admin, editor, SERVER_KEY, storedLsd } from "../lib/changeProposalReviewFixture";
import { articleDocument } from "./lib/articleLifecycleValidation";
import { matchesQueueSummaryStatus } from "./lib/citationQueueFilter";

vi.mock("server-only", () => ({}));
vi.mock("../lib/postgres/runtime/functions.generated", async () => ({ functionModules: {
  changeProposals: await import("./changeProposals"),
  citationEvidence: await import("./citationEvidence"),
  substanceIndex: await import("./substanceIndex"),
} }));

vi.setConfig({ testTimeout: 20_000 });

const asAdmin = { apiKey: SERVER_KEY, actorEmail: admin.email as string };
const asEditor = { apiKey: SERVER_KEY, actorEmail: editor.email as string };
const AT = "2026-01-01T00:00:00.000Z";
let database: PGlite;
let client: PostgresClient;
let writer: PostgresDatabaseWriter;

beforeAll(async () => {
  vi.stubEnv("DATA_ADMIN_KEY", SERVER_KEY);
  database = await migratedPGlite();
  const pool = pglitePool(database);
  client = new PostgresClient(pool as never);
  writer = new PostgresDatabaseWriter(serialExecutor(await pool.connect() as never), new Map());
  for (const { _id: _id, ...member } of [admin, editor]) await writer.insert("memberships", member);
}, 30_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await database.close();
});

describe("inbox badge reads", () => {
  it("judges each recommendation against the revision the full published list reports", async () => {
    const recommendation = (revision: string) => ({ revision, recommended_by: "editor@example.com", recommended_at: AT, note: "" });
    for (const slug of ["lsd", "LSD", "lsd "]) {
      await writer.insert("substanceIndex", { ...articleDocument(storedLsd as never), slug });
    }
    const structure = (id: string, createdAt: number, molblock: string) => database.query(
      `INSERT INTO "moleculeOverrides" ("_id", "_creationTime", "slug", "svg", "molblock", "updatedAt") VALUES ($1, $2, 'lsd', '<svg/>', $3, $4)`,
      [id, createdAt, molblock, AT],
    );
    await structure("later", 2, "LATER");
    await structure("b", 1, "SECOND");
    await structure("a", 1, "FIRST");

    const published = await client.query(api.substanceIndex.getPublishedRevisions, asAdmin);
    expect(published.lsd).not.toBe(published.LSD);
    for (const [slug, revision] of [["lsd", published.lsd], ["LSD", published.lsd], ["lsd ", published["lsd "]]]) {
      await database.query(`UPDATE "substanceIndex" SET "editorial_review" = $1::jsonb WHERE "slug" = $2`, [
        JSON.stringify({ recommendation: recommendation(revision) }), slug,
      ]);
    }

    const rows = await client.query(api.substanceIndex.listReviewRecommendations, asAdmin);
    expect(rows.map(({ slug, stale, publishedRevision }) => [slug, stale, publishedRevision])).toEqual([
      ["LSD", true, published.LSD],
      ["lsd", false, published.lsd],
      ["lsd ", false, published["lsd "]],
    ]);
  });

  it("counts an article as open while any evidence row is unapproved, and scopes proposals to their editor", async () => {
    const evidence = [["done", "approved"], ["done", "approved"], ["mixed", "approved"], ["mixed", "rejected"], ["open", "supported"], ["open", "needs_review"]];
    for (const [index, [slug, status]] of evidence.entries()) {
      await writer.insert("citationEvidence", {
        slug, status, section: "summary", claimKey: `claim-${index}`, referenceIds: [], severity: "blocking", createdAt: AT, updatedAt: AT,
      });
    }
    const summaries = await client.query(api.citationEvidence.getQueueSummary, asEditor);
    expect(summaries.filter((summary) => matchesQueueSummaryStatus("open", summary))).toHaveLength(2);
    expect(await client.query(api.citationEvidence.getOpenArticleCount, asEditor)).toBe(2);

    for (const [proposedBy, status] of [[editor.email, "submitted"], [editor.email, "approved"], [admin.email, "submitted"]]) {
      await writer.insert("changeProposals", {
        proposedBy, status, createdAt: AT, updatedAt: AT, targets: [], payload: { feedbackRef: { id: "report-1" } }, summary: "Edit", diff: "", comments: [],
      });
    }
    expect(await client.query(api.changeProposals.count, asEditor)).toEqual({ submitted: 1 });
    expect(await client.query(api.changeProposals.count, asAdmin)).toEqual({ submitted: 2 });
    const listed = await client.query(api.changeProposals.list, asEditor);
    expect(listed.map(({ feedbackRef }) => feedbackRef)).toEqual([{ id: "report-1" }, { id: "report-1" }]);
  });
});
