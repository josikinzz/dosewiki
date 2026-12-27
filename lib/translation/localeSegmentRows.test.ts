import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migratedPGlite, routeTransportToPGlite } from "../../src/test/pglite";
import { readLocaleSegmentRows, resetLocaleSegmentRowsCacheForTest } from "./localeSegmentRows";
import { readInboxFingerprints } from "./reviewInbox";
import { markSegmentsForReapply, writeTranslations } from "./segmentStore";

vi.setConfig({ testTimeout: 60_000 });
const transport = vi.hoisted(() => ({ sql: vi.fn(), sqlTransaction: vi.fn() }));
vi.mock("@server/postgres/runtime/backend", () => ({ getDataBackend: () => "postgres", getPostgresClient: () => transport }));

const LOCALE = "zh-Hans";
let db: PGlite;

beforeAll(async () => {
  db = await migratedPGlite();
  routeTransportToPGlite(transport, db);
}, 180_000);

beforeEach(async () => {
  vi.stubEnv("DATA_WRITES_FROZEN", "0");
  resetLocaleSegmentRowsCacheForTest();
  transport.sql.mockClear();
  await db.exec('TRUNCATE "translationSegments", "translationSegmentHistory", "translationGlossary", "translationReviewEntries", "translationPageReviews", "translationRejections", "translationRecordSegments", "publicCachePublications"');
});

afterEach(() => vi.unstubAllEnvs());
afterAll(async () => { await db?.close(); });

describe("readLocaleSegmentRows delta sync and inbox fingerprints", () => {
  it("tracks inserts, history updates, reapply stamp changes, and full-sync fallbacks accurately", async () => {
    await writeTranslations([
      { locale: LOCALE, hash: "h1", source: "Alpha", target: "甲", model: "m", prompt_version: "p1", segment_version: "v1", glossary_terms: { Alpha: "甲" } },
      { locale: LOCALE, hash: "h2", source: "Beta", target: "乙", model: "m", prompt_version: "p1", segment_version: "v2", glossary_terms: {} },
    ]);

    const cold = await readLocaleSegmentRows(LOCALE);
    expect(cold.changed).toBeNull();
    expect(cold.rows.size).toBe(2);

    // Warm unchanged sync runs a single index-only state query and does not bump revision.
    transport.sql.mockClear();
    const idle = await readLocaleSegmentRows(LOCALE);
    expect(transport.sql).toHaveBeenCalledTimes(1);
    expect(idle.changed).toEqual([]);
    expect(idle.revision).toBe(cold.revision);

    // Hourly rescan (past 60-minute FINDINGS_SAFETY_MS) still uses the single index-only state query.
    const realNow = Date.now();
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(realNow + 65 * 60_000);
    try {
      transport.sql.mockClear();
      const afterOneHour = await readLocaleSegmentRows(LOCALE);
      expect(transport.sql).toHaveBeenCalledTimes(1);
      expect(afterOneHour.changed).toEqual([]);
      expect(afterOneHour.revision).toBe(cold.revision);
    } finally {
      nowSpy.mockRestore();
    }

    // Insert + update via writeTranslations (creates translationSegmentHistory entries).
    await writeTranslations([
      { locale: LOCALE, hash: "h2", source: "Beta", target: "乙更新", model: "m", prompt_version: "p1", segment_version: "v2b", glossary_terms: {} },
      { locale: LOCALE, hash: "h3", source: "Gamma", target: "丙", model: "m", prompt_version: "p1", segment_version: "v3", glossary_terms: {} },
    ]);
    const afterWrite = await readLocaleSegmentRows(LOCALE);
    expect(afterWrite.changed?.slice().sort()).toEqual(["h2", "h3"]);
    expect(afterWrite.revision).toBe(cold.revision + 1);
    expect(afterWrite.rows.get("h2")?.target).toBe("乙更新");
    expect(afterWrite.rows.get("h3")?.target).toBe("丙");

    // markSegmentsForReapply updates prompt_version='stale' and segment_version=NULL without history rows.
    await markSegmentsForReapply(LOCALE, ["h1"]);
    const afterReapply = await readLocaleSegmentRows(LOCALE);
    expect(afterReapply.changed).toEqual(["h1"]);
    expect(afterReapply.rows.get("h1")).toMatchObject({ prompt_version: "stale", segment_version: null });

    // Direct deletion cannot be satisfied by delta; falls back to full sync cleanly.
    await db.query('DELETE FROM "translationSegments" WHERE "locale" = $1 AND "hash" = $2', [LOCALE, "h3"]);
    const afterDelete = await readLocaleSegmentRows(LOCALE);
    expect(afterDelete.changed).toBeNull();
    expect([...afterDelete.rows.keys()].sort()).toEqual(["h1", "h2"]);

    // Verify full parity against a brand new cold load.
    resetLocaleSegmentRowsCacheForTest(LOCALE);
    const fresh = await readLocaleSegmentRows(LOCALE);
    expect([...afterDelete.rows.entries()]).toEqual([...fresh.rows.entries()]);
  });

  it("matches single-locale fingerprints when batched and invalidates on segment, reapply, and glossary changes", async () => {
    await writeTranslations([
      { locale: "zh-Hans", hash: "h1", source: "Alpha", target: "甲", model: "m", prompt_version: "p1", segment_version: "v1" },
      { locale: "ru", hash: "h1", source: "Alpha", target: "Альфа", model: "m", prompt_version: "p1", segment_version: "v1" },
    ]);

    const batched = await readInboxFingerprints(["zh-Hans", "ru"]);
    const zhOnly = (await readInboxFingerprints(["zh-Hans"])).get("zh-Hans");
    const ruOnly = (await readInboxFingerprints(["ru"])).get("ru");
    expect(batched.get("zh-Hans")).toEqual(zhOnly);
    expect(batched.get("ru")).toEqual(ruOnly);

    await writeTranslations([
      { locale: "zh-Hans", hash: "h1", source: "Alpha", target: "甲二", model: "m", prompt_version: "p1", segment_version: "v1" },
    ]);
    const afterTarget = await readInboxFingerprints(["zh-Hans", "ru"]);
    expect(afterTarget.get("zh-Hans")?.segments).not.toBe(zhOnly?.segments);
    expect(afterTarget.get("zh-Hans")?.fingerprint).not.toBe(zhOnly?.fingerprint);
    expect(afterTarget.get("ru")).toEqual(ruOnly);

    await markSegmentsForReapply("ru", ["h1"]);
    const afterReapply = await readInboxFingerprints(["zh-Hans", "ru"]);
    expect(afterReapply.get("ru")?.segments).not.toBe(ruOnly?.segments);

    await db.query(
      `INSERT INTO "translationGlossary" ("locale", "term", "target", "kind", "status", "source", "updated_at") VALUES ('ru', 'Alpha', 'Альфа', 'register', 'approved', 'human', 1)`,
    );
    const afterGlossary = await readInboxFingerprints(["ru"]);
    expect(afterGlossary.get("ru")?.findings).not.toBe(afterReapply.get("ru")?.findings);
  });
});
