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
  it.each(["Common", "common", "  Common  ", "General", "Miscellaneous", "Other", "Other dissociatives", "Natural", "Synthetic", "Antihistamines"])(
    "omits redundant icons for %s",
    (label) => {
      expect(getSubstanceSectionIcon(label)).toBeUndefined();
    },
  );

  it.each([
    ["Arylcyclohexylamine", "chemical-class:arylcyclohexylamine"],
    ["Diarylethylamine (substituted)", "chemical-class:diarylethylamine"],
    ["Lysergamide", "chemical-class:lysergamide"],
    ["Tryptamine", "chemical-class:tryptamine"],
    ["Phenethylamine", "chemical-class:phenethylamine"],
    ["2C-X", "chemical-class:2c-x"],
    ["Scalines", "chemical-class:scaline"],
    ["Amphetamines", "chemical-class:amphetamine"],
    ["Substituted amphetamine", "chemical-class:amphetamine"],
    ["NBOMes", "chemical-class:nbome"],
    ["Benzodiazepine", "chemical-class:benzodiazepine"],
    ["Benzodiazepines", "chemical-class:benzodiazepine"],
    ["Barbiturate", "chemical-class:barbiturate"],
    ["Barbiturates", "chemical-class:barbiturate"],
    ["Z-drugs", "chemical-class:z-drug"],
    ["GABA analogues", "chemical-class:gabapentinoid"],
    ["Gabapentinoid", "chemical-class:gabapentinoid"],
    ["Cannabinoid", "chemical-class:cannabinoid"],
    ["Cathinone", "chemical-class:cathinone"],
    ["Benzofuran", "chemical-class:benzofuran"],
    ["Modafinil-like", "chemical-class:diphenylmethanethiol"],
    ["Racetam and peptide-like", "chemical-class:racetam"],
    ["Morphinan", "chemical-class:morphinan"],
    ["Fentanyl analogues", "chemical-class:anilidopiperidine"],
    ["Alkaloid (tropane)", "chemical-class:tropane"],
  ] as const)(
    "resolves the chemical class icon for %s",
    (sectionName, expected) => {
      expect(getChemicalClassIcon(sectionName)).toBe(expected);
      expect(getSubstanceSectionIcon(sectionName)).toBe(expected);
      expect(iconSlug(expected)).toBeTruthy();
    },
  );

  it("assigns icons only to chemical class sections in psychoactiveIndexManual.json", () => {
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
      for (const section of category.sections) {
        const icon = getSubstanceSectionIcon(section.label);
        if (expectedChemicalSections[section.label]) {
          expect(icon).toBe(expectedChemicalSections[section.label]);
          expect(iconSlug(icon!), `${category.key} -> ${section.label} (${icon})`).toBeTruthy();
        } else {
          expect(icon, `${category.key} -> ${section.label}`).toBeUndefined();
        }
      }
    }
  });
});
