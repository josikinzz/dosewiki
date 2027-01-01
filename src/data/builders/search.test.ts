import { describe, it, expect } from "vitest";
import { buildSearchIndex } from "./search";
import { buildSearchManifestIndex, createSearchManifest } from "./searchManifest";

describe("search index", () => {
  it("never matches contributor profiles on internal aliases", () => {
    const profile = {
      key: "LYREA",
      displayName: "Lyrea",
      bio: "Reviewer.",
      hasCustomBio: true,
      aliases: ["oldhandle"],
    };
    const built = buildSearchIndex({
      substances: [], categories: [], effects: [], reports: [], profiles: [profile],
    });
    expect(built.query("lyrea")[0]).toMatchObject({ type: "profile", slug: "LYREA" });
    expect(built.query("oldhandle")).toEqual([]);
    expect(built.entries.some((entry) => entry.type === "profile" && entry.aliases)).toBe(false);
  });

  const empty = { substances: [], categories: [], effects: [], reports: [], profiles: [] };
  const substance = (name: string, aliases: string[]) => ({
    name, slug: name.toLowerCase(), aliases, categories: [], heroLabels: [], chemicalClasses: [],
    psychoactiveClasses: [], mechanismLabels: [], mechanismKeywords: [],
  });

  it("suggests a known name for a misspelling, but never swaps one compound for another", () => {
    const built = buildSearchIndex({
      ...empty,
      substances: [substance("Psilocybin Mushrooms", []), substance("Cannabis", ["Weed"]), substance("2C-B", ["Nexus"])],
    });
    const { suggestSpelling } = buildSearchManifestIndex(createSearchManifest(built));
    expect(suggestSpelling("psylocibin")).toBe("Psilocybin");
    expect(suggestSpelling("cannibis")).toBe("Cannabis");
    expect(suggestSpelling("2c-x")).toBeUndefined();
    expect(suggestSpelling("zzqqx")).toBeUndefined();
  });

  it("previews a report's story without its form answers, cut between words", () => {
    const story = "We set off across the field as the sky began to shimmer. ".repeat(6);
    const built = buildSearchIndex({
      ...empty,
      reports: [{
        title: "Field", slug: "field", author: "Sam", substanceNames: ["LSD"],
        substances: [{ name: "LSD", dose: "150ug", roa: "oral" }],
        introduction: `(Published by Erowid!!)\nAge: 20\nWeight: 120 lbs\nSetting: My house\n${story}`,
        age: "20", weight: "120 lbs", gender: "Not specified", setting: "My house", featured: false,
      }],
    });
    const [entry] = built.entries;
    expect(entry.secondary).toBe("LSD (150\u00a0µg, Oral) · age 20 · My house");
    expect(entry.description).toMatch(/^We set off across .*\b(?:field|sky|shimmer|began|the|as|to|off|set|We|across)…$/);
  });
});
