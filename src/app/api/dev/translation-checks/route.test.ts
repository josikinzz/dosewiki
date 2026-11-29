import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { roleSessionFor } from "@/test/routeSession";
import { TranslationReviewError } from "@server/translation/reviewStore";
import { POST } from "./route";

const auth = vi.hoisted(() => ({ requireRoleSession: vi.fn() }));
const checks = vi.hoisted(() => ({
  queueCheckRun: vi.fn(),
  cancelCheckRun: vi.fn(),
  dismissFindings: vi.fn(),
  estimateModelCheck: vi.fn(),
  planModelCheck: vi.fn(),
  loadCheckRules: vi.fn(),
  planApply: vi.fn(),
  applyFindings: vi.fn(),
  readCheckFindings: vi.fn(),
  readCheckRuns: vi.fn(),
}));
vi.mock("@/lib/auth/requireEditorSession", () => auth);
vi.mock("@server/http/nextRateLimit", () => ({ enforceRateLimit: vi.fn(async () => null) }));
vi.mock("@server/postgres/runtime/backend", () => ({ getDataBackend: () => "postgres", getPostgresClient: vi.fn() }));
vi.mock("@server/data/publicData.reads", () => ({ getPublicDataReadAdapter: () => ({}) }));
vi.mock("@server/translation/consistencyChecks", () => checks);
const balance = vi.hoisted(() => ({ readProviderBalance: vi.fn() }));
vi.mock("@server/translation/providerBalance", async (original) => ({ ...(await original<object>()), ...balance }));
const funded = (availableUsd: number | null) => ({ availableUsd, limitedBy: availableUsd === null ? null : "account credits", readings: [], unavailable: [] });

const url = "https://dev.dose.wiki/api/dev/translation-checks";
const KEY = "a".repeat(40);
const start = { locale: "zh-Hans", action: "start-mechanical", scope: { kind: "all" } };
const startModel = { locale: "zh-Hans", action: "start-model", scope: { kind: "kind", recordKind: "effect" }, confirm: "b".repeat(16) };
const apply = { locale: "zh-Hans", action: "apply", keys: [KEY], confirm: "c".repeat(16) };
const dismiss = { locale: "zh-Hans", action: "dismiss", keys: [KEY], note: "Fine here" };
const post = (body: Record<string, unknown>, origin = "https://dev.dose.wiki") =>
  new Request(url, { method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify(body) });
const translator = (locales: string[]) => roleSessionFor("translator", { email: "translator@example.com", glossaryLocales: locales });
const mutations = () => [checks.queueCheckRun, checks.applyFindings, checks.dismissFindings, checks.cancelCheckRun];

beforeEach(() => {
  vi.clearAllMocks();
  auth.requireRoleSession.mockImplementation(translator(["zh-Hans"]));
  checks.queueCheckRun.mockResolvedValue({ id: "run" });
  checks.planModelCheck.mockResolvedValue({ digest: "b".repeat(16), paragraphs: 3, usd: 0.4, pageList: [{ kind: "effect", slug: "a" }], cursor: null });
  vi.stubEnv("OPENROUTER_API_KEY", "test-key");
  balance.readProviderBalance.mockResolvedValue(funded(10));
  checks.applyFindings.mockResolvedValue({ runId: "run", applied: 1, paragraphs: 1, pages: 1, refused: [] });
  checks.dismissFindings.mockResolvedValue(1);
});

afterEach(() => vi.unstubAllEnvs());

