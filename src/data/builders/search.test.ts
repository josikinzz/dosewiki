import { describe, it, expect } from "vitest";
import { buildSearchIndex } from "./search";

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
});
