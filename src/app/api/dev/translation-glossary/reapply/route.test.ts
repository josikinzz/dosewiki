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
vi.mock("@server/data/publicData.reads", () => ({
  getPublicDataReadAdapter: () => ({
    getPublicSubstanceSlugs: async () => [],
    getPublicEffects: async () => [],
    getPublicTripReportRecords: async () => [],
    getPublishedEffectIndexArticles: async () => [],
    getPublicReplications: async () => [],
    getPublicContributorProfiles: async () => [ARTIST],
  }),
}));

const LOCALE = "zh-Hans";
const admin = { email: "admin@example.test", glossaryLocales: [LOCALE] };
const scope = { kind: "kind", recordKind: "profile" };
let database: PGlite;
let creditsLeft: number | null = 100;

const url = "https://dev.dose.wiki/api/dev/translation-glossary/reapply";
const reapply = (body: Record<string, unknown>) =>
  POST(new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", Origin: "https://dev.dose.wiki" },
    body: JSON.stringify({ locale: LOCALE, scope, ...body }),
  }));
const estimate = () => GET(new Request(`${url}?locale=${LOCALE}&scope=kind&recordKind=profile`, { headers: { Origin: "https://dev.dose.wiki" } }));
const queuedJobs = async () => (await database.query(`SELECT slug, mode FROM "translationJobs"`)).rows;
const promptVersion = async () => (await database.query<{ prompt_version: string }>(`SELECT "prompt_version" FROM "translationSegments"`)).rows[0]?.prompt_version;

beforeAll(async () => {
  database = await migratedPGlite();
  seam.client = new PostgresClient(pglitePool(database));
}, 30000);
beforeEach(async () => {
  vi.stubEnv("DATA_WRITES_FROZEN", "0");
  vi.stubEnv("OPENROUTER_API_KEY", "fixture-openrouter-key-value");
  creditsLeft = 100;
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    if (creditsLeft === null) return new Response("{}", { status: 500 });
    if (input.endsWith("/credits")) return Response.json({ data: { total_credits: 200, total_usage: 200 - creditsLeft } });
    return Response.json({ data: { limit_remaining: null, effective_budget: null } });
  }));
  auth.requireRoleSession.mockImplementation(roleSessionFor("admin", admin));
  await database.exec('TRUNCATE "translationJobs", "translationSegments", "translationWorkerRuns";');
  await database.query(
    `INSERT INTO "translationSegments" ("locale", "hash", "source", "target", "model", "prompt_version", "created_at")
     VALUES ($1, $2, $3, '凭记忆描绘分形图案。', 'test-model', 'current', 1)`,
    [LOCALE, segmentHash(ARTIST.bio), ARTIST.bio],
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(async () => database?.close());

describe("a forced re-apply checks the provider balance first", () => {
  it("shows the estimate and balance before anything is marked", async () => {
    const response = await estimate();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, check: { allowed: true, segments: { due: 1, unique: 1 }, balance: { availableUsd: 100 } } });
    expect(await promptVersion()).toBe("current");
  });

  it("refuses on a low or unreadable balance without the override, marking and queueing nothing", async () => {
    creditsLeft = 0;
    const low = await reapply({});
    expect(low.status).toBe(409);
    expect(await low.json()).toMatchObject({ code: "TRANSLATION_BALANCE_LOW", check: { allowed: false, segments: { due: 1 } } });
    creditsLeft = null;
    expect((await reapply({})).status).toBe(409);
    expect((await reapply({ allowLowBalance: "yes" })).status).toBe(400);
    expect(await queuedJobs()).toEqual([]);
    expect(await promptVersion()).toBe("current");
  });

  it("re-applies with the explicit override, or when the balance covers the estimate", async () => {
    creditsLeft = null;
    const forced = await reapply({ allowLowBalance: true });
    expect(forced.status).toBe(200);
    expect(await forced.json()).toMatchObject({ ok: true, overridden: true, pages: 1 });
    expect(await queuedJobs()).toEqual([{ slug: "profile/fixture-artist", mode: "bulk" }]);
    expect(await promptVersion()).toBe("stale");
    creditsLeft = 100;
    expect(await (await reapply({})).json()).toMatchObject({ ok: true, overridden: false });
  });

  it("fails closed under DATA_WRITES_FROZEN=1 even with the override", async () => {
    vi.stubEnv("DATA_WRITES_FROZEN", "1");
    expect((await reapply({ allowLowBalance: true })).status).toBe(503);
    expect(await queuedJobs()).toEqual([]);
    expect(await promptVersion()).toBe("current");
  });
});

describe("with a link backfill marker the estimate still covers every page the re-apply plans", () => {
  const jobSlug = "profile/fixture-artist";
  const estimated = async () => (await (await estimate()).json()).check.segments;
  beforeEach(async () => {
    await database.query(`INSERT INTO "translationSegmentBackfills" ("locale", "language_version", "stamp_base", "records", "completed_at") VALUES ($1, 'v', 'b', 1, 1)`, [LOCALE]);
  });
  afterEach(async () => {
    await database.exec('TRUNCATE "translationSegmentBackfills", "translationRecordSegments";');
  });

  it("counts a public page that has no link rows", async () => {
    expect(await estimated()).toMatchObject({ unique: 1, due: 1, countedFrom: "record links" });
  });

  it("counts a page whose links no longer match its text from the page, not from the old links", async () => {
    await database.query('INSERT INTO "translationRecordSegments" ("slug", "hash") VALUES ($1, $2), ($1, $3)', [jobSlug, segmentHash("An older biography."), segmentHash("A removed paragraph.")]);
    expect(await estimated()).toMatchObject({ unique: 1, due: 1, countedFrom: "record links" });
  });

  it("counts a page whose links match from the links", async () => {
    await database.query('INSERT INTO "translationRecordSegments" ("slug", "hash") VALUES ($1, $2)', [jobSlug, segmentHash(ARTIST.bio)]);
    expect(await estimated()).toMatchObject({ unique: 1, due: 1, countedFrom: "record links" });
  });
});
