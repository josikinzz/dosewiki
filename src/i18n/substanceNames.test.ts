import { describe, expect, it } from "vitest";
import faSubstanceNames from "../../data/i18n/substance-names/fa.json";
import { localizedSubstanceName } from "./substanceNames";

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

  it("leaves other locales untouched", () => {
    expect(localizedSubstanceName("en", "dextromethorphan", "Dextromethorphan")).toBe("Dextromethorphan");
    expect(localizedSubstanceName("zh-Hans", "dextromethorphan", "Dextromethorphan")).toBe("Dextromethorphan");
    expect(localizedSubstanceName("ru", "dextromethorphan", "Dextromethorphan")).toBe("Dextromethorphan");
  });

  it("uses standard Persian orthography without Arabic ي/ك or Persian digits", () => {
    for (const [slug, name] of Object.entries(faSubstanceNames)) {
      expect(name.trim().length, slug).toBeGreaterThan(0);
      expect(name, slug).not.toMatch(/[يك۰-۹٠-٩]/);
    }
  });
});
