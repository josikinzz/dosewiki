import { describe, expect, it } from "vitest";
import { createEmptyArticle } from "../src/data/schema/defaults.generated";
import { referenceSchema } from "../src/schema/substance/shared";
import { validateArticleChange } from "../server/lib/articleLifecycleValidation";

const FENTANYL_SMILES = "CCC(=O)N(c1ccccc1)C1CCN(CCc2ccccc2)CC1";

function emptyDoseRanges() {
  const tier = () => ({ min: null, max: null, unit: "" });
  return { threshold: tier(), light: tier(), moderate: tier(), strong: tier(), heavy: tier() };
}

function emptyStages() {
  const stage = () => ({ min: null, max: null, unit: "" });
  return { onset: stage(), come_up: stage(), peak: stage(), offset: stage(), after_effects: stage(), total_duration: stage() };
}

function doseRoute(route: string, ranges: Record<string, { min: number | null; max: number | null; unit: string }>, referenceIds: string[] = []) {
  return { route, bioavailability: "", bioavailability_notes: "", dose_ranges: { ...emptyDoseRanges(), ...ranges }, notes: "", reference_ids: referenceIds };
}

function durationRoute(route: string, stages: Record<string, { min: number | null; max: number | null; unit: string }>) {
  return { route, half_life: "", half_life_notes: "", stages: { ...emptyStages(), ...stages }, reference_ids: [] };
}

function fixture() {
  const empty = createEmptyArticle();
  return { ...empty, harm_potential: empty.harm_potential, id: 1, slug: "fixture", title: "Fixture" };
}

describe("ladder monotonicity gate", () => {
  it("accepts a changed route whose tiers rise", () => {
    const before = fixture();
    const after = validateArticleChange(before, {
      ...before,
      dosage: { routes: [doseRoute("oral", { light: { min: 10, max: 20, unit: "mg" }, moderate: { min: 20, max: 40, unit: "mg" } })], plateau_dosing: null },
    });
    expect(after.dosage.routes[0].route).toBe("oral");
  });

  it("refuses a changed route whose tiers fall", () => {
    const before = fixture();
    expect(() => validateArticleChange(before, {
      ...before,
      dosage: { routes: [doseRoute("oral", { threshold: { min: 30, max: null, unit: "mg" }, light: { min: 20, max: null, unit: "mg" } })], plateau_dosing: null },
    })).toThrow(/rise from threshold to heavy/);
  });
});

describe("class ceiling gate", () => {
  function fentanylFixture() {
    const base = fixture();
    return {
      ...base,
      slug: "acetylfentanyl",
      title: "Acetylfentanyl",
      identification: { ...base.identification, smiles: FENTANYL_SMILES, molecular_formula: "" },
    };
  }

  it("accepts a microgram ladder for a fentanyl analog", () => {
    const before = fentanylFixture();
    const after = validateArticleChange(before, {
      ...before,
      dosage: { routes: [doseRoute("oral", { light: { min: 50, max: 100, unit: "µg" }, moderate: { min: 100, max: 200, unit: "µg" } })], plateau_dosing: null },
    });
    expect(after.dosage.routes[0].dose_ranges.light.unit).toBe("µg");
  });

  it("refuses a milligram tier above the class ceiling", () => {
    const before = fentanylFixture();
    expect(() => validateArticleChange(before, {
      ...before,
      dosage: { routes: [doseRoute("oral", { light: { min: 1, max: 2, unit: "mg" }, strong: { min: 5, max: 10, unit: "mg" } })], plateau_dosing: null },
    })).toThrow(/class ceiling/);
  });

  it("accepts a milligram tier when the route cites a primary source", () => {
    const before = {
      ...fentanylFixture(),
      references: [referenceSchema.parse({ id: "lit", title: "In vivo potency series", url: "https://example.org/lit", sourceType: "primary_literature" })],
    };
    const after = validateArticleChange(before, {
      ...before,
      dosage: { routes: [doseRoute("oral", { strong: { min: 5, max: 10, unit: "mg" } }, ["lit"])], plateau_dosing: null },
    });
    expect(after.dosage.routes[0].reference_ids).toEqual(["lit"]);
  });

  it("refuses an in-class tier whose unit cannot be read as a mass", () => {
    const before = fentanylFixture();
    expect(() => validateArticleChange(before, {
      ...before,
      dosage: { routes: [doseRoute("oral", { strong: { min: 5, max: null, unit: "mL" } })], plateau_dosing: null },
    })).toThrow(/written in mg/);
  });

  it("refuses a milligram ladder when a structure change brings the substance into the class", () => {
    const before = {
      ...fixture(),
      dosage: { routes: [doseRoute("oral", { strong: { min: 5, max: 10, unit: "mg" } })], plateau_dosing: null },
    };
    expect(() => validateArticleChange(before, {
      ...before,
      identification: { ...before.identification, smiles: FENTANYL_SMILES },
    })).toThrow(/class ceiling/);
  });

  it("still saves an identification edit on a route already above the ceiling", () => {
    const before = {
      ...fentanylFixture(),
      dosage: { routes: [doseRoute("oral", { strong: { min: 5, max: 10, unit: "mg" } })], plateau_dosing: null },
    };
    const after = validateArticleChange(before, {
      ...before,
      identification: { ...before.identification, iupac_name: "renamed" },
    });
    expect(after.identification.iupac_name).toBe("renamed");
  });
});

