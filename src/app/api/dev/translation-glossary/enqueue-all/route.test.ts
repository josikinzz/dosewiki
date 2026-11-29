import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { PostgresClient } from "@server/postgres/runtime/client";
import { migratedPGlite, pglitePool } from "@/test/pglite";
import { roleSessionFor } from "@/test/routeSession";
import { segmentHash } from "../../../../../../scripts/translation/segment-manifest.mjs";
import { GET, POST } from "./route";

vi.setConfig({ testTimeout: 30000 });
vi.mock("server-only", () => ({}));
const auth = vi.hoisted(() => ({ requireRoleSession: vi.fn() }));
vi.mock("@/lib/auth/requireEditorSession", () => auth);
vi.mock("@server/http/nextRateLimit", () => ({ enforceRateLimit: vi.fn(async () => null) }));
const seam = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@server/postgres/runtime/backend", () => ({
  getDataBackend: () => "postgres",
  getPostgresClient: () => seam.client,
}));
const ARTIST = { key: "fixture-artist", bio: "Paints fractal patterns from memory after each session." };
const corpus = vi.hoisted(() => ({ profiles: [] as Array<{ key: string; bio: string }>, recordReads: 0 }));
vi.mock("@server/data/publicData.reads", () => ({
  getPublicDataReadAdapter: () => ({
    getPublicSubstanceSlugs: async () => [],
    getPublicEffects: async () => [],
    getPublicTripReportRecords: async () => [],
    getPublishedEffectIndexArticles: async () => [],
    getPublicReplications: async () => [],
    getPublicContributorProfiles: async () => {
      corpus.recordReads += 1;
      return corpus.profiles;
    },
  }),
}));

const LOCALE = "zh-Hans";
const KEY = "fixture-openrouter-key-value";
const admin = { email: "admin@example.test", glossaryLocales: [LOCALE] };
let database: PGlite;
let creditsLeft: number | null = 100;

const url = "https://dev.dose.wiki/api/dev/translation-glossary/enqueue-all";
const start = (body: Record<string, unknown>) =>
  POST(new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", Origin: "https://dev.dose.wiki" },
    body: JSON.stringify({ locale: LOCALE, ...body }),
  }));
const estimate = () => GET(new Request(`${url}?locale=${LOCALE}`, { headers: { Origin: "https://dev.dose.wiki" } }));
const queuedJobs = async () => (await database.query(`SELECT slug, mode FROM "translationJobs"`)).rows;

beforeAll(async () => {
  database = await migratedPGlite();
  seam.client = new PostgresClient(pglitePool(database));
}, 30000);
beforeEach(async () => {
  vi.stubEnv("DATA_WRITES_FROZEN", "0");
  vi.stubEnv("OPENROUTER_API_KEY", KEY);
  creditsLeft = 100;
  corpus.profiles = [ARTIST];
  corpus.recordReads = 0;
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    if (creditsLeft === null) return new Response("{}", { status: 500 });
    if (input.endsWith("/credits")) return Response.json({ data: { total_credits: 200, total_usage: 200 - creditsLeft } });
    return Response.json({ data: { limit_remaining: null, effective_budget: null } });
  }));
  auth.requireRoleSession.mockImplementation(roleSessionFor("admin", admin));
  await database.exec('TRUNCATE "translationGlossary", "translationJobs", "translationWorkerRuns", "translationSegments", "translationRecordSegments", "translationSegmentBackfills", "translationReviewEntries", "translationPageReviews";');
  await database.query(
    `INSERT INTO "translationGlossary" (locale, term, target, kind, status, source, reviewed_at, reviewed_by, updated_at)
     VALUES ($1, 'Euphoria', '欣快', 'effect-name', 'approved', 'model', 5, 'legacy-import', 10)`,
    [LOCALE],
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(async () => database?.close());

describe("starting the main translation checks the provider balance first", () => {
  it("refuses to queue when the balance is below the estimate and queues nothing", async () => {
    creditsLeft = 0;
    const response = await start({});
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "TRANSLATION_BALANCE_LOW", check: { allowed: false, segments: { due: 1 } } });
    expect(await queuedJobs()).toEqual([]);
  });

  it("refuses when the balance cannot be read, and queues only with the explicit override", async () => {
    creditsLeft = null;
    expect((await start({ allowLowBalance: "yes" })).status).toBe(409);
    expect(await queuedJobs()).toEqual([]);
    const response = await start({ allowLowBalance: true });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, overridden: true, total: 1 });
    expect(await queuedJobs()).toEqual([{ slug: "profile/fixture-artist", mode: "bulk" }]);
  });

  it("queues without the override when the balance covers the estimate", async () => {
    const response = await start({});
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, overridden: false, total: 1 });
  });

  it("keeps the estimate and balance from anyone below admin, and never returns the key", async () => {
    auth.requireRoleSession.mockImplementation(roleSessionFor("translator", admin));
    expect((await estimate()).status).toBe(403);
    expect((await start({ allowLowBalance: true })).status).toBe(403);
    expect(await queuedJobs()).toEqual([]);
    auth.requireRoleSession.mockImplementation(roleSessionFor("admin", admin));
    const response = await estimate();
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toContain(KEY);
    expect(JSON.parse(text)).toMatchObject({ ok: true, check: { allowed: true, balance: { availableUsd: 100, limitedBy: "account credits" } } });
  });

  it("fails closed under DATA_WRITES_FROZEN=1 even with the override", async () => {
    vi.stubEnv("DATA_WRITES_FROZEN", "1");
    const response = await start({ allowLowBalance: true });
    expect(response.status).toBe(503);
    expect(await queuedJobs()).toEqual([]);
  });
});

