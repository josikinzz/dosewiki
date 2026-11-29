import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { roleSessionFor } from "@/test/routeSession";
import { migratedPGlite, routeTransportToPGlite } from "@/test/pglite";
import type { StyleGuidePacket } from "@server/translation/styleGuideTypes";
import { languageVersionWithin } from "@server/translation/segmentStampGuard";
import { GET, POST } from "./route";

vi.setConfig({ testTimeout: 60_000 });
const auth = vi.hoisted(() => ({ requireRoleSession: vi.fn() }));
const transport = vi.hoisted(() => ({ sql: vi.fn(), sqlTransaction: vi.fn() }));
const cache = vi.hoisted(() => ({ publishPublicCache: vi.fn(async () => []) }));
vi.mock("@/lib/auth/requireEditorSession", () => auth);
vi.mock("@server/http/nextRateLimit", () => ({ enforceRateLimit: vi.fn(async () => null) }));
vi.mock("@server/postgres/runtime/backend", () => ({ getDataBackend: () => "postgres", getPostgresClient: () => transport }));
vi.mock("@server/next/publishPublicCache", () => cache);

const SUMMARY = "2-Benzylpiperidine is a stimulant of the phenidate family.";
const article = { slug: "2-benzylpiperidine", summary: SUMMARY };
vi.mock("@server/data/publicData.reads", () => ({
  getPublicDataReadAdapter: () => ({
    getPublicSubstanceBySlug: async (slug: string) => (slug === article.slug ? article : null),
    getPublicSubstanceSlugs: async () => [article.slug],
    getPublicEffects: async () => [],
    getPublicTripReportRecords: async () => [],
    getPublishedEffectIndexArticles: async () => [],
    getPublicReplications: async () => [],
    getPublicContributorProfiles: async () => [],
  }),
}));

const LOCALE = "zh-Hans";
const origin = "https://dev.dose.wiki";
const url = `${origin}/api/dev/translation-style-guide`;
const RULE = "用“服用”描述剂量，不用“摄入”。";
const GUIDE = {
  rules: [RULE],
  examples: [{ source: "Replications recreate the visual effects.", before: "返回复现", after: "复现作品", why: "The gallery label reads as a noun." }],
};
let db: PGlite;

beforeAll(async () => {
  db = await migratedPGlite();
  routeTransportToPGlite(transport, db);
}, 180_000);
beforeEach(async () => {
  vi.stubEnv("DATA_WRITES_FROZEN", "0");
  auth.requireRoleSession.mockImplementation(roleSessionFor("translator", { email: "sin@example.test", glossaryLocales: [LOCALE] }));
  await db.exec('TRUNCATE "translationGlossary", "translationReviewEntries", "translationReviewHistory", "translationSegments", "translationJobs", "translationCheckRuns", "translationSegmentBackfills"');
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => { await db?.close(); });

const read = async (locale = LOCALE, history = false) => GET(new Request(`${url}?${new URLSearchParams({ locale, ...(history ? { history: "1" } : {}) })}`));
const packet = async () => (await (await read()).json()) as StyleGuidePacket;
const post = (body: Record<string, unknown>) => POST(new Request(url, {
  method: "POST",
  headers: { "content-type": "application/json", origin },
  body: JSON.stringify({ locale: LOCALE, reason: "House style", ...body }),
}));
const stored = async () => (await db.query('SELECT count(*)::int AS n FROM "translationReviewEntries" WHERE "scope" = \'style-guide\'')).rows[0] as { n: number };

describe("style guide route", () => {
  it("approval requires Translator access to that locale", async () => {
    expect((await post({ action: "save", expectedRevision: 0, guide: GUIDE })).status).toBe(200);
    auth.requireRoleSession.mockImplementation(roleSessionFor("translator", { email: "ru@example.test", glossaryLocales: ["ru"] }));
    expect((await post({ action: "approve", expectedRevision: 1 })).status).toBe(403);
    expect((await read()).status).toBe(403);
    expect((await post({ action: "save", expectedRevision: 1, guide: GUIDE })).status).toBe(403);
    auth.requireRoleSession.mockImplementation(roleSessionFor(null));
    expect((await post({ action: "approve", expectedRevision: 1 })).status).toBe(401);
    auth.requireRoleSession.mockImplementation(roleSessionFor("translator", { email: "sin@example.test", glossaryLocales: [LOCALE] }));
    expect(await packet()).toMatchObject({ revision: 1, approved: null });
  });

  it("approval queues one mechanical check of the language and no retranslation", async () => {
    expect((await post({ action: "save", expectedRevision: 0, guide: GUIDE })).status).toBe(200);
    const response = await post({ action: "approve", expectedRevision: 1 });
    expect(response.status).toBe(200);
    expect((await response.json()).check).toMatchObject({ check: "mechanical", scope: { kind: "all" }, trigger: "style-guide-approval", status: "queued" });
    expect((await db.query('SELECT count(*)::int AS n FROM "translationCheckRuns"')).rows[0]).toEqual({ n: 1 });
    expect((await db.query('SELECT count(*)::int AS n FROM "translationJobs"')).rows[0]).toEqual({ n: 0 });
  });

  it("refuses approval while unstamped current rows exist, names the languages only to admins, and ignores digests the backfill marker did not record", async () => {
    expect((await post({ action: "save", expectedRevision: 0, guide: GUIDE })).status).toBe(200);
    const digest = await languageVersionWithin({ query: (sql, params) => db.query(sql, params) as Promise<{ rows: Record<string, unknown>[] }> }, LOCALE);
    await db.query(
      'INSERT INTO "translationSegments" ("locale", "hash", "source", "target", "model", "prompt_version", "created_at") VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [LOCALE, "0123456789abcdef", SUMMARY, "2-苄基哌啶是一种兴奋剂。", "model", digest, 1],
    );
    const refused = await post({ action: "approve", expectedRevision: 1 });
    expect(refused.status).toBe(409);
    const plain = (await refused.json()) as { code: string; error: string; locales?: string[] };
    expect(plain.code).toBe("TRANSLATION_STORAGE_UPGRADE");
    expect(plain.error).not.toContain(LOCALE);
    expect(plain.locales).toBeUndefined();
    auth.requireRoleSession.mockImplementation(roleSessionFor("admin", { email: "admin@example.test" }));
    const named = (await (await post({ action: "approve", expectedRevision: 1 })).json()) as { error: string; locales?: string[] };
    expect(named.error).toContain(LOCALE);
    expect(named.locales).toEqual([LOCALE]);
    expect(await packet()).toMatchObject({ approved: null });
    await db.query(
      'INSERT INTO "translationSegmentBackfills" ("locale", "language_version", "stamp_base", "records", "completed_at") VALUES ($1, $2, $3, $4, $5)',
      [LOCALE, "an-older-language-digest", "base", 1, 1],
    );
    expect((await post({ action: "approve", expectedRevision: 1 })).status).toBe(200);
  });

  it("fails closed while writes are frozen", async () => {
    vi.stubEnv("DATA_WRITES_FROZEN", "1");
    expect((await post({ action: "save", expectedRevision: 0, guide: GUIDE })).status).toBe(503);
    expect((await stored()).n).toBe(0);
  });
});
