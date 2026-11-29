import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { roleSessionFor } from "@/test/routeSession";

import { GET } from "./route";
import { POST as banPost } from "./ban/route";
import { POST as resetPost } from "./reset/route";
import { POST as rolePost } from "./role/route";
import { POST as unbanPost } from "./unban/route";
import { GET as creditGet, POST as creditPost } from "./translation-credit/route";

vi.mock("server-only", () => ({}));

vi.mock("@server/postgres/runtime/api", () => ({
  api: {
    memberships: {
      listRoster: "memberships.listRoster",
      setRole: "memberships.setRole",
      ban: "memberships.ban",
      unban: "memberships.unban",
      issuePasswordReset: "memberships.issuePasswordReset",
    },
  },
}));

const authMocks = vi.hoisted(() => ({ requireRoleSession: vi.fn() }));
const credit = vi.hoisted(() => ({
  readTranslationCredit: vi.fn(),
  clearTranslationCredit: vi.fn(),
  retireIneligibleTranslationCredit: vi.fn(),
  publishPublicCache: vi.fn(async () => []),
}));
vi.mock("@server/translation/translationCredit", () => ({
  TranslationCreditError: class extends Error {},
  readTranslationCredit: credit.readTranslationCredit,
  clearTranslationCredit: credit.clearTranslationCredit,
  retireIneligibleTranslationCredit: credit.retireIneligibleTranslationCredit,
}));
vi.mock("@server/next/publishPublicCache", () => ({ publishPublicCache: credit.publishPublicCache }));
vi.mock("@server/postgres/runtime/backend", () => ({ getDataBackend: () => "postgres", getPostgresClient: vi.fn() }));

vi.mock("@/lib/auth/requireEditorSession", () => ({
  requireRoleSession: authMocks.requireRoleSession,
}));

vi.mock("@server/http/nextRateLimit", () => ({
  enforceRateLimit: vi.fn(async () => null),
}));

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  mutation: vi.fn(),
}));

vi.mock("@server/data/serverWriteCapability", () => ({
  getServerDataWriteCapability: () => ({
    ok: true,
    capability: { client: { query: mocks.query, mutation: mocks.mutation }, adminKey: "admin-key" },
  }),
}));

const ADMIN = { email: "admin@example.com", name: "Admin" };

