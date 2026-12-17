import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { migratedPGlite, pglitePool } from "../src/test/pglite";
import { PostgresClient } from "../lib/postgres/runtime/client";
import { PostgresDatabaseWriter, serialExecutor } from "../lib/postgres/runtime/db";
import { api } from "../lib/postgres/runtime/api";
import { admin, editor, SERVER_KEY, storedLsd } from "../lib/changeProposalReviewFixture";
import { articleDocument } from "./lib/articleLifecycleValidation";
import { contentHash } from "../lib/proposals/contentHash";
import { mergeThreeWay } from "../lib/proposals/threeWayMerge";
import { articleArrayIdentity } from "../lib/proposals/articlePatch";
import { sanitizeArticleForDataMutation } from "../src/app/api/save-article/saveArticleUtils";

vi.mock("server-only", () => ({}));
vi.mock("../lib/postgres/runtime/functions.generated", async () => ({ functionModules: {
  articleLifecycle: await import("./articleLifecycle"),
} }));

vi.setConfig({ testTimeout: 20_000 });

const ADMIN = "admin@example.com";
const OTHER_ADMIN = "second-admin@example.com";
const auth = (actorEmail: string) => ({ apiKey: SERVER_KEY, actorEmail });
let database: PGlite;
let client: PostgresClient;
let changeCounter = 0;

