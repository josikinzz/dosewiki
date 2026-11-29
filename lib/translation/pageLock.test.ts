import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { migratedPGlite, routeTransportToPGlite } from "../../src/test/pglite";
import { segmentHash } from "../../scripts/translation/segment-manifest.mjs";
import { loadTranslationContext, localizeRecord, refreshRecordTranslations } from "./liveTranslation";
import { approveAndLockPage, readNarrativeReview, unlockPage, writeNarrativeReview } from "./narrativeReview";
import { applyReapply, planReapply } from "./reapply";
import { TranslationReviewConflictError } from "./reviewStore";
import { enqueueTranslationJobs, markSegmentsForReapply, writeTranslations } from "./segmentStore";

vi.setConfig({ testTimeout: 60_000 });
const transport = vi.hoisted(() => ({ sql: vi.fn(), sqlTransaction: vi.fn() }));
const model = vi.hoisted(() => ({ sent: [] as string[] }));
vi.mock("@server/postgres/runtime/backend", () => ({ getDataBackend: () => "postgres", getPostgresClient: () => transport }));
vi.mock("../../scripts/translation/engine.mjs", async (original) => {
  const actual = await original<typeof import("../../scripts/translation/engine.mjs")>();
  return {
    ...actual,
    translateBatchWithRetries: vi.fn(async ({ units }: { units: Array<{ hash: string; source: string }> }) => {
      model.sent.push(...units.map((unit) => unit.source));
      return units.map((unit) => ({ unit, target: `模型：${unit.source.length}`, defects: [], details: {}, attempts: 1 }));
    }),
  };
});

const LOCALE = "zh-Hans";
const NAME = "Visual drifting";
const SUMMARY = "Surfaces appear to warp and flow while the effect lasts.";
const DETAIL = "It is most visible on textured surfaces such as carpets.";
const MACHINE: Record<string, string> = { [NAME]: "视觉漂移", [SUMMARY]: "表面在效果持续期间似乎扭曲流动。", [DETAIL]: "在地毯等有纹理的表面上最明显。" };
const HUMAN_SUMMARY = "效果持续期间，物体表面看起来会扭曲、流动。";

const effect = (text: { summary?: string; detail?: string } = {}) => ({ slug: "visual-drifting", name: NAME, summary: text.summary ?? SUMMARY, detail: text.detail ?? DETAIL });
let published = effect();
const makeReads = () => ({
  getPublicSubstanceBySlug: async () => null,
  getPublicSubstanceSlugs: async () => [],
  getPublicEffectBySlug: async (slug: string) => (slug === published.slug ? published : null),
  getPublicEffects: async () => [{ slug: published.slug }],
  getPublicTripReportRecords: async () => [],
  getPublishedEffectIndexArticles: async () => [],
  getPublicReplications: async () => [],
  getPublicContributorProfiles: async () => [],
}) as unknown as PublicDataReadAdapter;
let reads = makeReads();

const ACTOR = "translator@example.test";
const storeMachine = (wording: Record<string, string>, promptVersion = "test") => writeTranslations(Object.entries(wording).map(([source, target]) => ({
  locale: LOCALE, hash: segmentHash(source), source, target, model: "test-model", prompt_version: promptVersion,
})));

async function correct(field: string, target: string) {
  const review = await readNarrativeReview(reads, LOCALE, "effect", published.slug);
  const row = review.rows.find((candidate) => candidate.field === field)!;
  const base = { locale: LOCALE, kind: "effect" as const, slug: published.slug, id: row.id, sourceVersion: review.sourceVersion, actor: ACTOR, reason: "Clearer wording" };
  await writeNarrativeReview(reads, { ...base, action: "save", expectedRevision: row.revision, target });
  await writeNarrativeReview(reads, { ...base, action: "approve", expectedRevision: row.revision + 1 });
}

