import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { migratedPGlite, routeTransportToPGlite } from "../../src/test/pglite";
import { segmentHash } from "../../scripts/translation/segment-manifest.mjs";
import { loadTranslationContext, localizeRecord, refreshRecordTranslations } from "./liveTranslation";
import { approveAndLockPage, readNarrativeReview, unlockPage, writeNarrativeReview } from "./narrativeReview";
import { readReviewInbox } from "./reviewInbox";
import { isTranslatedPageFullyReviewed } from "./pageIndexing";
import { applyReapply, planReapply } from "./reapply";
import { TranslationReviewConflictError } from "./reviewStore";
import { enqueueTranslationJobs, markSegmentsForReapply, writeTranslations } from "./segmentStore";

vi.setConfig({ testTimeout: 60_000 });
const transport = vi.hoisted(() => ({ sql: vi.fn(), sqlTransaction: vi.fn() }));
const model = vi.hoisted(() => ({ sent: [] as string[] }));
vi.mock("@server/postgres/runtime/backend", () => ({ getDataBackend: () => "postgres", getPostgresClient: () => transport }));
vi.mock("../data/publicData.cache", async (original) => ({ ...(await original<object>()), publicDataCache: <T>(read: T) => read }));
vi.mock("@server/data/publicData", async (original) => ({
  ...await original<typeof import("../data/publicData")>(),
  getPublicEffectBySlug: async (slug: string) => [published, ...others].find((effect) => effect.slug === slug) ?? null,
}));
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
let others: Array<Record<string, string>> = [];
const makeReads = () => ({
  getPublicSubstanceBySlug: async () => null,
  getPublicSubstanceSlugs: async () => [],
  getPublicEffectBySlug: async (slug: string) => [published, ...others].find((effect) => effect.slug === slug) ?? null,
  getPublicEffects: async () => [published, ...others].map(({ slug }) => ({ slug })),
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
  others = [];
  reads = makeReads();
  model.sent.length = 0;
  await db.exec('TRUNCATE "translationGlossary", "translationReviewEntries", "translationReviewHistory", "translationSegments", "translationPageReviews", "translationPageReviewHistory", "translationJobs", "translationRecordSegments", "publicCachePublications"');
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

  it("never changes the machine text a locked page shows when a re-apply leaves locked pages out", async () => {
    await lockPage();
    const shared = "Some people report the effect after looking at clouds.";
    const onlyOther = "It fades within a few minutes of rest.";
    published = { ...effect(), shared } as typeof published;
    others = [{ slug: "other-effect", name: "Other effect", shared, onlyOther }];
    const current = (await loadTranslationContext(LOCALE)).promptVersion;
    await storeMachine({ [shared]: "共享的机器译文。", [onlyOther]: "只在另一页的机器译文。", "Other effect": "另一个效果" }, current);
    reads = makeReads();
    const stamp = async (source: string) => (await db.query<{ prompt_version: string }>('SELECT "prompt_version" FROM "translationSegments" WHERE "locale" = $1 AND "hash" = $2', [LOCALE, segmentHash(source)])).rows[0]?.prompt_version;

    const plan = await planReapply(reads, LOCALE, { kind: "kind", recordKind: "effect" });
    expect(plan.records).toEqual(["effect/other-effect"]);
    expect(plan.hashes).not.toContain(segmentHash(shared));
    expect(plan.hashes).toContain(segmentHash(onlyOther));
    expect(plan.heldForLocked).toBe(1);
    await applyReapply(LOCALE, plan);
    expect(await stamp(shared)).toBe(current);

    model.sent.length = 0;
    await refreshRecordTranslations(others[0] as { slug: string }, await loadTranslationContext(LOCALE), "effect", "test-key");
    expect(model.sent).toEqual(expect.arrayContaining([onlyOther]));
    expect(model.sent).not.toContain(shared);
    expect((await localizeRecord(published, LOCALE, "effect")).record).toEqual(expect.objectContaining({ shared: "共享的机器译文。", summary: MACHINE[SUMMARY] }));
    expect((await readReviewInbox(reads, LOCALE, 0, { reason: "narrative-locked-new" })).items).toEqual([expect.objectContaining({ english: shared, locked: true })]);

    const single = await planReapply(reads, LOCALE, { kind: "record", recordKind: "effect", slug: "other-effect" });
    expect(single.hashes).not.toContain(segmentHash(shared));
    const included = await planReapply(reads, LOCALE, { kind: "kind", recordKind: "effect" }, { includeLocked: true });
    expect(included.hashes).toContain(segmentHash(shared));
    expect(included.heldForLocked).toBe(0);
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

    await unlockPage(reads, { locale: LOCALE, kind: "effect", slug: published.slug, expectedPageRevision: 1, actor: "admin@example.test", reason: "Unlocked." });
    const history = (await readNarrativeReview(reads, LOCALE, "effect", published.slug)).page.history;
    expect(history.map((entry) => [entry.action, entry.actor])).toEqual([["unlock", "admin@example.test"], ["lock", ACTOR]]);
  });

  it("schedules the public refresh in the same transaction as a page or paragraph approval, so delivery is retried", async () => {
    const outbox = async () => (await db.query<{ target: { kind: string; slug: string }; pending: boolean }>('SELECT "target", "pending" FROM "publicCachePublications"')).rows;
    const publications = (slug: string) => [{ kind: "effect" as const, slug }];
    const seen = await readNarrativeReview(reads, LOCALE, "effect", published.slug);
    const input = { locale: LOCALE, kind: "effect" as const, slug: published.slug, sourceVersion: seen.sourceVersion, pageVersion: seen.page.version, expectedPageRevision: 0, actor: ACTOR, reason: "Approve" };

    await db.exec('ALTER TABLE "publicCachePublications" ADD CONSTRAINT "refuse" CHECK (false)');
    await expect(approveAndLockPage(reads, input, { publications })).rejects.toThrow();
    await db.exec('ALTER TABLE "publicCachePublications" DROP CONSTRAINT "refuse"');
    expect((await readNarrativeReview(reads, LOCALE, "effect", published.slug)).page.lock.locked).toBe(false);

    await approveAndLockPage(reads, input, { publications });
    expect(await outbox()).toEqual([{ target: { kind: "effect", slug: published.slug }, pending: true }]);

    await db.exec('TRUNCATE "publicCachePublications"');
    published = effect({ detail: "It is most visible on carpets and wallpaper." });
    await storeMachine({ [published.detail]: "在地毯和墙纸上最明显。" });
    const review = await readNarrativeReview(reads, LOCALE, "effect", published.slug);
    const row = review.rows.find((candidate) => candidate.field === "detail")!;
    const base = { locale: LOCALE, kind: "effect" as const, slug: published.slug, id: row.id, sourceVersion: review.sourceVersion, actor: ACTOR, reason: "Clearer wording" };
    await writeNarrativeReview(reads, { ...base, action: "save", expectedRevision: row.revision, target: "在地毯和墙纸上最明显。" }, { publications });
    expect(await outbox()).toEqual([]);
    await writeNarrativeReview(reads, { ...base, action: "approve", expectedRevision: row.revision + 1 }, { publications });
    expect(await outbox()).toEqual([{ target: { kind: "effect", slug: published.slug }, pending: true }]);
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

  it("refuses a page approval after a glossary change that affects the page, but not after an unrelated one", async () => {
    const seen = await readNarrativeReview(reads, LOCALE, "effect", published.slug);
    const input = { locale: LOCALE, kind: "effect" as const, slug: published.slug, sourceVersion: seen.sourceVersion, pageVersion: seen.page.version, expectedPageRevision: 0, actor: ACTOR, reason: "Approve" };
    const addTerm = (term: string, target: string) => db.query(
      `INSERT INTO "translationGlossary" ("locale", "term", "target", "kind", "status", "source", "updated_at") VALUES ($1, $2, $3, 'object', 'approved', 'human', 0)`,
      [LOCALE, term, target],
    );

    await addTerm("Lightning", "闪电");
    expect((await readNarrativeReview(reads, LOCALE, "effect", published.slug)).page.version).toBe(seen.page.version);

    await addTerm("Carpet", "毛毯");
    await expect(approveAndLockPage(reads, input)).rejects.toBeInstanceOf(TranslationReviewConflictError);
    expect((await readNarrativeReview(reads, LOCALE, "effect", published.slug)).page.lock.locked).toBe(false);

    const fresh = await readNarrativeReview(reads, LOCALE, "effect", published.slug);
    expect((await approveAndLockPage(reads, { ...input, pageVersion: fresh.page.version })).lock.locked).toBe(true);
  });

  it("shows the machine translation once approved English changes, stops counting it as reviewed, and offers the earlier wording in the Inbox", async () => {
    await lockPage();
    const changed = "It is most visible on carpets and wallpaper.";
    published = effect({ detail: changed });
    await storeMachine({ [changed]: "在地毯和墙纸上最明显。" });

    const localized = await localizeRecord(published, LOCALE, "effect");
    const review = await readNarrativeReview(reads, LOCALE, "effect", published.slug);
    const inbox = await readReviewInbox(reads, LOCALE, 0, { reason: "narrative-source-changed" });

    expect(localized.record.detail).toBe("在地毯和墙纸上最明显。");
    expect(localized.review).toEqual(expect.objectContaining({ reviewed: 2, total: 3 }));
    expect(await isTranslatedPageFullyReviewed("effect", published.slug, LOCALE)).toBe(false);
    expect(review.rows.find((row) => row.field === "detail")!.status).toBe("stale");
    expect(inbox.items).toEqual([expect.objectContaining({
      english: changed, live: "在地毯和墙纸上最明显。", previous: { english: DETAIL, target: MACHINE[DETAIL] }, locked: true,
      accept: expect.objectContaining({ kind: "narrative-approve", target: MACHINE[DETAIL] }),
    })]);

    await correct("detail", MACHINE[DETAIL]);
    expect((await localizeRecord(published, LOCALE, "effect")).record.detail).toBe(MACHINE[DETAIL]);
    expect(await isTranslatedPageFullyReviewed("effect", published.slug, LOCALE)).toBe(true);
  });

  it("sends a changed approved paragraph back to the model", async () => {
    await lockPage();
    const changed = "It is most visible on carpets and wallpaper.";
    published = effect({ detail: changed });
    model.sent.length = 0;

    const outcome = await refresh();

    expect(model.sent).toEqual([changed]);
    expect(outcome.skippedApproved).toBe(2);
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

describe("approvals follow their English when paragraphs move", () => {
  const [FIRST, SECOND, THIRD, ADDED] = [
    "Drifting begins at the edges of vision.",
    "Patterns slowly breathe in and out.",
    "Text may appear to crawl across the page.",
    "Some people notice it only in dim light.",
  ];
  const HUMAN: Record<string, string> = { [FIRST]: "漂移从视野边缘开始。", [SECOND]: "图案缓慢地一呼一吸。", [THIRD]: "文字可能看起来在页面上爬动。" };
  const withNotes = (notes: string[]) => ({ ...effect(), notes }) as typeof published;
  const noteRows = async () => (await readNarrativeReview(reads, LOCALE, "effect", published.slug)).rows.filter((row) => row.field.startsWith("notes"));
  const shownNotes = async () => ((await localizeRecord(published, LOCALE, "effect")).record as unknown as { notes: string[] }).notes;

  beforeEach(async () => {
    published = withNotes([FIRST, SECOND, THIRD]);
    reads = makeReads();
    await storeMachine({ [FIRST]: "机器一", [SECOND]: "机器二", [THIRD]: "机器三", [ADDED]: "机器新" });
    for (const [index, note] of [FIRST, SECOND, THIRD].entries()) await correct(`notes[${index}]`, HUMAN[note]);
  });

  it("keeps every later approval when a paragraph is inserted, and readers never see approved text against other English", async () => {
    published = withNotes([ADDED, FIRST, SECOND, THIRD]);
    reads = makeReads();

    expect(await shownNotes()).toEqual(["机器新", HUMAN[FIRST], HUMAN[SECOND], HUMAN[THIRD]]);
    expect((await noteRows()).map((row) => row.status)).toEqual(["unreviewed", "recheck", "recheck", "recheck"]);
    model.sent.length = 0;
    await markSegmentsForReapply(LOCALE, [ADDED, FIRST, SECOND, THIRD].map(segmentHash));
    await refresh();
    expect(model.sent).not.toEqual(expect.arrayContaining([FIRST]));
    expect(model.sent).toContain(ADDED);

    await correct("notes[0]", "有些人只在昏暗光线下注意到它。");
    expect(await shownNotes()).toEqual(["有些人只在昏暗光线下注意到它。", HUMAN[FIRST], HUMAN[SECOND], HUMAN[THIRD]]);
  });

  it("follows deletions, and never gives one approval to two identical paragraphs", async () => {
    published = withNotes([SECOND, THIRD]);
    reads = makeReads();
    expect(await shownNotes()).toEqual([HUMAN[SECOND], HUMAN[THIRD]]);

    published = withNotes([FIRST, FIRST, SECOND, THIRD]);
    reads = makeReads();
    expect(await shownNotes()).toEqual([HUMAN[FIRST], "机器一", HUMAN[SECOND], HUMAN[THIRD]]);
  });

  it("matches identical paragraphs in order", async () => {
    published = withNotes([FIRST, FIRST, SECOND]);
    reads = makeReads();
    await correct("notes[1]", "漂移也从视野边缘开始。");
    published = withNotes([THIRD, ADDED, FIRST, FIRST, SECOND]);
    reads = makeReads();

    expect(await shownNotes()).toEqual([HUMAN[THIRD], "机器新", HUMAN[FIRST], "漂移也从视野边缘开始。", HUMAN[SECOND]]);
  });

  it("keeps an approval when its paragraph moves into a slot that never held one", async () => {
    await db.exec('TRUNCATE "translationReviewEntries", "translationReviewHistory"');
    published = withNotes([ADDED, THIRD]);
    reads = makeReads();
    await correct("notes[1]", HUMAN[THIRD]);
    published = withNotes([THIRD]);
    reads = makeReads();

    expect(await shownNotes()).toEqual([HUMAN[THIRD]]);
    expect((await noteRows()).map((row) => [row.field, row.status, row.shown])).toEqual([["notes[0]", "recheck", HUMAN[THIRD]]]);
    model.sent.length = 0;
    await markSegmentsForReapply(LOCALE, [THIRD].map(segmentHash));
    await refresh();
    expect(model.sent).not.toContain(THIRD);
  });

  it("raises an Inbox item for each unapproved paragraph on a locked page", async () => {
    await lockPage();
    published = withNotes([FIRST, ADDED, SECOND, THIRD]);
    reads = makeReads();

    const inbox = await readReviewInbox(reads, LOCALE, 0, { reason: "narrative-locked-new" });

    expect(inbox.items).toEqual([expect.objectContaining({
      english: ADDED, live: "机器新", locked: true, where: expect.stringContaining("visual-drifting · notes[1]"),
      accept: expect.objectContaining({ kind: "narrative-approve", target: "机器新" }),
    })]);
  });
});
