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
const TERM = "fractal";
const admin = { email: "admin@example.test", glossaryLocales: [LOCALE] };
let database: PGlite;
let creditsLeft: number | null = 100;

const url = "https://dev.dose.wiki/api/dev/translation-glossary/retranslate";
const retranslate = (body: Record<string, unknown>) =>
  POST(new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", Origin: "https://dev.dose.wiki" },
    body: JSON.stringify({ locale: LOCALE, terms: [TERM], ...body }),
  }));
const estimate = () => GET(new Request(`${url}?locale=${LOCALE}&term=${TERM}`, { headers: { Origin: "https://dev.dose.wiki" } }));
const queuedJobs = async () => (await database.query(`SELECT slug, mode FROM "translationJobs"`)).rows;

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
  await database.exec('TRUNCATE "translationJobs", "translationSegments", "translationWorkerRuns", "translationGlossary";');
  await database.query(
    `INSERT INTO "translationGlossary" ("locale", "term", "target", "kind", "status", "source", "updated_at")
     VALUES ($1, $2, '分形', 'term', 'approved', 'test', 1)`,
    [LOCALE, TERM],
  );
  await database.query(
    `INSERT INTO "translationSegments" ("locale", "hash", "source", "target", "model", "prompt_version", "created_at")
     VALUES ($1, $2, $3, '凭记忆描绘分形图案。', 'test-model', 'stale', 1)`,
    [LOCALE, segmentHash(ARTIST.bio), ARTIST.bio],
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(async () => database?.close());

describe("a glossary retranslation checks the provider balance first", () => {
  it("shows the estimate and balance before anything is queued", async () => {
    const response = await estimate();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, check: { allowed: true, segments: { due: 1 }, balance: { availableUsd: 100 } } });
    expect(await queuedJobs()).toEqual([]);
  });

  it("refuses on a low or unreadable balance without the override, queueing nothing", async () => {
    creditsLeft = 0;
    const low = await retranslate({});
    expect(low.status).toBe(409);
    expect(await low.json()).toMatchObject({ code: "TRANSLATION_BALANCE_LOW", check: { allowed: false, segments: { due: 1 } } });
    creditsLeft = null;
    expect((await retranslate({})).status).toBe(409);
    expect((await retranslate({ allowLowBalance: "yes" })).status).toBe(400);
    expect(await queuedJobs()).toEqual([]);
  });

  it("queues with the explicit override, or when the balance covers the estimate", async () => {
    creditsLeft = null;
    const forced = await retranslate({ allowLowBalance: true });
    expect(forced.status).toBe(200);
    expect(await forced.json()).toMatchObject({ ok: true, overridden: true, jobs: { profile: 1 } });
    expect(await queuedJobs()).toEqual([{ slug: "profile/fixture-artist", mode: "bulk" }]);
    creditsLeft = 100;
    expect(await (await retranslate({})).json()).toMatchObject({ ok: true, overridden: false });
  });

  it("fails closed under DATA_WRITES_FROZEN=1 even with the override", async () => {
    vi.stubEnv("DATA_WRITES_FROZEN", "1");
    expect((await retranslate({ allowLowBalance: true })).status).toBe(503);
    expect(await queuedJobs()).toEqual([]);
  });
});