describe("absorption floor gate", () => {
  it("accepts a multi-minute onset on an oral route", () => {
    const before = fixture();
    const after = validateArticleChange(before, {
      ...before,
      duration: { routes: [durationRoute("oral", { onset: { min: 15, max: 30, unit: "minutes" } })] },
    });
    expect(after.duration.routes[0].route).toBe("oral");
  });

  it("refuses a sub-minute onset on an insufflated route", () => {
    const before = fixture();
    expect(() => validateArticleChange(before, {
      ...before,
      duration: { routes: [durationRoute("insufflated", { onset: { min: 10, max: null, unit: "seconds" } })] },
    })).toThrow(/cannot be under one minute/);
  });
});

describe("formula matches structure gate", () => {
  it("accepts a formula that matches the SMILES", () => {
    const before = fixture();
    const after = validateArticleChange(before, {
      ...before,
      identification: { ...before.identification, smiles: "CCO", molecular_formula: "C2H6O" },
    });
    expect(after.identification.molecular_formula).toBe("C2H6O");
  });

  it("refuses a formula that contradicts the SMILES", () => {
    const before = fixture();
    expect(() => validateArticleChange(before, {
      ...before,
      identification: { ...before.identification, smiles: "CCO", molecular_formula: "C2H6" },
    })).toThrow(/does not match the structure/);
  });

  it("still saves an identification edit that leaves a mismatched formula and its SMILES alone", () => {
    const base = fixture();
    const before = { ...base, identification: { ...base.identification, smiles: "CCO", molecular_formula: "C2H6" } };
    const after = validateArticleChange(before, {
      ...before,
      identification: { ...before.identification, alternative_names: ["Ethanol"] },
    });
    expect(after.identification.alternative_names).toEqual(["Ethanol"]);
  });
});

describe("untouched routes", () => {
  it("still saves an edit beside a route that already breaks a rule", () => {
    const before = {
      ...fixture(),
      dosage: {
        routes: [
          doseRoute("oral", { threshold: { min: 30, max: null, unit: "mg" }, light: { min: 20, max: null, unit: "mg" } }),
          doseRoute("insufflated", { light: { min: 5, max: 10, unit: "mg" } }),
        ],
        plateau_dosing: null,
      },
    };
    const edited = structuredClone(before.dosage.routes);
    edited[1] = { ...edited[1], notes: "Snorted." };
    const after = validateArticleChange(before, { ...before, dosage: { routes: edited, plateau_dosing: null } });
    expect(after.dosage.routes[1].notes).toBe("Snorted.");
  });
});
