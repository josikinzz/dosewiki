import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { migratedPGlite, routeTransportToPGlite } from "../../src/test/pglite";
import { segmentHash } from "../../scripts/translation/segment-manifest.mjs";
import { localizeRecord } from "./liveTranslation";
import { approveAndLockPage, readNarrativeReview, writeNarrativeReview } from "./narrativeReview";
import { readOpenApprovalChanges } from "./approvalChanges";
import { writeTranslations } from "./segmentStore";
import { acceptSuggestion, createSuggestion, declineSuggestion, readSuggestionQueue, SuggestionError, withdrawSuggestion } from "./suggestionStore";
import { getPublicCommunityTranslationCredits as readCommunityTranslationCredits } from "./reviewerCredits";
import { clearTranslationCredit, writeTranslationCredit } from "./translationCredit";

vi.setConfig({ testTimeout: 60_000 });
const transport = vi.hoisted(() => ({ sql: vi.fn(), sqlTransaction: vi.fn() }));
vi.mock("@server/postgres/runtime/backend", () => ({ getDataBackend: () => "postgres", getPostgresClient: () => transport }));
vi.mock("../data/publicData.cache", async (original) => ({ ...(await original<object>()), publicDataCache: <T>(read: T) => read }));

const LOCALE = "zh-Hans";
const NAME = "Visual drifting";
const SUMMARY = "Surfaces appear to warp and flow while the effect lasts.";
const DETAIL = "It is most visible on textured surfaces such as carpets.";
const MACHINE: Record<string, string> = { [NAME]: "视觉漂移", [SUMMARY]: "表面在效果持续期间似乎扭曲流动。", [DETAIL]: "在地毯等有纹理的表面上最明显。" };
const PROPOSAL = "效果持续期间，物体表面看起来会扭曲、流动。";
const TRANSLATOR_WORDING = "效果持续时，表面看上去在扭曲和流动。";

const PROOFREADER = "proofreader@example.test";
const TRANSLATOR = "translator@example.test";
const OTHER_TRANSLATOR = "second-translator@example.test";

const published = { slug: "visual-drifting", name: NAME, summary: SUMMARY, detail: DETAIL };
const reads = {
  getPublicSubstanceBySlug: async () => null,
  getPublicSubstanceSlugs: async () => [],
  getPublicEffectBySlug: async (slug: string) => (slug === published.slug ? published : null),
  getPublicEffects: async () => [{ slug: published.slug }],
  getPublicTripReportRecords: async () => [],
  getPublishedEffectIndexArticles: async () => [],
  getPublicReplications: async () => [],
  getPublicContributorProfiles: async () => [],
} as unknown as PublicDataReadAdapter;

const readerSummary = async () => (await localizeRecord(published, LOCALE, "effect")).record.summary;

async function rowFor(field: string) {
  const review = await readNarrativeReview(reads, LOCALE, "effect", published.slug);
  return { review, row: review.rows.find((candidate) => candidate.field === field)! };
}

async function suggest(proposal = PROPOSAL, field = "summary") {
  const { review, row } = await rowFor(field);
  return createSuggestion(reads, { locale: LOCALE, kind: "effect", slug: published.slug, id: row.id, sourceVersion: review.sourceVersion, proposal, note: null, proposer: PROOFREADER });
}

async function correct(actor: string, field: string, target: string) {
  const { review, row } = await rowFor(field);
  const base = { locale: LOCALE, kind: "effect" as const, slug: published.slug, id: row.id, sourceVersion: review.sourceVersion, actor, reason: "Clearer wording" };
  await writeNarrativeReview(reads, { ...base, action: "save", expectedRevision: row.revision, target });
  await writeNarrativeReview(reads, { ...base, action: "approve", expectedRevision: row.revision + 1 });
}