describe("consistency check actions", () => {
  it.each([["start a check", start], ["start a model check", startModel], ["apply", apply], ["dismiss", dismiss]])(
    "lets a translator of the language %s and records the session actor",
    async (_name, body) => {
      const response = await POST(post({ ...body, actor: "attacker@example.com" }));
      expect(response.status).toBe(200);
      if (body.action === "start-mechanical" || body.action === "start-model")
        expect(checks.queueCheckRun).toHaveBeenCalledWith(expect.objectContaining({ actor: "translator@example.com", locale: "zh-Hans" }));
      if (body.action === "start-model")
        expect(checks.queueCheckRun).toHaveBeenCalledWith(expect.objectContaining({ model: expect.objectContaining({ pageList: [{ kind: "effect", slug: "a" }] }) }));
      if (body.action === "apply") expect(checks.applyFindings.mock.calls[0][4]).toBe("translator@example.com");
      if (body.action === "dismiss") expect(checks.dismissFindings.mock.calls[0][2]).toBe("translator@example.com");
    },
  );

  it.each([["start a check", start], ["apply", apply], ["dismiss", dismiss]])("refuses a translator of another language to %s", async (_name, body) => {
    auth.requireRoleSession.mockImplementation(translator(["ru"]));
    expect((await POST(post(body))).status).toBe(403);
    for (const mutation of mutations()) expect(mutation).not.toHaveBeenCalled();
  });

  it.each([["editor"], ["contributor"], ["viewer"]] as const)("refuses every action to the %s role", async (role) => {
    auth.requireRoleSession.mockImplementation(roleSessionFor(role, { email: "someone@example.com", glossaryLocales: ["zh-Hans"] }));
    for (const body of [start, startModel, apply, dismiss]) expect((await POST(post(body))).status).toBe(403);
    for (const mutation of mutations()) expect(mutation).not.toHaveBeenCalled();
  });

  it("lets an admin act in any language", async () => {
    auth.requireRoleSession.mockImplementation(roleSessionFor("admin", { email: "admin@example.com" }));
    for (const body of [start, apply, dismiss]) expect((await POST(post({ ...body, locale: "ru" }))).status).toBe(200);
  });

  it.each([["below the estimate", funded(0.1)], ["unreadable", funded(null)]])("refuses a model check when the balance is %s, and starts nothing", async (_name, reading) => {
    balance.readProviderBalance.mockResolvedValue(reading);
    const response = await POST(post(startModel));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "TRANSLATION_BALANCE_LOW", canOverride: false, error: expect.stringContaining("ask an admin") });
    expect(checks.queueCheckRun).not.toHaveBeenCalled();
  });

  it("refuses a model check when the server has no provider key", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "");
    expect((await POST(post(startModel))).status).toBe(409);
    expect(checks.queueCheckRun).not.toHaveBeenCalled();
  });

  it("lets only an admin override the balance check", async () => {
    balance.readProviderBalance.mockResolvedValue(funded(0.1));
    expect((await POST(post({ ...startModel, allowLowBalance: true }))).status).toBe(403);
    expect(checks.queueCheckRun).not.toHaveBeenCalled();
    auth.requireRoleSession.mockImplementation(roleSessionFor("admin", { email: "admin@example.com" }));
    const refused = await POST(post(startModel));
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ canOverride: true });
    const response = await POST(post({ ...startModel, allowLowBalance: true }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ overridden: true });
    expect(checks.queueCheckRun).toHaveBeenCalledTimes(1);
  });

  it("refuses a model check whose estimate changed, and starts nothing", async () => {
    checks.planModelCheck.mockResolvedValue({ digest: "d".repeat(16), paragraphs: 9, pageList: [{ kind: "effect", slug: "a" }], cursor: null });
    const response = await POST(post(startModel));
    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.code).toBe("CHECK_ESTIMATE_CHANGED");
    expect(body.estimate.pageList).toBeUndefined();
    expect(checks.queueCheckRun).not.toHaveBeenCalled();
  });

  it("answers a stale apply with a conflict", async () => {
    checks.applyFindings.mockRejectedValue(new TranslationReviewError("Changed.", 409, "CHECK_APPLY_CHANGED"));
    const response = await POST(post(apply));
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("CHECK_APPLY_CHANGED");
  });

  it("rejects cross-origin requests and malformed input before any write", async () => {
    expect((await POST(post(start, "https://evil.example"))).status).toBe(403);
    for (const body of [
      { ...apply, confirm: undefined }, { ...apply, keys: ["not-a-key"] }, { ...dismiss, keys: [] },
      { ...start, scope: { kind: "record", recordKind: "effect" } }, { ...start, action: "rewrite" }, { ...start, locale: "xx" },
    ]) expect((await POST(post(body))).status).toBe(400);
    for (const mutation of mutations()) expect(mutation).not.toHaveBeenCalled();
  });
});