beforeAll(async () => {
  database = await migratedPGlite();
  client = new PostgresClient(pglitePool(database) as never);
}, 30_000);
afterAll(async () => { await database.close(); });
beforeEach(async () => {
  vi.stubEnv("DATA_WRITES_FROZEN", "0");
  vi.stubEnv("DATA_ADMIN_KEY", SERVER_KEY);
  const names = (await database.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")).rows.map((row) => `"${row.tablename}"`);
  await database.exec(`TRUNCATE ${names.join(", ")} CASCADE`);
  const pool = pglitePool(database);
  const writer = new PostgresDatabaseWriter(serialExecutor(await pool.connect() as never), new Map());
  for (const member of [admin, editor, { ...admin, _id: "m2", email: OTHER_ADMIN }]) {
    const { _id: _id, ...document } = member;
    await writer.insert("memberships", document as never);
  }
  await writer.insert("substanceIndex", articleDocument(storedLsd as never));
});
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

type Loaded = Awaited<ReturnType<typeof load>>;
function load(actorEmail = ADMIN, baseHash?: string) {
  return client.query(api.articleLifecycle.get, { ...auth(actorEmail), slug: "lsd", ...(baseHash ? { baseHash } : {}) });
}

async function write(actorEmail: string, action: "publish" | "saveDraft" | "discardDraft" | "restore", options: {
  loaded?: Loaded; change?: Record<string, unknown>; autosave?: boolean; revisionId?: string;
} = {}) {
  const loaded = options.loaded ?? await load(actorEmail);
  changeCounter += 1;
  return client.mutation(api.articleLifecycle.write, {
    ...auth(actorEmail), action, slug: "lsd", baseHash: loaded.baseHash, changeId: `base-test-${changeCounter}`,
    ...(options.change ? { article: sanitizeArticleForDataMutation({ ...loaded.article, ...options.change }) as never } : {}),
    summary: "Synthetic edit", draftVersion: loaded.draftVersion ?? 0,
    ...(options.revisionId ? { revisionId: options.revisionId as never } : {}),
    ...(options.autosave ? { autosave: true } : {}),
  });
}

async function markReviewed(review: Record<string, unknown>) {
  await database.query(`UPDATE "substanceIndex" SET "editorial_review" = $1::jsonb WHERE "slug" = 'lsd'`, [JSON.stringify(review)]);
}

async function revisions() {
  return (await database.query<{ _id: string; changeId: string; before: { summary: string; title: string }; after: { summary: string; title: string }; baseHash: string; resultHash: string }>(
    `SELECT "_id", "changeId", "before", "after", "baseHash", "resultHash" FROM "articleRevisions" ORDER BY "_creationTime"`,
  )).rows;
}

describe("content-only article base hash", () => {
  it("ignores an editorial review patch, so an open edit session still publishes and keeps the stored review", async () => {
    const opened = await load();
    await markReviewed({ status: "completed", reviewed_by: "reviewer@example.com", flags: [] });
    const reloaded = await load();
    expect(reloaded.baseHash).toBe(opened.baseHash);
    const published = await write(ADMIN, "publish", { loaded: opened, change: { summary: "Edited after review" } });
    expect((published as { article: { summary: string } }).article.summary).toBe("Edited after review");
    const after = await load();
    expect(after.article.summary).toBe("Edited after review");
    expect((after.article.editorial_review as { status?: string }).status).toBe("completed");
  });

  it("still conflicts when article content changed", async () => {
    const opened = await load();
    await write(OTHER_ADMIN, "publish", { change: { title: "LSD-25" } });
    await expect(write(ADMIN, "publish", { loaded: opened, change: { summary: "Stale edit" } })).rejects.toThrow(/Published content changed/);
  });
});

describe("server-side draft base lookup", () => {
  it("finds the exact base of a draft 16 revisions old so the merge holds only the editor's field", async () => {
    const opened = await load();
    await write(ADMIN, "saveDraft", { loaded: opened, change: { summary: "My draft summary" } });
    for (let index = 0; index < 16; index += 1) {
      await write(OTHER_ADMIN, "publish", { change: { title: `LSD ${index}` } });
    }
    await markReviewed({ status: "completed", reviewed_by: "reviewer@example.com", flags: [] });
    const state = await load();
    expect(state.history).toHaveLength(4);
    expect(state.draft?.baseHash).toBe(opened.baseHash);
    expect(state.draftBaseStatus).toBe("exact");
    expect(state.draftBaseArticle?.title).toBe("LSD");
    expect(state.draftBaseArticle?.summary).toBe("Stored summary");
    const merge = mergeThreeWay(state.draftBaseArticle, state.draft!.article, state.article, { identity: articleArrayIdentity });
    expect(merge.mine.map((change) => change.path)).toEqual(["summary"]);
    expect(merge.theirs.map((change) => change.path)).toContain("title");
    expect(merge.conflicts).toEqual([]);
    expect((merge.merged as { title: string; summary: string }).title).toBe("LSD 15");
    expect((merge.merged as { title: string; summary: string }).summary).toBe("My draft summary");
  });

  it("reports a current base for a fresh draft and an unknown base it cannot find", async () => {
    await write(ADMIN, "saveDraft", { change: { summary: "Fresh draft" } });
    const fresh = await load();
    expect(fresh.draftBaseStatus).toBe("current");
    expect(fresh.draftBaseArticle).toBeNull();
    const unknown = await load(ADMIN, "f".repeat(64));
    expect(unknown.draftBaseStatus).toBe("unknown");
    expect(unknown.draftBaseArticle).toBeNull();
  });

  it("finds a base from a recovery hash and from a stored hash in the legacy whole-document form", async () => {
    await write(OTHER_ADMIN, "publish", { change: { title: "LSD-25" } });
    const middle = await load();
    await write(OTHER_ADMIN, "publish", { change: { title: "LSD-26" } });
    const lookup = await load(ADMIN, middle.baseHash);
    expect(lookup.draftBaseStatus).toBe("exact");
    expect(lookup.draftBaseArticle?.title).toBe("LSD-25");
    const first = lookup.history[lookup.history.length - 1];
    const stored = (await revisions()).find((row) => row._id === first.revisionId)!;
    const legacy = contentHash({ article: stored.after, revision: first.revisionId });
    await database.query(`UPDATE "articleRevisions" SET "resultHash" = $1 WHERE "_id" = $2`, [legacy, first.revisionId]);
    const legacyLookup = await load(ADMIN, legacy);
    expect(legacyLookup.draftBaseStatus).toBe("exact");
    expect(legacyLookup.draftBaseArticle?.title).toBe("LSD-25");
  });
});

describe("lifecycle history payload", () => {
  it("serves each revision as its changed fields, without whole before and after articles", async () => {
    await write(OTHER_ADMIN, "publish", { change: { title: "LSD-25" } });
    await write(ADMIN, "publish", { change: { summary: "Second summary" } });
    const state = await load();
    expect(state.history).toHaveLength(2);
    for (const entry of state.history) {
      expect(entry).not.toHaveProperty("before");
      expect(entry).not.toHaveProperty("after");
    }
    expect(state.history[0].changes).toEqual([{ path: "summary", before: "Stored summary", after: "Second summary" }]);
    expect(state.history[1].changes).toEqual([{ path: "title", before: "LSD", after: "LSD-25" }]);
  });
});

describe("autosave revision coalescing", () => {
  it("folds an admin's autosaves into one revision that still restores to the state before the run", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-01T10:00:00.000Z"));
    await write(ADMIN, "publish", { change: { summary: "First autosave" }, autosave: true });
    vi.setSystemTime(new Date("2026-03-01T10:04:00.000Z"));
    await write(ADMIN, "publish", { change: { title: "LSD-25" }, autosave: true });
    vi.setSystemTime(new Date("2026-03-01T10:08:00.000Z"));
    const third = await write(ADMIN, "publish", { change: { summary: "Third autosave" }, autosave: true }) as { revisionId: string; baseHash: string };
    const rows = await revisions();
    expect(rows).toHaveLength(1);
    expect(rows[0].before.summary).toBe("Stored summary");
    expect(rows[0].after).toMatchObject({ summary: "Third autosave", title: "LSD-25" });
    expect(third.revisionId).toBe(rows[0]._id);
    const state = await load();
    expect(state.baseHash).toBe(third.baseHash);
    expect(state.history[0].resultHash).toBe(state.baseHash);
    await write(ADMIN, "restore", { revisionId: rows[0]._id });
    const restored = await load();
    expect(restored.article).toMatchObject({ summary: "Stored summary", title: "LSD" });
    expect(await revisions()).toHaveLength(2);
  });

  it("starts a new revision after another actor, a manual publish, or the session window", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-01T10:00:00.000Z"));
    await write(ADMIN, "publish", { change: { summary: "Autosave one" }, autosave: true });
    vi.setSystemTime(new Date("2026-03-01T10:01:00.000Z"));
    await write(OTHER_ADMIN, "publish", { change: { title: "Other admin title" } });
    vi.setSystemTime(new Date("2026-03-01T10:02:00.000Z"));
    await write(ADMIN, "publish", { change: { summary: "Autosave two" }, autosave: true });
    expect(await revisions()).toHaveLength(3);
    vi.setSystemTime(new Date("2026-03-01T10:03:00.000Z"));
    await write(ADMIN, "publish", { change: { summary: "Manual publish" } });
    vi.setSystemTime(new Date("2026-03-01T10:04:00.000Z"));
    await write(ADMIN, "publish", { change: { summary: "Autosave three" }, autosave: true });
    expect(await revisions()).toHaveLength(5);
    vi.setSystemTime(new Date("2026-03-01T10:30:00.000Z"));
    await write(ADMIN, "publish", { change: { summary: "Autosave after the window" }, autosave: true });
    expect(await revisions()).toHaveLength(6);
  });

  it("does not coalesce over a content change made outside the revision journal", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-01T10:00:00.000Z"));
    await write(ADMIN, "publish", { change: { summary: "Autosave one" }, autosave: true });
    await database.query(`UPDATE "substanceIndex" SET "title" = $1 WHERE "slug" = 'lsd'`, ["Repaired title"]);
    vi.setSystemTime(new Date("2026-03-01T10:01:00.000Z"));
    await write(ADMIN, "publish", { change: { summary: "Autosave two" }, autosave: true });
    const rows = await revisions();
    expect(rows).toHaveLength(2);
    expect(rows[1].before.title).toBe("Repaired title");
  });
});