let db: PGlite;
beforeAll(async () => {
  db = await migratedPGlite();
  routeTransportToPGlite(transport, db);
}, 180_000);
beforeEach(async () => {
  vi.stubEnv("DATA_WRITES_FROZEN", "0");
  await db.exec('TRUNCATE "translationGlossary", "translationReviewEntries", "translationReviewHistory", "translationSegments", "translationPageReviews", "translationPageReviewHistory", "translationSuggestions", "translationApprovalChanges", "translationCreditNames", "memberships" CASCADE');
  await db.exec(`INSERT INTO "memberships" ("_id", "_creationTime", "email", "role", "glossaryLocales", "proofreadLocales", "createdAt", "updatedAt") VALUES
    ('member-translator', 1, '${TRANSLATOR}', 'translator', '["zh-Hans"]', NULL, 'now', 'now'),
    ('member-second', 1, '${OTHER_TRANSLATOR}', 'translator', '["zh-Hans"]', NULL, 'now', 'now'),
    ('member-proofreader', 1, '${PROOFREADER}', 'proofreader', NULL, '["zh-Hans"]', 'now', 'now')`);
  await writeTranslations(Object.entries(MACHINE).map(([source, target]) => ({ locale: LOCALE, hash: segmentHash(source), source, target, model: "test-model", prompt_version: "test" })));
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => { await db?.close(); });

describe("a suggestion is a draft until a translator accepts it", () => {
  it("never changes reader text when created, declined or withdrawn, and does once accepted", async () => {
    const declined = await suggest();
    expect(await readerSummary()).toBe(MACHINE[SUMMARY]);
    await declineSuggestion({ id: declined.id, locale: LOCALE, actor: TRANSLATOR, reason: "Keeps the glossary term." });
    expect(await readerSummary()).toBe(MACHINE[SUMMARY]);

    const withdrawn = await suggest();
    await withdrawSuggestion({ id: withdrawn.id, locale: LOCALE, proposer: PROOFREADER });
    expect(await readerSummary()).toBe(MACHINE[SUMMARY]);
    expect((await db.query('SELECT count(*)::int AS n FROM "translationReviewEntries"')).rows).toEqual([{ n: 0 }]);

    const accepted = await suggest();
    expect(await readerSummary()).toBe(MACHINE[SUMMARY]);
    const result = await acceptSuggestion(reads, { id: accepted.id, locale: LOCALE, actor: TRANSLATOR, reason: "Accepted a proofreading suggestion" });
    expect(result.suggestion.status).toBe("accepted");
    expect(await readerSummary()).toBe(PROPOSAL);
    const history = (await db.query<{ action: string; actor: string }>('SELECT "action", "actor" FROM "translationReviewHistory" ORDER BY "revision"')).rows;
    expect(history).toEqual([{ action: "save", actor: TRANSLATOR }, { action: "approve", actor: TRANSLATOR }]);
  });

  it("refuses a decision on a suggestion of another language and a withdrawal by anyone but the proposer", async () => {
    const pending = await suggest();
    await expect(acceptSuggestion(reads, { id: pending.id, locale: "ru", actor: TRANSLATOR, reason: "x" })).rejects.toMatchObject({ code: "SUGGESTION_UNKNOWN" });
    await expect(declineSuggestion({ id: pending.id, locale: "ru", actor: TRANSLATOR, reason: "Wrong language." })).rejects.toMatchObject({ code: "SUGGESTION_UNKNOWN" });
    await expect(withdrawSuggestion({ id: pending.id, locale: LOCALE, proposer: TRANSLATOR })).rejects.toMatchObject({ code: "SUGGESTION_UNKNOWN" });
    expect(await readerSummary()).toBe(MACHINE[SUMMARY]);
  });

  it("refuses a second pending suggestion for the same paragraph by the same proofreader", async () => {
    await suggest();
    await expect(suggest("另一种说法：表面在扭曲流动。")).rejects.toMatchObject({ code: "SUGGESTION_DUPLICATE" });
  });
});

describe("translators never see a proposer's sign-in identity", () => {
  it("labels the proposer by credit name or as a proofreader in create, queue, accept and decline results", async () => {
    const anonymous = await suggest();
    expect(anonymous.proposer).toBe("a proofreader");
    const declined = await declineSuggestion({ id: anonymous.id, locale: LOCALE, actor: TRANSLATOR, reason: "Keeps the glossary term." });
    expect(declined.proposer).toBe("a proofreader");

    await writeTranslationCredit(PROOFREADER, "Lin");
    const named = await suggest();
    const queue = await readSuggestionQueue(reads, LOCALE);
    expect(queue.pages[0].suggestions.map((entry) => entry.proposer)).toEqual(["Lin"]);
    const accepted = await acceptSuggestion(reads, { id: named.id, locale: LOCALE, actor: TRANSLATOR, reason: "x" });
    expect(accepted.suggestion.proposer).toBe("Lin");
    for (const payload of [anonymous, declined, named, queue, accepted.suggestion]) expect(JSON.stringify(payload)).not.toMatch(/@|proofreader@/);
  });
});

describe("accept re-checks the paragraph", () => {
  it("makes the translator re-confirm when the current wording changed since the suggestion, and records the earlier approver", async () => {
    const pending = await suggest();
    await correct(OTHER_TRANSLATOR, "summary", TRANSLATOR_WORDING);

    const stale = await acceptSuggestion(reads, { id: pending.id, locale: LOCALE, actor: TRANSLATOR, reason: "x" }).catch((error: unknown) => error);
    expect(stale).toBeInstanceOf(SuggestionError);
    expect(stale).toMatchObject({ code: "SUGGESTION_STALE", status: 409 });
    const current = (stale as SuggestionError).payload.current as { shown: string; version: string };
    expect(current.shown).toBe(TRANSLATOR_WORDING);
    expect(await readerSummary()).toBe(TRANSLATOR_WORDING);

    const queue = await readSuggestionQueue(reads, LOCALE);
    expect(queue.pages[0].suggestions[0]).toMatchObject({ changed: true, current: { shown: TRANSLATOR_WORDING, version: current.version } });

    await expect(acceptSuggestion(reads, { id: pending.id, locale: LOCALE, actor: TRANSLATOR, reason: "x", confirmedVersion: "0".repeat(64) })).rejects.toMatchObject({ code: "SUGGESTION_STALE" });
    const edited = `${PROPOSAL.slice(0, -1)}，像在呼吸一样。`;
    const result = await acceptSuggestion(reads, { id: pending.id, locale: LOCALE, actor: TRANSLATOR, reason: "x", confirmedVersion: current.version, target: edited });
    expect(result.suggestion).toMatchObject({ status: "edited", acceptedTarget: edited });
    expect(await readerSummary()).toBe(edited);

    const changes = await readOpenApprovalChanges(LOCALE, OTHER_TRANSLATOR);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ earlierTarget: TRANSLATOR_WORDING, nextTarget: edited, actor: TRANSLATOR, earlierApprover: OTHER_TRANSLATOR });
    expect(await readOpenApprovalChanges(LOCALE, TRANSLATOR)).toEqual([]);
  });

  it("refuses a suggestion that drops a number the English has", async () => {
    const withNumber = { ...published, summary: "It lasts 2 to 4 hours." };
    const numberReads = { ...reads, getPublicEffectBySlug: async () => withNumber } as unknown as PublicDataReadAdapter;
    const numbered = await readNarrativeReview(numberReads, LOCALE, "effect", published.slug);
    const target = numbered.rows.find((candidate) => candidate.field === "summary")!;
    await expect(createSuggestion(numberReads, { locale: LOCALE, kind: "effect", slug: published.slug, id: target.id, sourceVersion: numbered.sourceVersion, proposal: "持续数小时。", note: null, proposer: PROOFREADER }))
      .rejects.toMatchObject({ code: "SUGGESTION_FAILS_CHECKS" });
    expect((await db.query('SELECT count(*)::int AS n FROM "translationSuggestions"')).rows).toEqual([{ n: 0 }]);
  });

  it("refuses an impossible or mismatched date in a suggestion and in an accept or edit-then-accept", async () => {
    const english = "It was first described on 12 March 1998.";
    const dated = { ...published, summary: english };
    const datedReads = { ...reads, getPublicEffectBySlug: async () => dated } as unknown as PublicDataReadAdapter;
    await writeTranslations([{ locale: LOCALE, hash: segmentHash(english), source: english, target: "它于1998年3月12日首次被描述。", model: "test-model", prompt_version: "test" }]);
    const review = await readNarrativeReview(datedReads, LOCALE, "effect", published.slug);
    const row = review.rows.find((candidate) => candidate.field === "summary")!;
    const propose = (proposal: string) => createSuggestion(datedReads, { locale: LOCALE, kind: "effect", slug: published.slug, id: row.id, sourceVersion: review.sourceVersion, proposal, note: null, proposer: PROOFREADER });

    await expect(propose("它于1998年2月30日首次被描述。")).rejects.toMatchObject({ code: "SUGGESTION_FAILS_CHECKS", message: expect.stringContaining('"1998年2月30日" is not a real date') });
    await expect(propose("它于1998年12月3日首次被描述。")).rejects.toMatchObject({ code: "SUGGESTION_FAILS_CHECKS", message: expect.stringContaining('"1998年12月3日" does not match a date in the English') });

    const pending = await propose("它在1998年3月12日首次被描述。");
    await db.query(`UPDATE "translationSuggestions" SET "proposal" = '它在1998年12月3日首次被描述。' WHERE "id" = $1`, [pending.id]);
    await expect(acceptSuggestion(datedReads, { id: pending.id, locale: LOCALE, actor: TRANSLATOR, reason: "x" })).rejects.toMatchObject({ code: "SUGGESTION_FAILS_CHECKS" });
    await expect(acceptSuggestion(datedReads, { id: pending.id, locale: LOCALE, actor: TRANSLATOR, reason: "x", target: "它在1998年2月30日首次被描述。" }))
      .rejects.toMatchObject({ code: "SUGGESTION_FAILS_CHECKS", message: expect.stringContaining("is not a real date") });
    expect((await localizeRecord(dated, LOCALE, "effect")).record.summary).toBe("它于1998年3月12日首次被描述。");
    expect((await db.query('SELECT "status" FROM "translationSuggestions" WHERE "id" = $1', [pending.id])).rows).toEqual([{ status: "pending" }]);
  });
});

