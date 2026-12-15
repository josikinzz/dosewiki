import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./fields/route";
import { POST } from "./route";
import type { SuggestionSource } from "@/features/article/suggestions/suggestion";
import type { ArticleFeedbackRow } from "@/features/article/feedback/articleFeedback";

const mocks = vi.hoisted(() => ({
  read: vi.fn(), translate: vi.fn(), limited: vi.fn(), effectIndex: vi.fn(),
  create: vi.fn(async (_ref: unknown, { feedback }: { feedback: ArticleFeedbackRow }) => feedback),
}));
vi.mock("server-only", () => ({}));
vi.mock("@server/data/publicData.substances", () => ({ getPublicSubstanceBySlug: mocks.read }));
vi.mock("@server/public-api/translations", () => ({ getPublicApiLocalizedSubstance: mocks.translate }));
vi.mock("@server/http/nextRateLimit", () => ({ enforceRateLimit: mocks.limited, getClientIp: () => undefined }));
vi.mock("@/config/siteFlavor", () => ({ isEffectIndex: mocks.effectIndex }));
vi.mock("@server/data/serverWriteCapability", () => ({
  getPublicIntakeWriteCapability: () => ({ apiKey: "fixture", client: { mutationAsService: mocks.create } }),
}));

const article = {
  title: "Example", summary: "Published text.", publicRevision: "a".repeat(64),
  editorial_review: { notes: "internal" }, priority: "normal", references: [],
  identification: { alternative_names: ["One", "Two"] },
  interactions: { caution: ["Combination"] },
};
const endpoint = "https://dose.wiki/api/article-feedback";
const fields = (locale = "en") => GET(new Request(endpoint + "/fields?slug=example&locale=" + locale));
const post = (payload: unknown) => POST(new Request(endpoint, { method: "POST", body: JSON.stringify(payload) }));
const submit = (source: SuggestionSource, changes: unknown[], extra = {}) => post({
  substance_slug: source.slug,
  edit: { revision: source.revision, locale: source.locale, changes, note: "Check wording" },
  ...extra,
});
const change = { path: "summary", next: "Proposed text." };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.read.mockResolvedValue(article);
  mocks.effectIndex.mockReturnValue(false);
});
afterEach(() => { vi.restoreAllMocks(); });

