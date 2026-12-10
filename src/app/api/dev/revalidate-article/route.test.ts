import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as NextCache from "next/cache";
import { revalidatePath, revalidateTag } from "next/cache";
import { POST } from "./route";

vi.mock("server-only", () => ({}));

vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof NextCache>()),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock("@server/http/nextRateLimit", () => ({
  enforceRateLimit: vi.fn(async () => null),
}));

vi.mock("@server/data/serverClient", () => ({
  queryData: vi.fn(async () => ({ publicRevision: "a".repeat(64) })),
}));

const TOKEN = "article-revalidate-secret";

function revalidateRequest(body: unknown, token: string | null = TOKEN) {
  return new Request("https://dev.dose.wiki/api/dev/revalidate-article", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe("revalidate-article route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.DATA_ADMIN_TOKEN_ARTICLE_REVALIDATE = TOKEN;
    process.env.DATA_ADMIN_TOKEN_CITATION_EVIDENCE_WRITE = "citation-write-secret";
    process.env.DATA_ADMIN_KEY = "legacy-admin-secret";
  });

  afterEach(() => {
    delete process.env.DATA_ADMIN_TOKEN_ARTICLE_REVALIDATE;
    delete process.env.DATA_ADMIN_TOKEN_CITATION_EVIDENCE_WRITE;
    delete process.env.DATA_ADMIN_KEY;
  });

  it("revalidates with the dedicated revalidation token", async () => {
    const response = await POST(revalidateRequest({ slug: "2c-b" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, revalidated: ["/2c-b"] });
  });

  it("refuses the legacy admin key and other scoped tokens without touching the cache", async () => {
    for (const token of ["legacy-admin-secret", "citation-write-secret"]) {
      const response = await POST(revalidateRequest({ slug: "2c-b" }, token));

      expect(response.status).toBe(401);
    }
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("fails closed when the revalidation token is not configured", async () => {
    delete process.env.DATA_ADMIN_TOKEN_ARTICLE_REVALIDATE;

    for (const token of [TOKEN, "legacy-admin-secret"]) {
      expect((await POST(revalidateRequest({ slug: "2c-b" }, token))).status).toBe(401);
    }
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects a missing token without touching the cache", async () => {
    const response = await POST(revalidateRequest({ slug: "2c-b" }, null));

    expect(response.status).toBe(401);
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("rejects a wrong token without touching the cache", async () => {
    const response = await POST(revalidateRequest({ slug: "2c-b" }, "wrong-secret"));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Invalid admin token." });
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
