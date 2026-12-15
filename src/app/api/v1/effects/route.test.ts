import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getPublicEffects: vi.fn(), enforceRateLimit: vi.fn() }));

vi.mock("@server/data/publicData", () => ({ getPublicEffects: mocks.getPublicEffects }));
vi.mock("@server/http/nextRateLimit", () => ({ enforceRateLimit: mocks.enforceRateLimit }));

const effects = ["a", "b", "c"].map((slug) => ({ slug, name: slug.toUpperCase(), summary: "", tags: [], featured: false }));

describe("public effect list API", () => {
  beforeEach(() => {
    mocks.getPublicEffects.mockReset().mockResolvedValue(effects);
    mocks.enforceRateLimit.mockReset().mockResolvedValue(null);
  });

  it("pages with an opaque cursor", async () => {
    const { GET } = await import("./route");
    const first = await (await GET(new Request("https://dose.wiki/api/v1/effects?limit=2"))).json();

    expect(first.data.map((effect: { slug: string }) => effect.slug)).toEqual(["a", "b"]);
    expect(first.pagination).toMatchObject({ limit: 2, has_more: true });
    expect(first.meta).toEqual({ api_version: "v1", total: 3 });
    expect(first.data[0].api_url).toBe("https://dose.wiki/api/v1/effects/a");

    const second = await (await GET(new Request(
      `https://dose.wiki/api/v1/effects?limit=2&cursor=${first.pagination.next_cursor}`,
    ))).json();
    expect(second.data.map((effect: { slug: string }) => effect.slug)).toEqual(["c"]);
    expect(second.pagination).toMatchObject({ next_cursor: null, has_more: false });
  });

  it("rejects a malformed cursor", async () => {
    const { GET } = await import("./route");
    const response = await GET(new Request("https://dose.wiki/api/v1/effects?cursor=bad"));

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_cursor");
  });
});