describe("reader edit intake", () => {
  it("projects only published fields and creates private feedback using the server's original", async () => {
    const response = await fields();
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const source: SuggestionSource = await response.json();
    expect(JSON.stringify(source)).not.toContain("internal");
    expect(source.fields).toContainEqual(expect.objectContaining({ path: "identification.alternative_names", text: "One, Two" }));
    const result = await submit(source, [change], {
      substance_title: "Forged", details: "Fake baseline", website: "trap", source_url: "https://example.org",
    });
    expect(result.status).toBe(202);
    expect(await result.json()).toEqual({ ok: true, id: expect.any(String), status: "received" });
    expect(mocks.create).toHaveBeenCalledOnce();
    const row = mocks.create.mock.calls[0][1].feedback;
    expect(row).toMatchObject({ substance_title: "Example", category: "inaccurate", honeypot_triggered: true });
    expect(row.details).toContain('Original: "Published text."');
    expect(row.details).toContain('Suggested: "Proposed text."');
    expect(row.details).toContain("Check wording");
    expect(row.details).toContain(source.revision);
  });

  it("preserves one-sided ranges and reference identities in a combined suggestion", async () => {
    const range = { min: null, max: 2, unit: "hours" };
    mocks.read.mockResolvedValue({
      ...article, duration: { routes: [{ route: "oral", stages: { peak: range } }] },
      references: [{ id: "source-a", title: "Source title", url: "https://example.org" }],
    });
    const source: SuggestionSource = await (await fields()).json();
    const path = "duration.routes[0].stages.peak";
    expect(source.fields).toContainEqual(expect.objectContaining({ path, range, text: "<2 hours" }));
    expect(source.fields).toContainEqual(expect.objectContaining({ path: "references[0].title", referenceId: "source-a" }));
    const result = await submit(source, [
      change, { path, next: "1-2 hours" }, { path: "references[0].title", next: "Revised title" },
    ]);
    expect(result.status).toBe(202);
    expect(mocks.create).toHaveBeenCalledOnce();
    const row = mocks.create.mock.calls[0][1].feedback;
    expect(row.importance).toBe("high");
    expect(row.details).toContain('Original: "<2 hours"');
    expect(row.details).toContain('Suggested: "Revised title"');
  });

  it("accepts an explicit removal of a published range for private review", async () => {
    mocks.read.mockResolvedValue({ ...article, duration: { routes: [
      { route: "example", stages: { peak: { min: 1, max: 2, unit: "hours" } } },
    ] } });
    const source = await (await fields()).json();
    expect((await submit(source, [{ path: "duration.routes[0].stages.peak", next: "" }])).status).toBe(202);
    const row = mocks.create.mock.calls[0][1].feedback;
    expect(row.importance).toBe("high");
    expect(row.details).toContain('Original: "1-2 hours"');
    expect(row.details).toContain('Suggested: ""');
  });

  it("accepts an introduction for an untitled published stub", async () => {
    mocks.read.mockResolvedValue({ title: "", summary: "", references: [] });
    const source: SuggestionSource = await (await fields()).json();
    expect(source.title).toBe("example");
    expect((await submit(source, [change])).status).toBe(202);
    expect(mocks.create.mock.calls[0][1].feedback.substance_title).toBe("example");
  });

  it("uses the selected edition and flags safety-related suggestions", async () => {
    mocks.translate.mockResolvedValue({ record: { ...article, summary: "Texto publicado." } });
    const source: SuggestionSource = await (await fields("es")).json();
    expect(mocks.translate).toHaveBeenCalledWith("example", "es");
    const safety = source.fields.find((field) => field.text === "Combination")!;
    expect((await submit(source, [change, { path: safety.path, next: "A correction" }])).status).toBe(202);
    const row = mocks.create.mock.calls[0][1].feedback;
    expect(row.details).toContain("Suggested edit · es · Summary, Interactions");
    expect(row.details).toContain("Texto publicado.");
    expect(row.importance).toBe("high");
  });

  it("rejects stale sources, injected paths, duplicates, unchanged text and oversized changes", async () => {
    const source = await (await fields()).json();
    for (const changes of [
      [], [change, change], [{ ...change, path: "editorial_review.notes" }],
      [{ ...change, path: "__proto__" }], [{ ...change, text: "Forged" }],
      [{ ...change, next: " Published text. " }], [{ ...change, next: "x".repeat(4001) }],
    ]) {
      expect((await submit(source, changes)).status).toBe(400);
    }
    expect((await submit(source, [{ ...change, next: "x".repeat(32768) }])).status).toBe(413);
    mocks.read.mockResolvedValue({ ...article, publicRevision: "b".repeat(64) });
    expect((await submit(source, [change])).status).toBe(409);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("respects rate limits, read failures, unknown editions and the Effect Index boundary", async () => {
    mocks.limited.mockResolvedValueOnce(new Response(null, { status: 429 }));
    expect((await post({})).status).toBe(429);
    expect((await fields("not-a-locale")).status).toBe(404);
    mocks.read.mockResolvedValueOnce(null);
    expect((await fields()).status).toBe(404);
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.read.mockRejectedValueOnce(new Error("offline"));
    expect((await fields()).status).toBe(503);
    mocks.effectIndex.mockReturnValue(true);
    expect((await fields()).status).toBe(404);
    expect((await post({ edit: {} })).status).toBe(404);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("keeps the plain feedback form working without a second article read", async () => {
    expect((await post({
      substance_slug: "example", substance_title: "Example", category: "other", importance: "low", details: "Reader note",
    })).status).toBe(202);
    expect(mocks.create.mock.calls[0][1].feedback.details).toBe("Reader note");
    expect(mocks.read).not.toHaveBeenCalled();
  });
});
