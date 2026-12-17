import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getPublicEffectIndexArticleBySlug: vi.fn(),
  getLocalizedPublicArticlePage: vi.fn(),
  enforceRateLimit: vi.fn(),
}));

vi.mock("@server/data/publicData", () => ({
  getPublicEffectIndexArticleBySlug: mocks.getPublicEffectIndexArticleBySlug,
}));
vi.mock("@server/translation/localizedRecords", () => ({
  getLocalizedPublicArticlePage: mocks.getLocalizedPublicArticlePage,
}));
vi.mock("@server/http/nextRateLimit", () => ({ enforceRateLimit: mocks.enforceRateLimit }));

const article = { slug: "dmt", title: "DMT", tags: [], publication_status: "published", body_raw: "Body", kind: "article" };

const call = async (slug: string) => {
  const { GET } = await import("./route");
  return GET(new Request(`https://dose.wiki/api/v1/articles/${slug}`), { params: Promise.resolve({ slug }) });
};

describe("public article detail API", () => {
  beforeEach(() => {
    mocks.getLocalizedPublicArticlePage.mockReset();
    mocks.enforceRateLimit.mockReset().mockResolvedValue(null);
  });

  it("serves a published article", async () => {
    mocks.getPublicEffectIndexArticleBySlug.mockReset().mockResolvedValue(article);
    const response = await call("dmt");

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data).toMatchObject({ slug: "dmt", body_raw: "Body", url: "https://dose.wiki/articles/dmt" });
    expect(body.data).not.toHaveProperty("publication_status");
  });

  it.each([
    ["a draft", { ...article, publication_status: "draft" }],
    ["a blog post", { ...article, kind: "blog" }],
  ])("hides %s", async (_label, record) => {
    mocks.getPublicEffectIndexArticleBySlug.mockReset().mockResolvedValue(record);
    const response = await call("dmt");

    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("not_found");
  });
});
