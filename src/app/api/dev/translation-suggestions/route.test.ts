import { beforeEach, describe, expect, it, vi } from "vitest";
import { roleSessionFor } from "@/test/routeSession";
import { GET, POST } from "./route";
import { GET as statsGet } from "./stats/route";

const auth = vi.hoisted(() => ({ requireRoleSession: vi.fn() }));
const store = vi.hoisted(() => ({
  acceptSuggestion: vi.fn(),
  countPendingSuggestions: vi.fn(),
  createSuggestion: vi.fn(),
  declineSuggestion: vi.fn(),
  readMySuggestions: vi.fn(),
  readPendingSuggestionIds: vi.fn(),
  readSuggestionQueue: vi.fn(),
  withdrawSuggestion: vi.fn(),
  readProofreaderStats: vi.fn(),
}));
const narrative = vi.hoisted(() => ({ readReviewRows: vi.fn() }));
const changes = vi.hoisted(() => ({ markApprovalChangeSeen: vi.fn() }));
const publish = vi.hoisted(() => ({ publishPublicCache: vi.fn(async () => []) }));
vi.mock("@/lib/auth/requireEditorSession", () => auth);
vi.mock("@server/http/nextRateLimit", () => ({ enforceRateLimit: vi.fn(async () => null) }));
vi.mock("@server/postgres/runtime/backend", () => ({ getDataBackend: () => "postgres", getPostgresClient: vi.fn() }));
vi.mock("@server/data/publicData.reads", () => ({ getPublicDataReadAdapter: () => ({}) }));
vi.mock("@server/translation/suggestionStore", async (original) => ({ ...(await original<typeof import("@server/translation/suggestionStore")>()), ...store }));
vi.mock("@server/translation/narrativeReview", () => narrative);
vi.mock("@server/translation/approvalChanges", () => changes);
vi.mock("@server/next/publishPublicCache", () => publish);

const url = "https://dev.dose.wiki/api/dev/translation-suggestions";
const post = (body: Record<string, unknown>, origin = "https://dev.dose.wiki") =>
  new Request(url, { method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify(body) });
const create = { action: "create", locale: "zh-Hans", kind: "effect", slug: "sample", id: "a".repeat(64), sourceVersion: "b".repeat(64), proposal: "更好的译文", note: "" };
const accept = { action: "accept", locale: "zh-Hans", id: 7 };
const decline = { action: "decline", locale: "zh-Hans", id: 7, reason: "The glossary uses a different term." };
const withdraw = { action: "withdraw", locale: "zh-Hans", id: 7 };

const proofreader = (locales: string[] = ["zh-Hans"]) => roleSessionFor("proofreader", { email: "proofreader@example.com", proofreadLocales: locales });
const translator = (locales: string[] = ["zh-Hans"]) => roleSessionFor("translator", { email: "translator@example.com", glossaryLocales: locales });

beforeEach(() => {
  vi.clearAllMocks();
  store.createSuggestion.mockResolvedValue({ id: 7, status: "pending" });
  store.withdrawSuggestion.mockResolvedValue({ id: 7, status: "withdrawn" });
  store.declineSuggestion.mockResolvedValue({ id: 7, status: "declined" });
  store.acceptSuggestion.mockResolvedValue({ suggestion: { id: 7, status: "accepted" }, entry: { revision: 2 }, kind: "effect", slug: "sample" });
  store.readSuggestionQueue.mockResolvedValue({ pages: [], totalPages: 0, totalSuggestions: 0 });
  store.readMySuggestions.mockResolvedValue([]);
  store.readPendingSuggestionIds.mockResolvedValue({});
  store.readProofreaderStats.mockResolvedValue([]);
  narrative.readReviewRows.mockResolvedValue({ slug: "sample", sourceVersion: "b".repeat(64), rows: [] });
  changes.markApprovalChangeSeen.mockResolvedValue(true);
});