describe("the estimate counts only paragraphs the worker would send", () => {
  const APPROVED = { key: "fixture-approved", bio: "Writes long reports about colour after-images." };
  const LOCKED = { key: "fixture-locked", bio: "Records sounds that seem to breathe." };
  const due = async () => ((await (await estimate()).json()) as { check: { segments: { due: number; unique: number; countedFrom: string } } }).check.segments;

  beforeEach(async () => {
    corpus.profiles = [ARTIST, APPROVED, LOCKED];
    const context = JSON.stringify({ kind: "profile", slug: APPROVED.key, field: "bio" });
    await database.query(
      `INSERT INTO "translationReviewEntries" ("locale", "scope", "source_id", "revision", "draft", "approved", "updated_at")
       VALUES ($1, 'narrative', 'profile-approved-bio', 2, NULL, $2::jsonb, 1)`,
      [LOCALE, JSON.stringify({ source: APPROVED.bio, target: "撰写关于色彩残像的长篇报告。", context })],
    );
    await database.query(
      `INSERT INTO "translationPageReviews" ("locale", "kind", "slug", "revision", "locked", "locked_at", "locked_by", "updated_at")
       VALUES ($1, 'profile', $2, 1, true, 1, 'translator@example.test', 1)`,
      [LOCALE, LOCKED.key],
    );
  });

  it("leaves out approved paragraphs and locked pages, reading public records when no backfill marker exists", async () => {
    expect(await due()).toEqual({ due: 1, unique: 1, countedFrom: "public records" });
  });

  it("counts from the record links once the locale's backfill marker exists, and reads only pages that have no links", async () => {
    await database.query(`INSERT INTO "translationSegmentBackfills" ("locale", "language_version", "stamp_base", "records", "completed_at") VALUES ($1, 'v', 'b', 3, 1)`, [LOCALE]);
    await database.query(
      `INSERT INTO "translationRecordSegments" ("slug", "hash") SELECT * FROM UNNEST($1::text[], $2::text[])`,
      [[`profile/${APPROVED.key}`, `profile/${LOCKED.key}`, `profile/${ARTIST.key}`, `profile/${ARTIST.key}`], [segmentHash(APPROVED.bio), segmentHash(LOCKED.bio), segmentHash(ARTIST.bio), segmentHash("A second linked paragraph.")]],
    );
    expect(await due()).toEqual({ due: 2, unique: 2, countedFrom: "record links" });
    await database.query(`DELETE FROM "translationRecordSegments" WHERE "slug" = $1`, [`profile/${ARTIST.key}`]);
    expect(await due()).toEqual({ due: 1, unique: 1, countedFrom: "record links" });
  });
});