describe("opt-in credit", () => {
  it("names an opted-in reviewer on a fully reviewed page and in the language's contributors, and drops the name when credit is turned off", async () => {
    const review = await readNarrativeReview(reads, LOCALE, "effect", published.slug);
    await approveAndLockPage(reads, {
      locale: LOCALE, kind: "effect", slug: published.slug, sourceVersion: review.sourceVersion, pageVersion: review.page.version,
      expectedPageRevision: review.page.lock.revision, actor: TRANSLATOR, reason: "Approved the page as shown.",
    });
    const reviewed = await localizeRecord(published, LOCALE, "effect");
    expect(reviewed.review.reviewed).toBe(reviewed.review.total);
    expect(reviewed.review.reviewers).toBeUndefined();
    expect(await readCommunityTranslationCredits(LOCALE)).toEqual([]);

    await writeTranslationCredit(TRANSLATOR, "Mei");
    expect((await localizeRecord(published, LOCALE, "effect")).review.reviewers).toEqual(["Mei"]);
    expect(await readCommunityTranslationCredits(LOCALE)).toEqual(["Mei"]);
    expect(await readCommunityTranslationCredits("ru")).toEqual([]);

    await writeTranslationCredit(TRANSLATOR, null);
    expect((await localizeRecord(published, LOCALE, "effect")).review.reviewers).toBeUndefined();
    expect(await readCommunityTranslationCredits(LOCALE)).toEqual([]);

    await writeTranslationCredit(TRANSLATOR, "Mei");
    expect(await clearTranslationCredit(TRANSLATOR)).toBe(true);
    expect((await localizeRecord(published, LOCALE, "effect")).review.reviewers).toBeUndefined();
  });

  it("keeps the credit table free of sign-in identity and refuses a lookalike of a name in use", async () => {
    await writeTranslationCredit(TRANSLATOR, "Mei Lin");
    const stored = JSON.stringify((await db.query('SELECT * FROM "translationCreditNames"')).rows);
    expect(stored).not.toContain("@");
    expect(stored).toContain("member-translator");
    await expect(writeTranslationCredit(PROOFREADER, "MEI  L1N")).rejects.toMatchObject({ status: 409, code: "TRANSLATION_CREDIT_TAKEN" });
    await expect(writeTranslationCredit(PROOFREADER, "dose.wiki team")).rejects.toMatchObject({ status: 400 });
  });

  it("renders approved text without names when the credit table cannot be read", async () => {
    await correct(TRANSLATOR, "summary", TRANSLATOR_WORDING);
    await writeTranslationCredit(TRANSLATOR, "Mei");
    await db.exec('ALTER TABLE "translationCreditNames" RENAME TO "translationCreditNamesHidden"');
    try {
      const page = await localizeRecord(published, LOCALE, "effect");
      expect(page.record.summary).toBe(TRANSLATOR_WORDING);
      expect(page.review.reviewers).toBeUndefined();
      expect(await readCommunityTranslationCredits(LOCALE)).toEqual([]);
    } finally {
      await db.exec('ALTER TABLE "translationCreditNamesHidden" RENAME TO "translationCreditNames"');
    }
  });

  it("credits an opted-in proofreader for the language once a suggestion is accepted", async () => {
    await writeTranslationCredit(PROOFREADER, "Lin");
    expect(await readCommunityTranslationCredits(LOCALE)).toEqual([]);
    const pending = await suggest();
    await acceptSuggestion(reads, { id: pending.id, locale: LOCALE, actor: TRANSLATOR, reason: "x" });
    expect(await readCommunityTranslationCredits(LOCALE)).toEqual(["Lin"]);
  });
});
