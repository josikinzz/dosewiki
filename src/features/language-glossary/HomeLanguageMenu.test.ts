import { describe, expect, it } from "vitest";
import { glossaryLanguages } from "./languageGlossary";
import { homeLanguageEnglishLabel, orderHomeLanguages } from "./HomeLanguageMenu";

describe("orderHomeLanguages", () => {
  it("lists English first followed by languages ordered highest to lowest by speaker population", () => {
    const ordered = orderHomeLanguages(glossaryLanguages);
    expect(ordered.map((language) => language.code)).toEqual([
      "en",
      "zh-Hans",
      "hi",
      "es",
      "ar",
      "fr",
      "pt",
      "ru",
      "de",
      "ja",
      "ko",
      "pl",
      "nl",
      "cs",
    ]);
  });

  it("deduplicates English and places unknown languages alphabetically at the end", () => {
    const ordered = orderHomeLanguages([
      { code: "cs", nativeName: "Čeština", name: "Czech", direction: "ltr" },
      { code: "en", nativeName: "English", name: "English", direction: "ltr" },
      { code: "vi", nativeName: "Tiếng Việt", name: "Vietnamese", direction: "ltr" },
      { code: "zh-Hans", nativeName: "简体中文", name: "Simplified Chinese", direction: "ltr" },
      { code: "it", nativeName: "Italiano", name: "Italian", direction: "ltr" },
    ]);
    expect(ordered.map((language) => language.code)).toEqual(["en", "zh-Hans", "cs", "it", "vi"]);
  });

  it("returns concise English right-column labels and omits English repetition", () => {
    const ordered = orderHomeLanguages(glossaryLanguages);
    expect(ordered.map(homeLanguageEnglishLabel)).toEqual([
      null,
      "Chinese",
      "Hindi",
      "Spanish",
      "Arabic",
      "French",
      "Portuguese",
      "Russian",
      "German",
      "Japanese",
      "Korean",
      "Polish",
      "Dutch",
      "Czech",
    ]);
  });
});
