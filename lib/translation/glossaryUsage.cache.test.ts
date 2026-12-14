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

const reads = vi.hoisted(() => ({ substanceDrains: 0, effectDrains: 0, articleDrains: 0 }));
const substance = {
  slug: "example-substance",
  title: "Example Substance",
  summary: "Example Substance is a tryptamine studied for its visual geometry.",
};
vi.mock("../data/publicData.reads", () => ({
  getPublicDataReadAdapter: () => adapter,
}));
const adapter = {
  getPublicSubstanceDocuments: async () => {
    reads.substanceDrains += 1;
    return [substance];
  },
};
vi.mock("../data/publicData.effects", () => ({
  getPublicEffectArticles: async () => {
    reads.effectDrains += 1;
    return [];
  },
}));
vi.mock("../data/publicData.articles", () => ({
  getPublishedEffectIndexArticles: async () => {
    reads.articleDrains += 1;
    return [];
  },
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
  reads.substanceDrains = reads.effectDrains = reads.articleDrains = 0;
  vi.unstubAllEnvs();
});

describe("public glossary usage cache", () => {
  it("answers a repeated term on a fresh instance without draining the corpus", async () => {
    const first = await import("./glossaryUsage");
    const cold = await first.getGlossaryUsage("tryptamine", 0, null);
    expect(cold.totalSourceNodes).toBeGreaterThan(0);
    expect(cold.nodes.some((node) => node.title === "Example Substance")).toBe(true);
    expect(reads.substanceDrains).toBe(1);

    vi.resetModules();
    const fresh = await import("./glossaryUsage");
    expect(await fresh.getGlossaryUsage("tryptamine", 0, null)).toEqual(cold);
    expect(reads.substanceDrains).toBe(1);
  });

  it("keeps each page and kind as its own entry under the corpus invalidation tags", async () => {
    const usage = await import("./glossaryUsage");
    await usage.getGlossaryUsage("tryptamine", 0, null);
    await usage.getGlossaryUsage("tryptamine", 40, null);
    await usage.getGlossaryUsage("tryptamine", 0, "class");
    const keys = [...shared.tags.keys()].filter((key) => key.includes("glossary-usage-page-v1"));
    expect(keys).toHaveLength(3);
    for (const key of keys) {
      expect(shared.tags.get(key)).toEqual(expect.arrayContaining([
        "data-public",
        "data-public:substance-content",
        "data-public:effects",
        "data-public:articles",
      ]));
    }
  });

  it("returns the same page shape the disclosure merges", async () => {
    const usage = await import("./glossaryUsage");
    const page = await usage.getGlossaryUsage("tryptamine", 0, null);
    expect(Object.keys(page).sort()).toEqual(["coverage", "nextOffset", "nodes", "term", "totalSourceNodes"]);
    expect(page.term).toBe("tryptamine");
    for (const node of page.nodes) {
      expect(node).not.toHaveProperty("prose");
      expect(node).not.toHaveProperty("segment");
      expect(node).not.toHaveProperty("text");
    }
  });
});
