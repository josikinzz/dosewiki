import { beforeEach, describe, expect, it, vi } from "vitest";

const world = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  insideCachedRead: false,
  databaseTitle: "",
  cachedTitle: "",
  reportReads: 0,
  libraryBuilds: 0,
}));

// As in Next, a cached read inside another cached read skips the lookup and
// still stores its result.
vi.mock("next/cache", () => ({
  unstable_cache: (read: (...args: unknown[]) => Promise<unknown>, keys: string[]) =>
    async (...args: unknown[]) => {
      const key = JSON.stringify([keys, args]);
      if (world.store.has(key)) return world.store.get(key);
      world.insideCachedRead = true;
      const pending = read(...args);
      world.insideCachedRead = false;
      const value = await pending;
      world.store.set(key, value);
      return value;
    },
}));
vi.mock("./publicData", () => ({
  getIndexLayoutByType: async () => null,
  getPublicContributorProfiles: async () => [],
  getPublicEffectArticles: async () => [],
  getPublicReports: async () => {
    world.reportReads += 1;
    if (world.insideCachedRead) world.cachedTitle = world.databaseTitle;
    return [{ slug: "example", title: world.cachedTitle, author: "Example", substanceNames: [] }];
  },
  getRawSubstances: async () => {
    world.libraryBuilds += 1;
    return [];
  },
}));

beforeEach(() => {
  vi.stubEnv("DATA_BACKEND", "postgres");
  vi.stubEnv("POSTGRES_POOLED_URL", "postgres://localhost/dosewiki");
  vi.stubEnv("POSTGRES_DIRECT_URL", undefined);
  vi.stubEnv("TARGET_POSTGRES_URL", undefined);
  vi.resetModules();
  world.store.clear();
  world.reportReads = world.libraryBuilds = 0;
  world.databaseTitle = world.cachedTitle = "Orchard evening";
});

const labels = (results: { label: string }[]) => results.map(({ label }) => label);

describe("public search index reuse", () => {
  it("replaces an index built from rows that were older than the publish", async () => {
    const { getPublicSearchSuggestions } = await import("./publicLibrary");
    world.databaseTitle = "Lantern morning";

    expect(labels(await getPublicSearchSuggestions("orchard"))).toEqual(["Orchard evening"]);
    expect(labels(await getPublicSearchSuggestions("lantern"))).toEqual(["Lantern morning"]);
    expect(await getPublicSearchSuggestions("orchard evening")).toEqual([]);
  }, 15_000);

  it("builds once for concurrent first searches, then stops reading the sources", async () => {
    const { getPublicSearchSuggestions } = await import("./publicLibrary");
    await Promise.all(["orchard", "evening", "example", "or"].map((query) => getPublicSearchSuggestions(query)));
    expect(world.libraryBuilds).toBe(1);

    await getPublicSearchSuggestions("orchard");
    const settledReads = world.reportReads;
    expect(labels(await getPublicSearchSuggestions("evening"))).toEqual(["Orchard evening"]);
    expect(world.reportReads).toBe(settledReads);
  }, 15_000);
});
