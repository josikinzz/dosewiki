import { describe, expect, it } from "vitest";
import { homeLanguageEnglishLabel, homeLanguageHref, orderHomeLanguages } from "./HomeLanguageMenu";

describe("orderHomeLanguages", () => {
  it("deduplicates English and places unknown languages alphabetically at the end", () => {
    const ordered = orderHomeLanguages([
      { code: "cs", nativeName: "Čeština", name: "Czech", direction: "ltr" },
      { code: "en", nativeName: "English", name: "English", direction: "ltr" },
      { code: "vi", nativeName: "Tiếng Việt", name: "Vietnamese", direction: "ltr" },
      { code: "zh-Hans", nativeName: "简体中文", name: "Simplified Chinese", direction: "ltr" },
      { code: "it", nativeName: "Italiano", name: "Italian", direction: "ltr" },
    ]);
    expect(ordered.map((language) => language.code)).toEqual(["en", "zh-Hans", "cs", "it", "vi"]);
    expect(ordered.map(homeLanguageEnglishLabel)).toEqual([null, "Chinese", "Czech", "Italian", "Vietnamese"]);
  });

  it("links mirrors to their host and glossary-only languages directly to their glossary page", () => {
    expect(homeLanguageHref("fa")).toBe("https://fa.dose.wiki/");
    expect(homeLanguageHref("vi")).toBe("https://dose.wiki/glossary?locale=vi");
  });
});