const post = (path: string, body: Record<string, unknown>) =>
  new Request(`https://dev.dose.wiki/api/dev/members/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", Origin: "https://dev.dose.wiki" },
    body: JSON.stringify(body),
  });

const ACTIONS: [string, (request: Request) => Promise<Response>, Record<string, unknown>][] = [
  ["role", rolePost, { email: "ada@example.com", role: "contributor" }],
  ["translation-credit", creditPost, { email: "ada@example.com" }],
  ["ban", banPost, { email: "ada@example.com" }],
  ["unban", unbanPost, { email: "ada@example.com" }],
  ["reset", resetPost, { email: "ada@example.com" }],
];

describe("members routes", () => {
  beforeEach(() => {
    mocks.query.mockReset();
    mocks.mutation.mockReset();
    for (const mock of Object.values(credit)) mock.mockClear();
    credit.retireIneligibleTranslationCredit.mockResolvedValue(false);
    authMocks.requireRoleSession.mockReset().mockImplementation(roleSessionFor("admin", ADMIN));
  });

  it("refuses an editor on the roster and every action before touching Postgres", async () => {
    authMocks.requireRoleSession.mockImplementation(roleSessionFor("editor"));

    const roster = await GET(new Request("https://dev.dose.wiki/api/dev/members"));
    expect(roster.status).toBe(403);
    expect((await creditGet(new Request("https://dev.dose.wiki/api/dev/members/translation-credit?email=ada@example.com"))).status).toBe(403);

    for (const [path, handler, body] of ACTIONS) {
      const response = await handler(post(path, body));
      expect(response.status, path).toBe(403);
    }

    expect(authMocks.requireRoleSession).toHaveBeenCalledTimes(ACTIONS.length + 2);
    for (const call of authMocks.requireRoleSession.mock.calls) {
      expect(call[0]).toBe("admin");
    }
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.mutation).not.toHaveBeenCalled();
    expect(credit.clearTranslationCredit).not.toHaveBeenCalled();
    expect(credit.readTranslationCredit).not.toHaveBeenCalled();
  });

  it("removes a banned member's public credit name and republishes the credit cache", async () => {
    mocks.mutation.mockResolvedValue(null);
    credit.retireIneligibleTranslationCredit.mockResolvedValue(true);
    expect((await banPost(post("ban", { email: "ada@example.com" }))).status).toBe(200);
    expect(mocks.mutation).toHaveBeenCalledWith("memberships.ban", expect.objectContaining({ email: "ada@example.com" }));
    expect(credit.retireIneligibleTranslationCredit).toHaveBeenCalledWith("ada@example.com");
    expect(credit.publishPublicCache).toHaveBeenCalledWith({ targets: [{ kind: "translation-credits" }], source: "manual" });
  });

  it("checks credit after every role change and republishes only when a name was removed", async () => {
    mocks.mutation.mockResolvedValue(null);
    expect((await rolePost(post("role", { email: "ada@example.com", role: "contributor" }))).status).toBe(200);
    expect(credit.retireIneligibleTranslationCredit).toHaveBeenCalledWith("ada@example.com");
    expect(credit.publishPublicCache).not.toHaveBeenCalled();
    credit.retireIneligibleTranslationCredit.mockResolvedValue(true);
    expect((await rolePost(post("role", { email: "ada@example.com", role: "contributor" }))).status).toBe(200);
    expect(credit.publishPublicCache).toHaveBeenCalledTimes(1);
  });

  it("lets an admin read and clear any member's credit name", async () => {
    credit.readTranslationCredit.mockResolvedValue({ displayName: "Ada", locales: ["zh-Hans"] });
    const read = await creditGet(new Request("https://dev.dose.wiki/api/dev/members/translation-credit?email=ada@example.com"));
    expect(await read.json()).toMatchObject({ ok: true, displayName: "Ada" });
    credit.clearTranslationCredit.mockResolvedValue(true);
    const cleared = await creditPost(post("translation-credit", { email: "ada@example.com" }));
    expect(await cleared.json()).toMatchObject({ ok: true, cleared: true });
    expect(credit.clearTranslationCredit).toHaveBeenCalledWith("ada@example.com");
    expect(credit.publishPublicCache).toHaveBeenCalledWith({ targets: [{ kind: "translation-credits" }], source: "manual" });
  });

  it("refuses any role it cannot hand out without calling Postgres", async () => {
    for (const role of ["admin", "viewer"]) {
      const refused = await rolePost(post("role", { email: "ada@example.com", role }));
      expect(refused.status, role).toBe(400);
    }
    expect(mocks.mutation).not.toHaveBeenCalled();
  });

  it("issues a reset link once, storing only the sha256 of the token", async () => {
    mocks.mutation.mockResolvedValue(null);

    const response = await resetPost(post("reset", { email: "ada@example.com" }));
    expect(response.status).toBe(200);

    const payload = await response.json();
    const token = new URL(payload.resetPath, "https://dev.dose.wiki").searchParams.get("token") ?? "";
    expect(payload.resetPath.startsWith("/reset-password?token=")).toBe(true);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(mocks.mutation).toHaveBeenCalledWith("memberships.issuePasswordReset", {
      apiKey: "admin-key",
      actorEmail: "admin@example.com",
      email: "ada@example.com",
      tokenHash: createHash("sha256").update(token).digest("hex"),
    });
    expect(JSON.stringify(mocks.mutation.mock.calls)).not.toContain(token);
  });
});
