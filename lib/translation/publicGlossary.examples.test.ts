import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const shared = vi.hoisted(() => ({ store: new Map<string, unknown>() }));
vi.mock("next/cache", () => ({
  unstable_cache: (read: (...args: unknown[]) => Promise<unknown>, keys: string[]) =>
    async (...args: unknown[]) => {
      const key = JSON.stringify([keys, args]);
      if (shared.store.has(key)) return shared.store.get(key);
      const value = await read(...args);
      shared.store.set(key, value);
      return value;
    },
}));

const calls = vi.hoisted(() => ({ requiredTerms: 0, glosses: 0, examples: 0 }));
vi.mock("./glossaryTerms", () => ({
  collectGlossaryTerms: async () => {
    calls.requiredTerms += 1;
    return [{ term: "tryptamine", kind: "class" }];
  },
}));
vi.mock("./glossaryGloss", () => ({
  readGlosses: async () => {
    calls.glosses += 1;
    return [{ term: "tryptamine", kind: "class", gloss: "A class of compounds." }];
  },
}));
vi.mock("./glossaryExamples", () => ({
  readGlossaryExamples: async () => {
    calls.examples += 1;
    return new Map([["tryptamine", { english: "a tryptamine", target: "色胺", href: "/example" }]]);
  },
}));
vi.mock("./glossary", () => ({ glossaryLocales: async () => [] }));
vi.mock("../data/publicData.reads", () => ({ createDataPublicDataReadAdapter: () => ({}) }));
vi.mock("../postgres/runtime/backend", () => ({
  getPostgresClient: () => ({
    sql: async () => [{ locale: "zh-Hans", term: "tryptamine", kind: "class", target: "色胺", status: "approved", provenance: "human_review", variants: "[]" }],
  }),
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
  calls.requiredTerms = calls.glosses = calls.examples = 0;
  vi.unstubAllEnvs();
});

describe("public glossary examples cache", () => {
  it("builds localized examples from the shared term and gloss entries, once across instances", async () => {
    const first = await import("./publicGlossary");
    expect(await first.readPublicLanguageGlossaryExamples("zh-Hans")).toMatchObject({ tryptamine: { target: "色胺" } });
    expect(calls).toEqual({ requiredTerms: 1, glosses: 1, examples: 1 });

    vi.resetModules();
    const fresh = await import("./publicGlossary");
    const page = await fresh.readPublicLanguageGlossary("zh-Hans", { examples: true });
    expect(page?.entries.find((entry) => entry.term === "tryptamine")?.example).toMatchObject({ target: "色胺" });
    expect(calls).toEqual({ requiredTerms: 1, glosses: 1, examples: 1 });
  });
});
