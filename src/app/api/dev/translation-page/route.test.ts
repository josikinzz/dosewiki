import { beforeEach, describe, expect, it, vi } from "vitest";
import { roleSessionFor } from "@/test/routeSession";
import { TranslationReviewConflictError } from "@server/translation/reviewStore";
import { POST } from "./route";

const auth = vi.hoisted(() => ({ requireRoleSession: vi.fn() }));
const pages = vi.hoisted(() => ({ approveAndLockPage: vi.fn(), unlockPage: vi.fn() }));
vi.mock("@/lib/auth/requireEditorSession", () => auth);
vi.mock("@server/http/nextRateLimit", () => ({ enforceRateLimit: vi.fn(async () => null) }));
vi.mock("@server/postgres/runtime/backend", () => ({ getDataBackend: () => "postgres", getPostgresClient: vi.fn() }));
vi.mock("@server/data/publicData.reads", () => ({ getPublicDataReadAdapter: () => ({}) }));
vi.mock("@server/translation/narrativeReview", () => pages);
vi.mock("@server/next/publishPublicCache", () => ({ publishPublicCache: vi.fn(async () => []) }));

const url = "https://dev.dose.wiki/api/dev/translation-page";
const approve = { locale: "zh-Hans", kind: "effect", slug: "sample", action: "approve-lock", sourceVersion: "a".repeat(64), pageVersion: "b".repeat(64), expectedPageRevision: 0, reason: "Approved the page as shown." };
const unlock = { locale: "zh-Hans", kind: "effect", slug: "sample", action: "unlock", expectedPageRevision: 1, reason: "Unlocked." };
const post = (body: Record<string, unknown>, origin = "https://dev.dose.wiki") =>
  new Request(url, { method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify(body) });
const translator = (locales: string[]) => roleSessionFor("translator", { email: "translator@example.com", glossaryLocales: locales });
const lock = { locale: "zh-Hans", kind: "effect", slug: "sample", revision: 1, locked: true, lockedAt: 1, lockedBy: "translator@example.com", updatedAt: 1 };

beforeEach(() => {
  vi.clearAllMocks();
  auth.requireRoleSession.mockImplementation(translator(["zh-Hans"]));
  pages.approveAndLockPage.mockResolvedValue({ approved: 3, lock });
  pages.unlockPage.mockResolvedValue({ ...lock, revision: 2, locked: false });
});

describe("page approve, lock and unlock", () => {
  it.each([["approve-lock", approve], ["unlock", unlock]])("lets a translator of the language %s the page and records the session actor", async (_action, body) => {
    const response = await POST(post({ ...body, actor: "attacker@example.com" }));
    expect(response.status).toBe(200);
    const call = body.action === "unlock" ? pages.unlockPage.mock.calls[0][1] : pages.approveAndLockPage.mock.calls[0][1];
    expect(call).toEqual(expect.objectContaining({ actor: "translator@example.com", locale: "zh-Hans", kind: "effect", slug: "sample" }));
  });

  it.each([["approve-lock", approve], ["unlock", unlock]])("refuses %s to a translator of another language", async (_action, body) => {
    auth.requireRoleSession.mockImplementation(translator(["ru"]));
    expect((await POST(post(body))).status).toBe(403);
    expect(pages.approveAndLockPage).not.toHaveBeenCalled();
    expect(pages.unlockPage).not.toHaveBeenCalled();
  });

  it.each([["editor"], ["contributor"], ["viewer"]] as const)("refuses page actions to the %s role", async (role) => {
    auth.requireRoleSession.mockImplementation(roleSessionFor(role, { email: "someone@example.com", glossaryLocales: ["zh-Hans"] }));
    expect((await POST(post(approve))).status).toBe(403);
    expect((await POST(post(unlock))).status).toBe(403);
    expect(pages.approveAndLockPage).not.toHaveBeenCalled();
    expect(pages.unlockPage).not.toHaveBeenCalled();
  });

  it("refuses approve, lock and unlock to a proofreader of the language", async () => {
    auth.requireRoleSession.mockImplementation(roleSessionFor("contributor", { email: "proofreader@example.com", proofreadLocales: ["zh-Hans"] }));
    expect((await POST(post(approve))).status).toBe(403);
    expect((await POST(post(unlock))).status).toBe(403);
    expect(pages.approveAndLockPage).not.toHaveBeenCalled();
    expect(pages.unlockPage).not.toHaveBeenCalled();
  });

  it("lets an admin lock and unlock any language", async () => {
    auth.requireRoleSession.mockImplementation(roleSessionFor("admin", { email: "admin@example.com" }));
    expect((await POST(post({ ...approve, locale: "ru" }))).status).toBe(200);
    expect((await POST(post({ ...unlock, locale: "ru" }))).status).toBe(200);
  });

  it("rejects cross-origin requests and missing revisions before any write", async () => {
    expect((await POST(post(approve, "https://evil.example"))).status).toBe(403);
    for (const change of [{ pageVersion: "stale" }, { sourceVersion: undefined }, { expectedPageRevision: -1 }, { kind: "unknown" }, { action: "approve" }, { reason: "" }])
      expect((await POST(post({ ...approve, ...change }))).status).toBe(400);
    expect(pages.approveAndLockPage).not.toHaveBeenCalled();
  });

  it("answers a stale page approval with a conflict", async () => {
    pages.approveAndLockPage.mockRejectedValue(new TranslationReviewConflictError());
    const response = await POST(post(approve));
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("TRANSLATION_REVIEW_CONFLICT");
  });
});
