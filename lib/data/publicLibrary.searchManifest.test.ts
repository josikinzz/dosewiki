import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The shared store outlives module reloads, the way the Next data cache
// outlives a serverless instance.
const shared = vi.hoisted(() => ({ store: new Map<string, unknown>(), tags: new Map<string, string[]>() }));
vi.mock("next/cache", () => ({
  unstable_cache: (read: (...args: unknown[]) => Promise<unknown>, keys: string[], options: { tags?: string[] }) =>
    async (...args: unknown[]) => {
      const key = JSON.stringify([keys, args]);
      shared.tags.set(key, options.tags ?? []);
      if (shared.store.has(key)) return shared.store.get(key);
      const value = await read(...args);
      shared.store.set(key, value);
      return value;
    },
}));

const builds = vi.hoisted(() => ({ library: 0, search: 0 }));
vi.mock("../../src/data/builders/libraryBuilder", () => ({
  buildLibrary: () => {
    builds.library += 1;
    return { substances: [] };
  },
}));
vi.mock("../../src/data/builders/search", async (original) => ({
  ...(await original<typeof import("../../src/data/builders/search")>()),
  createSearchIndexInput: () => ({}),
  buildSearchIndex: () => {
    builds.search += 1;
    const entries = [{ id: "substance:example", type: "substance", label: "Example", slug: "example" }];
    return { metadata: { inputHash: "hash-1" }, entries, indexedEntries: entries, query: () => [] };
  },
}));
vi.mock("./publicData", () => ({
  getIndexLayoutByType: async () => null,
  getPublicContributorProfiles: async () => [],
  getPublicEffectArticles: async () => [],
  getPublicEffectMembershipInput: async () => [],
  getPublicReports: async () => [],
  getRawSubstances: async () => [],
  getPublicEffectSummariesBySlugs: async () => [],
  getPublicReportSearchSummaries: async () => [],
  getPublicSubstanceSearchSummaries: async () => [],
}));

beforeEach(() => {
  vi.stubEnv("DATA_BACKEND", "postgres");
  vi.stubEnv("POSTGRES_POOLED_URL", "postgres://localhost/dosewiki");
  vi.stubEnv("POSTGRES_DIRECT_URL", undefined);
  vi.stubEnv("TARGET_POSTGRES_URL", undefined);
  vi.resetModules();
});

afterEach(() => {
  shared.store.clear();
  shared.tags.clear();
  builds.library = builds.search = 0;
  vi.unstubAllEnvs();
});

describe("public search manifest cache", () => {
  it("serves a fresh instance from the shared cache without rebuilding the index", async () => {
    const first = await import("./publicLibrary");
    const cold = await first.getPublicSearchManifest("en");
    expect(cold).toMatchObject({ locale: "en", entries: [expect.objectContaining({ slug: "example" })] });
    expect(builds).toEqual({ library: 1, search: 1 });

    vi.resetModules();
    const fresh = await import("./publicLibrary");
    expect(await fresh.getPublicSearchManifest("en")).toEqual(cold);
    expect(builds).toEqual({ library: 1, search: 1 });
  }, 15_000);

  it("drops with the search source tags, and with translations for other locales", async () => {
    const library = await import("./publicLibrary");
    await library.getPublicSearchManifest("en");
    const entries = [...shared.tags.entries()].filter(([key]) => key.includes("public-search-manifest-v1"));
    expect(entries).toHaveLength(1);
    const [, tags] = entries[0];
    expect(tags).toEqual(expect.arrayContaining([
      "data-public",
      "data-public:substance-content",
      "data-public:substance-lists",
      "data-public:effects",
      "data-public:reports",
      "data-public:contributors",
      "data-public:layouts",
    ]));
    expect(tags).not.toContain("data-public:translations");
  }, 15_000);
});