describe("creating a suggestion", () => {
  it("lets a proofreader of the language suggest, as themself", async () => {
    auth.requireRoleSession.mockImplementation(proofreader());
    expect((await POST(post({ ...create, proposer: "someone-else@example.com" }))).status).toBe(200);
    expect(store.createSuggestion).toHaveBeenCalledWith({}, expect.objectContaining({ proposer: "proofreader@example.com", locale: "zh-Hans" }));
  });

  it("lets a contributor who also holds a proofreading language suggest", async () => {
    auth.requireRoleSession.mockImplementation(roleSessionFor("contributor", { email: "contributor@example.com", proofreadLocales: ["zh-Hans"] }));
    expect((await POST(post(create))).status).toBe(200);
    expect(store.createSuggestion).toHaveBeenCalledWith({}, expect.objectContaining({ proposer: "contributor@example.com" }));
  });

  it.each([
    ["a proofreader of another language", proofreader(["ru"])],
    ["a contributor with no proofreading language", roleSessionFor("contributor", { email: "c@example.com" })],
    ["an editor with no proofreading language", roleSessionFor("editor", { email: "e@example.com" })],
    ["a translator of the language, who corrects directly", translator()],
  ])("refuses %s", async (_label, session) => {
    auth.requireRoleSession.mockImplementation(session);
    expect((await POST(post(create))).status).toBe(403);
    expect(store.createSuggestion).not.toHaveBeenCalled();
  });

  it("refuses viewers and signed-out requests before reading the body", async () => {
    auth.requireRoleSession.mockImplementation(roleSessionFor("viewer", { email: "v@example.com", proofreadLocales: ["zh-Hans"] }));
    expect((await POST(post(create))).status).toBe(403);
    auth.requireRoleSession.mockImplementation(roleSessionFor(null));
    expect((await POST(post(create))).status).toBe(401);
    expect(store.createSuggestion).not.toHaveBeenCalled();
  });

  it("refuses cross-origin and malformed requests", async () => {
    auth.requireRoleSession.mockImplementation(proofreader());
    expect((await POST(post(create, "https://evil.example"))).status).toBe(403);
    for (const change of [{ id: "bad" }, { sourceVersion: "old" }, { kind: "unknown" }, { locale: "xx" }, { proposal: 5 }])
      expect((await POST(post({ ...create, ...change }))).status).toBe(400);
    expect(store.createSuggestion).not.toHaveBeenCalled();
  });
});

describe("withdrawing a suggestion", () => {
  it("passes the session account as the only proposer that may withdraw", async () => {
    auth.requireRoleSession.mockImplementation(proofreader(["ru"]));
    expect((await POST(post({ ...withdraw, proposer: "victim@example.com" }))).status).toBe(200);
    expect(store.withdrawSuggestion).toHaveBeenCalledWith({ id: 7, locale: "zh-Hans", proposer: "proofreader@example.com" });
  });

  it("refuses viewers", async () => {
    auth.requireRoleSession.mockImplementation(roleSessionFor("viewer", { email: "proofreader@example.com" }));
    expect((await POST(post(withdraw))).status).toBe(403);
    expect(store.withdrawSuggestion).not.toHaveBeenCalled();
  });
});

