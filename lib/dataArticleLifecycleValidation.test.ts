import { describe, expect, it } from "vitest";
import { createEmptyArticle } from "../src/data/schema/defaults.generated";
import { referenceSchema } from "../src/schema/substance/shared";
import { validateArticleChange } from "../server/lib/articleLifecycleValidation";

function fixture() {
  const empty = createEmptyArticle();
  return {
    ...empty,
    harm_potential: empty.harm_potential,
    id: 1,
    slug: "fixture",
    title: "Fixture",
  };
}

describe("country citation validation boundaries", () => {
  function countryFixture() {
    return {
      ...fixture(),
      references: [
        referenceSchema.parse({ id: "medical", title: "Chemical identity", url: "https://example.org/chemical", sourceType: "medical_database" }),
        referenceSchema.parse({ id: "law", title: "Act", url: "https://example.gov/act", sourceType: "government_or_regulatory" }),
      ],
      legality: {
        international: [],
        countries: {
          Example: { status: "Illegal", canonicalStatus: "prohibited" as const, notes: "Chemical identity [cite:medical].", instrument: "Act [cite:law]." },
        },
      },
    };
  }

  it("accepts a changed instrument that cites a legal source", () => {
    const before = countryFixture();
    const instrument = "Act, section 4 [cite:law].";
    const after = validateArticleChange(before, {
      ...before,
      legality: { ...before.legality, countries: { Example: { ...before.legality.countries.Example, instrument } } },
    });
    expect(after.legality?.countries.Example).toEqual({ ...before.legality.countries.Example, instrument });
  });

  it("requires legal sources for changed notes", () => {
    const before = countryFixture();
    expect(() => validateArticleChange(before, {
      ...before,
      legality: { ...before.legality, countries: { Example: { ...before.legality.countries.Example, notes: "A new legal claim [cite:medical]." } } },
    })).toThrow();
  });

  it("requires legal sources for a changed instrument", () => {
    const before = countryFixture();
    expect(() => validateArticleChange(before, {
      ...before,
      legality: { ...before.legality, countries: { Example: { ...before.legality.countries.Example, instrument: "Act [cite:medical]." } } },
    })).toThrow();
  });

  it("rechecks existing citation fields when legal status changes", () => {
    const before = countryFixture();
    expect(() => validateArticleChange(before, {
      ...before,
      legality: { ...before.legality, countries: { Example: { ...before.legality.countries.Example, status: "Legal (regulated)", canonicalStatus: "legal_regulated" } } },
    })).toThrow();
  });
});

describe("dose ladder save gate", () => {
  const range = (min: number | null, max: number | null) => ({ min, max, unit: "mg" });
  const empty = range(null, null);
  function routeWith(dose_ranges: Record<string, ReturnType<typeof range>>) {
    return { route: "oral", bioavailability: "", bioavailability_notes: "", notes: "", dose_ranges: { threshold: empty, light: empty, moderate: empty, strong: empty, heavy: empty, ...dose_ranges } };
  }
  function withRoute(article: ReturnType<typeof fixture>, route: ReturnType<typeof routeWith>) {
    return { ...article, dosage: { ...article.dosage, routes: [route] } };
  }

  it("accepts tiers that climb, with touching bounds and open ends", () => {
    const before = fixture();
    const ladder = routeWith({ threshold: range(5, null), light: range(5, 15), moderate: range(15, 30), strong: range(30, 50), heavy: range(50, null) });
    expect(() => validateArticleChange(before, withRoute(before, ladder))).not.toThrow();
  });

  it("rejects swapped or overlapping tiers, skipping empty tiers between them", () => {
    const before = fixture();
    const swapped: Array<Record<string, ReturnType<typeof range>>> = [
      { light: range(15, 30), moderate: range(5, 15) },
      { light: range(5, 20), moderate: range(15, 30) },
      { threshold: range(10, null), strong: range(5, 15) },
      { strong: range(30, 50), heavy: range(null, 40) },
    ];
    for (const tiers of swapped) {
      expect(() => validateArticleChange(before, withRoute(before, routeWith(tiers))), JSON.stringify(tiers)).toThrow(/tier/);
    }
  });

  it("leaves an unchanged legacy ladder alone when another field changes", () => {
    const legacy = withRoute(fixture(), routeWith({ light: range(15, 30), moderate: range(5, 15) }));
    expect(() => validateArticleChange(legacy, { ...legacy, title: "Renamed" })).not.toThrow();
  });
});

describe("molecular formula save gate", () => {
  function withFormula(article: ReturnType<typeof fixture>, molecular_formula: string, smiles = "") {
    return { ...article, identification: { ...article.identification, molecular_formula, smiles } };
  }

  it("accepts formulas, salts, hydrates, and ions", () => {
    const before = fixture();
    for (const formula of ["C17H21NO4", "C17H21NO4·HCl", "[C17H21NO4]+", "CH4N2O·2H2O", "C₁₇H₂₁NO₄", "Li2CO3", ""]) {
      expect(() => validateArticleChange(before, withFormula(before, formula)), formula).not.toThrow();
    }
    expect(() => validateArticleChange(before, withFormula(before, "C16H13ClN2O", "CN1C(=O)CN=C(c2ccccc2)c2cc(Cl)ccc21"))).not.toThrow();
  });

  it("rejects prose, truncated symbols, and dangling fragments", () => {
    const before = fixture();
    for (const formula of ["being C13H19NO3 and a molecular weight of 237.3", "C", "C17H15C", "C17H21NO4·", "[C17H21NO4", "Qz2"]) {
      expect(() => validateArticleChange(before, withFormula(before, formula)), formula).toThrow(/identification\.molecular_formula/);
    }
  });

  it("rejects a formula missing an element the SMILES contains", () => {
    const before = fixture();
    expect(() => validateArticleChange(before, withFormula(before, "C16H13N2O", "CN1C(=O)CN=C(c2ccccc2)c2cc(Cl)ccc21"))).toThrow(/Cl/);
  });

  it("leaves an unchanged legacy formula alone when another field changes", () => {
    const legacy = withFormula(fixture(), "C17H15C");
    expect(() => validateArticleChange(legacy, { ...legacy, title: "Renamed" })).not.toThrow();
  });
});
