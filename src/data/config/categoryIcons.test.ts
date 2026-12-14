import { describe, expect, it } from "vitest";
import psychoactiveIndexManual from "../../../data/substances/psychoactiveIndexManual.json";
import { iconSlug } from "../../utils/josieIcons";
import {
  DEFAULT_CATEGORY_ICON,
  getCategoryIcon,
  getChemicalClassIcon,
  getSubstanceSectionIcon,
  resolveCategoryIcon,
} from "./categoryIcons";

it.each(["Stimulant (mild)", "Stimulant (mild: short-acting)", "stimulant", "class:stimulant"])(
  "resolves %s consistently for editor validation and display",
  (label) => {
    expect(resolveCategoryIcon(label)).toBe("class:stimulant");
    expect(getCategoryIcon(label)).toBe("class:stimulant");
  },
);

it("distinguishes unknown editor input from an explicit layers icon", () => {
  expect(resolveCategoryIcon("unknown:stimulant")).toBeUndefined();
  expect(getCategoryIcon("unknown:stimulant")).toBe(DEFAULT_CATEGORY_ICON);
  expect(resolveCategoryIcon(DEFAULT_CATEGORY_ICON)).toBe(DEFAULT_CATEGORY_ICON);
});

describe("getSubstanceSectionIcon", () => {
  it.each(["Common", "common", "  Common  ", "General"])(
    "uses the parent psychoactive class icon for %s",
    (label) => {
      expect(getSubstanceSectionIcon(label, "class:psychedelic")).toBe("class:psychedelic");
      expect(getSubstanceSectionIcon(label, "class:dissociative")).toBe("class:dissociative");
      expect(getSubstanceSectionIcon(label, "")).toBe(DEFAULT_CATEGORY_ICON);
    },
  );

  it.each([
    ["Arylcyclohexylamine", "class:dissociative", "chemical-class:arylcyclohexylamine"],
    ["Diarylethylamine (substituted)", "class:dissociative", "chemical-class:diarylethylamine"],
    ["Lysergamide", "class:psychedelic", "chemical-class:lysergamide"],
    ["Tryptamine", "class:psychedelic", "chemical-class:tryptamine"],
    ["Phenethylamine", "class:psychedelic", "chemical-class:phenethylamine"],
    ["2C-X", "class:psychedelic", "chemical-class:2c-x"],
    ["Scalines", "class:psychedelic", "chemical-class:scaline"],
    ["Amphetamines", "class:psychedelic", "chemical-class:amphetamine"],
    ["Substituted amphetamine", "class:stimulant", "chemical-class:amphetamine"],
    ["NBOMes", "class:psychedelic", "chemical-class:nbome"],
    ["Benzodiazepine", "class:gabaergic", "chemical-class:benzodiazepine"],
    ["Benzodiazepines", "class:gabaergic", "chemical-class:benzodiazepine"],
    ["Barbiturate", "class:gabaergic", "chemical-class:barbiturate"],
    ["Barbiturates", "class:gabaergic", "chemical-class:barbiturate"],
    ["Z-drugs", "class:gabaergic", "chemical-class:z-drug"],
    ["GABA analogues", "class:gabaergic", "chemical-class:gabapentinoid"],
    ["Gabapentinoid", "class:gabaergic", "chemical-class:gabapentinoid"],
    ["Cannabinoid", "class:cannabinoid", "chemical-class:cannabinoid"],
    ["Cathinone", "class:stimulant", "chemical-class:cathinone"],
    ["Benzofuran", "class:entactogen", "chemical-class:benzofuran"],
    ["Modafinil-like", "class:stimulant", "chemical-class:diphenylmethanethiol"],
    ["Racetam and peptide-like", "class:nootropic", "chemical-class:racetam"],
    ["Morphinan", "class:opioid", "chemical-class:morphinan"],
    ["Fentanyl analogues", "class:opioid", "chemical-class:anilidopiperidine"],
    ["Alkaloid (tropane)", "class:deliriant", "chemical-class:tropane"],
  ] as const)(
    "prioritizes the chemical class icon for %s",
    (sectionName, classIcon, expected) => {
      expect(getChemicalClassIcon(sectionName)).toBe(expected);
      expect(getSubstanceSectionIcon(sectionName, classIcon)).toBe(expected);
      expect(iconSlug(expected)).toBeTruthy();
    },
  );

  it("resolves psychoactive subclass sections when no chemical class icon matches", () => {
    expect(getSubstanceSectionIcon("Opioid", "class:depressant")).toBe("class:opioid");
    expect(getSubstanceSectionIcon("Nootropic", "class:stimulant")).toBe("class:nootropic");
  });

  it("falls back to the parent psychoactive class icon for catch-all and non-chemical sections", () => {
    expect(getSubstanceSectionIcon("Other", "class:dissociative")).toBe("class:dissociative");
    expect(getSubstanceSectionIcon("Other dissociatives", "class:dissociative")).toBe("class:dissociative");
    expect(getSubstanceSectionIcon("Natural", "class:cannabinoid")).toBe("class:cannabinoid");
    expect(getSubstanceSectionIcon("Synthetic", "class:cannabinoid")).toBe("class:cannabinoid");
    expect(getSubstanceSectionIcon("Other", "")).toBe(DEFAULT_CATEGORY_ICON);
  });

  it("resolves every section in psychoactiveIndexManual.json to a real icon", () => {
    const expectedChemicalSections: Readonly<Record<string, string>> = {
      Tryptamine: "chemical-class:tryptamine",
      Lysergamide: "chemical-class:lysergamide",
      "2C-X": "chemical-class:2c-x",
      Scalines: "chemical-class:scaline",
      Amphetamines: "chemical-class:amphetamine",
      NBOMes: "chemical-class:nbome",
      Arylcyclohexylamine: "chemical-class:arylcyclohexylamine",
      "Diarylethylamine (substituted)": "chemical-class:diarylethylamine",
      Amphetamine: "chemical-class:amphetamine",
      Benzofuran: "chemical-class:benzofuran",
      Cathinone: "chemical-class:cathinone",
      "Modafinil-like": "chemical-class:diphenylmethanethiol",
      "Racetam and peptide-like": "chemical-class:racetam",
      Morphinan: "chemical-class:morphinan",
      "Fentanyl analogues": "chemical-class:anilidopiperidine",
      "Alkaloid (tropane)": "chemical-class:tropane",
      Benzodiazepines: "chemical-class:benzodiazepine",
      Barbiturates: "chemical-class:barbiturate",
      "Z-drugs": "chemical-class:z-drug",
      "GABA analogues": "chemical-class:gabapentinoid",
    };

    for (const category of psychoactiveIndexManual.categories) {
      const classIcon = getCategoryIcon(category.iconKey, category.key);
      expect(iconSlug(classIcon)).toBeTruthy();

      for (const section of category.sections) {
        const icon = getSubstanceSectionIcon(section.label, classIcon);
        expect(iconSlug(icon), `${category.key} -> ${section.label} (${icon})`).toBeTruthy();

        if (section.label.trim().toLowerCase() === "common") {
          expect(icon).toBe(classIcon);
        } else if (expectedChemicalSections[section.label]) {
          expect(icon).toBe(expectedChemicalSections[section.label]);
        } else {
          expect(icon).toBe(classIcon);
        }
      }
    }
  });
});