describe("accepting and declining", () => {
  it.each([["accept", accept], ["decline", decline]])("lets a translator of the language %s, as themself", async (action, body) => {
    auth.requireRoleSession.mockImplementation(translator());
    expect((await POST(post({ ...body, actor: "attacker@example.com" }))).status).toBe(200);
    const call = action === "accept" ? store.acceptSuggestion.mock.calls[0][1] : store.declineSuggestion.mock.calls[0][0];
    expect(call).toEqual(expect.objectContaining({ actor: "translator@example.com", locale: "zh-Hans", id: 7 }));
  });

  it("lets an admin decide any language", async () => {
    auth.requireRoleSession.mockImplementation(roleSessionFor("admin", { email: "admin@example.com" }));
    expect((await POST(post({ ...accept, locale: "ru" }))).status).toBe(200);
    expect((await POST(post({ ...decline, locale: "ru" }))).status).toBe(200);
  });

  it.each([
    ["the proofreader of the language", proofreader()],
    ["a translator of another language", translator(["ru"])],
    ["an editor", roleSessionFor("editor", { email: "e@example.com", glossaryLocales: ["zh-Hans"] })],
    ["a viewer", roleSessionFor("viewer", { email: "v@example.com" })],
  ])("refuses accept and decline to %s", async (_label, session) => {
    auth.requireRoleSession.mockImplementation(session);
    expect((await POST(post(accept))).status).toBe(403);
    expect((await POST(post(decline))).status).toBe(403);
    expect(store.acceptSuggestion).not.toHaveBeenCalled();
    expect(store.declineSuggestion).not.toHaveBeenCalled();
    expect(publish.publishPublicCache).not.toHaveBeenCalled();
  });

  it("requires a short decline reason", async () => {
    auth.requireRoleSession.mockImplementation(translator());
    for (const reason of ["", "no", "x".repeat(301)]) expect((await POST(post({ ...decline, reason }))).status).toBe(400);
    expect(store.declineSuggestion).not.toHaveBeenCalled();
  });

  it("publishes the page only after an accept", async () => {
    auth.requireRoleSession.mockImplementation(translator());
    await POST(post(decline));
    expect(publish.publishPublicCache).not.toHaveBeenCalled();
    await POST(post(accept));
    expect(publish.publishPublicCache).toHaveBeenCalledWith({ targets: [{ kind: "record-translation", recordKind: "effect", slug: "sample", locale: "zh-Hans" }], source: "manual" });
  });
});

describe("reads", () => {
  it("shows the queue only to translators of the language and admins", async () => {
    auth.requireRoleSession.mockImplementation(proofreader());
    expect((await GET(new Request(`${url}?view=queue&locale=zh-Hans`))).status).toBe(403);
    auth.requireRoleSession.mockImplementation(translator(["ru"]));
    expect((await GET(new Request(`${url}?view=queue&locale=zh-Hans`))).status).toBe(403);
    expect(store.readSuggestionQueue).not.toHaveBeenCalled();
    auth.requireRoleSession.mockImplementation(translator());
    expect((await GET(new Request(`${url}?view=queue&locale=zh-Hans`))).status).toBe(200);
  });

  it("opens a page for a proofreader of its language only", async () => {
    auth.requireRoleSession.mockImplementation(proofreader());
    expect((await GET(new Request(`${url}?view=page&locale=zh-Hans&kind=effect&slug=sample`))).status).toBe(200);
    expect((await GET(new Request(`${url}?view=page&locale=ru&kind=effect&slug=sample`))).status).toBe(403);
    expect(narrative.readReviewRows).toHaveBeenCalledTimes(1);
  });

  it("lists only the session account's own suggestions", async () => {
    auth.requireRoleSession.mockImplementation(proofreader());
    expect((await GET(new Request(`${url}?view=mine&proposer=victim@example.com`))).status).toBe(200);
    expect(store.readMySuggestions).toHaveBeenCalledWith("proofreader@example.com", undefined);
  });

  it("keeps proofreading records for admins", async () => {
    for (const session of [proofreader(), translator()]) {
      auth.requireRoleSession.mockImplementation(session);
      expect((await statsGet(new Request(`${url}/stats?email=proofreader@example.com`))).status).toBe(403);
    }
    expect(store.readProofreaderStats).not.toHaveBeenCalled();
    auth.requireRoleSession.mockImplementation(roleSessionFor("admin", { email: "admin@example.com" }));
    expect((await statsGet(new Request(`${url}/stats?email=proofreader@example.com`))).status).toBe(200);
  });
});

describe("approval change notes", () => {
  it("closes a note only for a translator of the language, as themself", async () => {
    auth.requireRoleSession.mockImplementation(proofreader());
    expect((await POST(post({ action: "approval-change-seen", locale: "zh-Hans", id: 3 }))).status).toBe(403);
    auth.requireRoleSession.mockImplementation(translator());
    expect((await POST(post({ action: "approval-change-seen", locale: "zh-Hans", id: 3 }))).status).toBe(200);
    expect(changes.markApprovalChangeSeen).toHaveBeenCalledWith({ id: 3, locale: "zh-Hans", viewer: "translator@example.com" });
  });
});
