import { describe, expect, it } from "vitest";
import faSubstanceNames from "../../data/i18n/substance-names/fa.json";
import { findTraditionalCharacter } from "../../scripts/translation/validate.mjs";
import { CLIENT_MESSAGE_LOCALES } from "./routeMessagePacks";
import { localizedSubstanceName, SUBSTANCE_NAMES_BY_LOCALE } from "./substanceNames";

describe("localizedSubstanceName", () => {
  it("returns standard Iranian Persian names for generic drugs in fa", () => {
    expect(localizedSubstanceName("fa", "dextromethorphan", "Dextromethorphan")).toBe("دکسترومتورفان");
    expect(localizedSubstanceName("fa", "ketamine", "Ketamine")).toBe("کتامین");
    expect(localizedSubstanceName("fa", "alprazolam", "Alprazolam")).toBe("آلپرازولام");
    expect(localizedSubstanceName("fa", "morphine", "Morphine")).toBe("مورفین");
  });

  it("keeps research chemicals and acronyms in Latin script", () => {
    expect(localizedSubstanceName("fa", "2-fluorodeschloroketamine", "2-Fluorodeschloroketamine")).toBe("2-Fluorodeschloroketamine");
    expect(localizedSubstanceName("fa", "2c-b", "2C-B")).toBe("2C-B");
    expect(localizedSubstanceName("fa", "lsd", "LSD")).toBe("LSD");
    expect(localizedSubstanceName("fa", "4-aco-dmt", "4-AcO-DMT")).toBe("4-AcO-DMT");
  });

  it("registers all 14 mirror locales", () => {
    expect(CLIENT_MESSAGE_LOCALES).toHaveLength(14);
    expect(Object.keys(SUBSTANCE_NAMES_BY_LOCALE).sort()).toEqual([...CLIENT_MESSAGE_LOCALES].sort());
  });

  it.each(CLIENT_MESSAGE_LOCALES)("checks the complete %s name table and code fallbacks", (locale) => {
    const table = SUBSTANCE_NAMES_BY_LOCALE[locale];
    expect(Object.keys(table)).toHaveLength(212);
    expect(Object.keys(table).sort()).toEqual(Object.keys(faSubstanceNames).sort());
    for (const [slug, name] of Object.entries(table)) {
      expect(name.trim(), slug).not.toBe("");
      expect(localizedSubstanceName(locale, ` ${slug.toUpperCase()} `, ""), slug).toBe(name);
    }
    for (const code of ["2C-B", "LSD", "MDMA", "5-MeO-DMT"]) {
      expect(localizedSubstanceName(locale, code.toLowerCase(), code)).toBe(code);
    }
  });

  it.each([
    ["ar", "كيتامين", "سيلوسين", "سيلوسيبين", "كافيين", "ألبرازولام", "سودوإيفيدرين"],
    ["cs", "Ketamin", "Psilocin", "Psilocybin", "Kofein", "Alprazolam", "Pseudoefedrin"],
    ["de", "Ketamin", "Psilocin", "Psilocybin", "Koffein", "Alprazolam", "Pseudoephedrin"],
    ["es", "Ketamina", "Psilocina", "Psilocibina", "Cafeína", "Alprazolam", "Pseudoefedrina"],
    ["fa", "کتامین", "سیلوسین", "سیلوسایبین", "کافئین", "آلپرازولام", "سودوافدرین"],
    ["fr", "Kétamine", "Psilocine", "Psilocybine", "Caféine", "Alprazolam", "Pseudoéphédrine"],
    ["hi", "केटामाइन", "साइलोसिन", "साइलोसाइबिन", "कैफ़ीन", "अल्प्राज़ोलम", "स्यूडोएफ़ेड्रिन"],
    ["ja", "ケタミン", "サイロシン", "サイロシビン", "カフェイン", "アルプラゾラム", "プソイドエフェドリン"],
    ["ko", "케타민", "사일로신", "사일로시빈", "카페인", "알프라졸람", "슈도에페드린"],
    ["nl", "Ketamine", "Psilocine", "Psilocybine", "Cafeïne", "Alprazolam", "Pseudo-efedrine"],
    ["pl", "Ketamina", "Psylocyna", "Psylocybina", "Kofeina", "Alprazolam", "Pseudoefedryna"],
    ["pt", "Cetamina", "Psilocina", "Psilocibina", "Cafeína", "Alprazolam", "Pseudoefedrina"],
    ["ru", "Кетамин", "Псилоцин", "Псилоцибин", "Кофеин", "Алпразолам", "Псевдоэфедрин"],
    ["zh-Hans", "氯胺酮", "赛洛辛", "赛洛西宾", "咖啡因", "阿普唑仑", "伪麻黄碱"],
  ])("localizes common substances in %s", (locale, ...expected) => {
    const slugs = ["ketamine", "psilocin", "psilocybin", "caffeine", "alprazolam", "pseudoephrine"];
    expect(slugs.map((slug) => localizedSubstanceName(locale, slug, ""))).toEqual(expected);
  });

  it.each([
    ["ru", "alcohol", "Алкоголь"],
    ["zh-Hans", "phenibut", "菲尼布特"],
    ["es", "datura", "Datura"],
    ["pl", "huperzine-a", "Huperzyna A"],
    ["cs", "salvia", "Šalvěj divotvorná"],
    ["cs", "khat", "Kata jedlá"],
  ])("uses the reviewed %s name for %s", (locale, slug, expected) => {
    expect(localizedSubstanceName(locale, slug, "")).toBe(expected);
  });

  it("keeps the Hindi amphetamine stem consistent", () => {
    for (const slug of ["amphetamine", "methamphetamine", "dextroamphetamine", "lisdexamfetamine"]) {
      expect(localizedSubstanceName("hi", slug, "")).toMatch(/म्फ़ेटामीन$/);
    }
  });

  it("uses Simplified Chinese throughout", () => {
    for (const name of Object.values(SUBSTANCE_NAMES_BY_LOCALE["zh-Hans"])) {
      expect(findTraditionalCharacter(name), name).toBeNull();
    }
  });

  it("falls back for unknown locales and slugs", () => {
    expect(localizedSubstanceName("en", "ketamine", "Ketamine")).toBe("Ketamine");
    expect(localizedSubstanceName("ru", "constructor", "Unknown")).toBe("Unknown");
  });

  it("uses standard Persian orthography without Arabic ي/ك or Persian digits", () => {
    for (const [slug, name] of Object.entries(faSubstanceNames)) {
      expect(name.trim().length, slug).toBeGreaterThan(0);
      expect(name, slug).not.toMatch(/[يك۰-۹٠-٩]/);
    }
  });
});