async function lockPage() {
  const review = await readNarrativeReview(reads, LOCALE, "effect", published.slug);
  return approveAndLockPage(reads, {
    locale: LOCALE, kind: "effect", slug: published.slug, sourceVersion: review.sourceVersion, pageVersion: review.page.version,
    expectedPageRevision: review.page.lock.revision, actor: ACTOR, reason: "Approved the page as shown.",
  });
}

const refresh = async () => refreshRecordTranslations(published, await loadTranslationContext(LOCALE), "effect", "test-key");

let db: PGlite;
beforeAll(async () => {
  db = await migratedPGlite();
  routeTransportToPGlite(transport, db);
}, 180_000);
beforeEach(async () => {
  vi.stubEnv("DATA_WRITES_FROZEN", "0");
  published = effect();
  reads = makeReads();
  model.sent.length = 0;
  await db.exec('TRUNCATE "translationGlossary", "translationReviewEntries", "translationReviewHistory", "translationSegments", "translationPageReviews", "translationPageReviewHistory", "translationJobs", "translationRecordSegments"');
  await storeMachine(MACHINE);
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => { await db?.close(); });

describe("human-approved paragraphs and the model", () => {
  it("never sends an approved paragraph to the model, even after a forced re-apply marks it stale", async () => {
    await correct("summary", HUMAN_SUMMARY);
    await markSegmentsForReapply(LOCALE, Object.keys(MACHINE).map(segmentHash));

    const outcome = await refresh();

    expect(model.sent).toEqual(expect.arrayContaining([NAME, DETAIL]));
    expect(model.sent).not.toContain(SUMMARY);
    expect(outcome.skippedApproved).toBe(1);
    expect((await localizeRecord(published, LOCALE, "effect")).record.summary).toBe(HUMAN_SUMMARY);
  });

  it("keeps a locked page's stale machine rows, translates only new English, and refreshes the machine layer when re-apply includes locked pages", async () => {
    await lockPage();
    const added = "Some people report the effect after looking at clouds.";
    const fresh = "Drifting is often stronger with closed eyes.";
    published = { ...effect(), added, fresh } as typeof published;
    await storeMachine({ [added]: "旧的机器译文。" }, "older-glossary");
    reads = makeReads();

    await refresh();
    expect(model.sent).toEqual([fresh]);

    model.sent.length = 0;
    const skipped = await planReapply(reads, LOCALE, { kind: "kind", recordKind: "effect" });
    expect(skipped.records).toEqual([]);
    expect(skipped.skippedLocked).toEqual(["effect/visual-drifting"]);

    await applyReapply(LOCALE, await planReapply(reads, LOCALE, { kind: "kind", recordKind: "effect" }, { includeLocked: true }));
    await refresh();
    expect(model.sent.sort()).toEqual([added, fresh].sort());
    expect((await localizeRecord(published, LOCALE, "effect")).record.summary).toBe(MACHINE[SUMMARY]);
  });

  it("leaves locked pages out of bulk runs but not out of publication refreshes", async () => {
    await lockPage();
    expect(await enqueueTranslationJobs([LOCALE], ["effect/visual-drifting", "effect/other"], { run: { id: "run", mode: "bulk" } })).toEqual({ queued: 1, skippedLocked: 1 });
    expect(await enqueueTranslationJobs([LOCALE], ["effect/visual-drifting"], { run: { id: "run", mode: "bulk" }, includeLocked: true })).toEqual({ queued: 1, skippedLocked: 0 });
    expect(await enqueueTranslationJobs([LOCALE], ["effect/visual-drifting"])).toEqual({ queued: 1, skippedLocked: 0 });
  });
});

describe("page approve and lock", () => {
  it("approves every paragraph as shown, locks the page, and records who locked and unlocked it", async () => {
    await correct("summary", HUMAN_SUMMARY);

    const result = await lockPage();

    expect(result.approved).toBe(2);
    const review = await readNarrativeReview(reads, LOCALE, "effect", published.slug);
    expect(review.tally).toEqual({ humanApproved: 3, total: 3 });
    expect(Object.fromEntries(review.rows.map((row) => [row.field, row.shown]))).toEqual({ name: MACHINE[NAME], summary: HUMAN_SUMMARY, detail: MACHINE[DETAIL] });
    expect(review.page.lock).toEqual(expect.objectContaining({ locked: true, lockedBy: ACTOR, revision: 1 }));
    expect((await localizeRecord(published, LOCALE, "effect")).review).toEqual(expect.objectContaining({ reviewed: 3, total: 3 }));

    await unlockPage({ locale: LOCALE, kind: "effect", slug: published.slug, expectedPageRevision: 1, actor: "admin@example.test", reason: "Unlocked." });
    const history = (await readNarrativeReview(reads, LOCALE, "effect", published.slug)).page.history;
    expect(history.map((entry) => [entry.action, entry.actor])).toEqual([["unlock", "admin@example.test"], ["lock", ACTOR]]);
  });

  it("refuses a stale page approval instead of approving text the reviewer did not see", async () => {
    const seen = await readNarrativeReview(reads, LOCALE, "effect", published.slug);
    await storeMachine({ [DETAIL]: "被别人改过的机器译文。" });
    const input = { locale: LOCALE, kind: "effect" as const, slug: published.slug, sourceVersion: seen.sourceVersion, pageVersion: seen.page.version, expectedPageRevision: 0, actor: ACTOR, reason: "Approve" };

    await expect(approveAndLockPage(reads, input)).rejects.toBeInstanceOf(TranslationReviewConflictError);

    await correct("summary", HUMAN_SUMMARY);
    const fresh = await readNarrativeReview(reads, LOCALE, "effect", published.slug);
    await expect(approveAndLockPage(reads, { ...input, sourceVersion: fresh.sourceVersion, pageVersion: fresh.page.version, expectedPageRevision: 5 })).rejects.toBeInstanceOf(TranslationReviewConflictError);
    const after = await readNarrativeReview(reads, LOCALE, "effect", published.slug);
    expect(after.tally.humanApproved).toBe(1);
    expect(after.page.lock.locked).toBe(false);
  });

  it("keeps the approved wording when its English changes outside a safety section, and stops counting the page as reviewed", async () => {
    await lockPage();
    published = effect({ detail: "It is most visible on carpets and wallpaper." });

    const localized = await localizeRecord(published, LOCALE, "effect");
    const review = await readNarrativeReview(reads, LOCALE, "effect", published.slug);

    expect(localized.record.detail).toBe(MACHINE[DETAIL]);
    expect(localized.review).toEqual(expect.objectContaining({ reviewed: 2, total: 3, sourceChanged: 1 }));
    expect(review.rows.find((row) => row.field === "detail")!.status).toBe("outdated");
    expect(review.page.blockers.outdated).toBe(1);
    await expect(approveAndLockPage(reads, {
      locale: LOCALE, kind: "effect", slug: published.slug, sourceVersion: review.sourceVersion, pageVersion: review.page.version,
      expectedPageRevision: review.page.lock.revision, actor: ACTOR, reason: "Approve",
    })).rejects.toThrow(/English changed after approval/);
  });

  it("flags a glossary change against an approved paragraph and keeps showing the approved wording", async () => {
    await lockPage();
    await db.query(
      `INSERT INTO "translationGlossary" ("locale", "term", "target", "kind", "status", "source", "updated_at") VALUES ($1, 'Carpet', '毛毯', 'object', 'approved', 'human', 0)`,
      [LOCALE],
    );

    const review = await readNarrativeReview(reads, LOCALE, "effect", published.slug);
    const detail = review.rows.find((row) => row.field === "detail")!;

    expect(detail.status).toBe("terms");
    expect(detail.terms).toEqual([{ term: "Carpet", before: null, after: "毛毯", beforeRecorded: true }]);
    expect((await localizeRecord(published, LOCALE, "effect")).record.detail).toBe(MACHINE[DETAIL]);
  });
});
