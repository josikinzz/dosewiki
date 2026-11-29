import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { migratedPGlite, routeTransportToPGlite } from "../../src/test/pglite";
import { segmentHash } from "../../scripts/translation/segment-manifest.mjs";
import { applyFindings, dismissFindings, planApply, queueCheckRun, readCheckFindings, readCheckGroups, runConsistencyChecks } from "./consistencyChecks";
import { readNarrativeReview, writeNarrativeReview } from "./narrativeReview";
import { TranslationReviewError } from "./reviewStore";
import { writeTranslations } from "./segmentStore";

vi.setConfig({ testTimeout: 60_000 });
const transport = vi.hoisted(() => ({ sql: vi.fn(), sqlTransaction: vi.fn() }));
vi.mock("@server/postgres/runtime/backend", () => ({ getDataBackend: () => "postgres", getPostgresClient: () => transport }));

const LOCALE = "zh-Hans";
const NAME = "Visual drifting";
const SUMMARY = "Surfaces appear to warp and flow while the effect lasts.";
const DETAIL = "It is most visible at 5 mg on textured surfaces such as carpets.";
const MACHINE: Record<string, string> = {
  [NAME]: "视觉漂移",
  [SUMMARY]: "表面在效果持续期间似乎扭曲,流动。",
  [DETAIL]: "剂量为5mg时，在地毯等有纹理的表面上最明显。",
};
const HUMAN_SUMMARY = "效果持续期间,物体表面看起来会扭曲、流动。";
const SLUG = "visual-drifting";
const ACTOR = "translator@example.test";

const published = { slug: SLUG, name: NAME, summary: SUMMARY, detail: DETAIL };
const makeReads = () => ({
  getPublicSubstanceBySlug: async () => null,
  getPublicSubstanceSlugs: async () => [],
  getPublicEffectBySlug: async (slug: string) => (slug === SLUG ? published : null),
  getPublicEffects: async () => [{ slug: SLUG }],
  getPublicTripReportRecords: async () => [],
  getPublishedEffectIndexArticles: async () => [],
  getPublicReplications: async () => [],
  getPublicContributorProfiles: async () => [],
}) as unknown as PublicDataReadAdapter;
let reads = makeReads();

const storeMachine = (wording: Record<string, string>) => writeTranslations(Object.entries(wording).map(([source, target]) => ({
  locale: LOCALE, hash: segmentHash(source), source, target, model: "test-model", prompt_version: "test",
})));

async function approveSummary(target: string) {
  const review = await readNarrativeReview(reads, LOCALE, "effect", SLUG);
  const row = review.rows.find((candidate) => candidate.field === "summary")!;
  const base = { locale: LOCALE, kind: "effect" as const, slug: SLUG, id: row.id, sourceVersion: review.sourceVersion, actor: ACTOR, reason: "Clearer wording" };
  await writeNarrativeReview(reads, { ...base, action: "save", expectedRevision: row.revision, target });
  await writeNarrativeReview(reads, { ...base, action: "approve", expectedRevision: row.revision + 1 });
}

async function check() {
  await queueCheckRun({ locale: LOCALE, check: "mechanical", scope: { kind: "all" }, trigger: "manual", actor: ACTOR });
  const report = await runConsistencyChecks(reads, { budgetMs: 30_000 });
  expect(report.runs[report.runs.length - 1]?.status).toBe("done");
}

const READER_TABLES = ["translationSegments", "translationSegmentHistory", "translationReviewEntries", "translationReviewHistory", "translationPageReviews", "translationJobs"];
async function readerState() {
  const state: Record<string, unknown[]> = {};
  for (const table of READER_TABLES) state[table] = (await db.query(`SELECT * FROM "${table}" ORDER BY 1, 2`)).rows;
  return state;
}

async function findings() {
  return (await db.query<{ key: string; rule_id: string; layer: string; status: string; target: string }>(
    'SELECT "key", "rule_id", "layer", "status", "target" FROM "translationCheckFindings" ORDER BY "rule_id", "layer"',
  )).rows;
}

let db: PGlite;
beforeAll(async () => {
  db = await migratedPGlite();
  routeTransportToPGlite(transport, db);
}, 180_000);
beforeEach(async () => {
  vi.stubEnv("DATA_WRITES_FROZEN", "0");
  reads = makeReads();
  await db.exec('TRUNCATE "translationReviewEntries", "translationReviewHistory", "translationSegments", "translationSegmentHistory", "translationPageReviews", "translationPageReviewHistory", "translationJobs", "translationRecordSegments", "translationCheckRuns", "translationCheckFindings", "translationWorkerLeases"');
  await storeMachine(MACHINE);
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => { await db?.close(); });

describe("a consistency check", () => {
  it("writes findings for machine and approved wording and never changes what readers see", async () => {
    await approveSummary(HUMAN_SUMMARY);
    const before = await readerState();

    await check();

    expect(await readerState()).toEqual(before);
    const rows = await findings();
    expect(rows.map(({ rule_id, layer, target }) => [rule_id, layer, target])).toEqual(expect.arrayContaining([
      ["fullwidth-punctuation", "approved", HUMAN_SUMMARY],
      ["unit-spacing", "machine", MACHINE[DETAIL]],
    ]));
    expect(rows.some((row) => row.layer === "machine" && row.target === MACHINE[SUMMARY])).toBe(false);
    const groups = await readCheckGroups(LOCALE);
    expect(groups.find((group) => group.ruleId === "unit-spacing")).toMatchObject({ count: 1, machine: 1, approved: 0 });
  });

  it("refuses to run under a write freeze", async () => {
    vi.stubEnv("DATA_WRITES_FROZEN", "1");
    await expect(runConsistencyChecks(reads)).rejects.toThrow();
    await expect(queueCheckRun({ locale: LOCALE, check: "mechanical", scope: { kind: "all" }, trigger: "manual", actor: ACTOR })).rejects.toThrow();
  });
});

describe("dismissals", () => {
  it("stick across later checks and come back only when the wording changes", async () => {
    await check();
    const spacing = (await findings()).find((row) => row.rule_id === "unit-spacing")!;
    expect(await dismissFindings(LOCALE, [spacing.key], ACTOR, "Fine here")).toBe(1);

    await check();
    expect((await findings()).filter((row) => row.rule_id === "unit-spacing").map((row) => row.status)).toEqual(["dismissed"]);
    expect((await readCheckGroups(LOCALE)).some((group) => group.ruleId === "unit-spacing")).toBe(false);

    await storeMachine({ [DETAIL]: "剂量为5mg时在地毯上最明显。" });
    await check();
    expect((await findings()).filter((row) => row.rule_id === "unit-spacing").map((row) => row.status).sort()).toEqual(["dismissed", "open"]);
  });
});

describe("apply", () => {
  it("retranslates an unlocked machine paragraph, leaves approved wording as a suggestion, and needs the confirmed count", async () => {
    await approveSummary(HUMAN_SUMMARY);
    await check();
    const rows = await findings();
    const machine = rows.find((row) => row.rule_id === "unit-spacing")!;
    const approved = rows.find((row) => row.layer === "approved")!;

    const plan = await planApply(reads, LOCALE, { keys: [machine.key, approved.key] });
    expect(plan.applicable).toEqual([machine.key]);
    expect(plan.refused.map((item) => item.key)).toEqual([approved.key]);
    expect(plan).toMatchObject({ paragraphs: 1, pages: 1 });

    await expect(applyFindings(reads, LOCALE, { keys: [machine.key, approved.key] }, "0".repeat(16), ACTOR)).rejects.toBeInstanceOf(TranslationReviewError);
    expect((await db.query('SELECT 1 FROM "translationJobs"')).rows).toHaveLength(0);

    const outcome = await applyFindings(reads, LOCALE, { keys: [machine.key, approved.key] }, plan.digest, ACTOR);
    expect(outcome).toMatchObject({ applied: 1, paragraphs: 1, pages: 1 });
    expect((await db.query<{ slug: string }>('SELECT "slug" FROM "translationJobs"')).rows.map((row) => row.slug)).toEqual([`effect/${SLUG}`]);
    const stamps = (await db.query<{ source: string; prompt_version: string; target: string }>('SELECT "source", "prompt_version", "target" FROM "translationSegments"')).rows;
    expect(stamps.find((row) => row.source === DETAIL)).toMatchObject({ prompt_version: "stale", target: MACHINE[DETAIL] });
    expect(stamps.find((row) => row.source === NAME)?.prompt_version).toBe("test");
    expect((await findings()).find((row) => row.key === machine.key)?.status).toBe("applied");
    expect((await db.query<{ status: string }>('SELECT "status" FROM "translationCheckFindings" WHERE "key" = $1', [approved.key])).rows[0].status).toBe("open");
  });

  it("leaves machine wording on a locked page as a suggestion", async () => {
    await check();
    await db.query(`INSERT INTO "translationPageReviews" ("locale", "kind", "slug", "revision", "locked", "locked_at", "locked_by", "updated_at") VALUES ($1, 'effect', $2, 1, true, 1, $3, 1)`, [LOCALE, SLUG, ACTOR]);
    const machine = (await findings()).find((row) => row.rule_id === "unit-spacing")!;

    const page = await readCheckFindings(LOCALE, "unit-spacing");
    expect(page.items[0]).toMatchObject({ key: machine.key, locked: true, action: "suggestion" });
    const plan = await planApply(reads, LOCALE, { keys: [machine.key] });
    expect(plan.applicable).toEqual([]);
    expect(plan.refused[0].why).toMatch(/locked page/);
    await applyFindings(reads, LOCALE, { keys: [machine.key] }, plan.digest, ACTOR);
    expect((await db.query('SELECT 1 FROM "translationJobs"')).rows).toHaveLength(0);
    expect((await db.query<{ prompt_version: string }>('SELECT "prompt_version" FROM "translationSegments" WHERE "source" = $1', [DETAIL])).rows[0].prompt_version).toBe("test");
  });
});
