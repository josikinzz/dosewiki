import * as OCL from "openchemlib";
import { describe, expect, it, vi } from "vitest";

import {
  classifyFormula,
  createFormulaComputer,
  detectBindingArtifacts,
  detectPotencyFlags,
  detectTierOrder,
  hillFormula,
  parseFormulaCounts,
  planHygiene,
  planRouteUnitRepair,
  type OclLike,
} from "./chemistry-dose-hygiene";
import { applyEdits, runRepairChemistryDoseHygiene } from "./repair-chemistry-dose-hygiene";

const computeFormula = createFormulaComputer(OCL as unknown as OclLike);
const ETIZOLAM = "CCc1cc2c(s1)n1c(C)nnc1CN=C2c1ccccc1Cl";
const FOUR_HO_MET = "CCN(C)CCc1c[nH]c2cccc(O)c12";

function range(min: number | null, max: number | null, unit: string) {
  return { min, max, unit };
}

describe("molecular formula from SMILES", () => {
  it("computes the Hill formula, with Cl and Br kept whole", () => {
    expect(computeFormula(ETIZOLAM)).toEqual({ ok: true, formula: "C17H15ClN4S" });
    expect(computeFormula("CCC(C)(C)O")).toEqual({ ok: true, formula: "C5H12O" });
    expect(computeFormula("COc1cc(CCN)c(OC)cc1Br")).toEqual({ ok: true, formula: "C10H14BrNO2" });
    expect(hillFormula(parseFormulaCounts("H2O4S")!)).toBe("H2O4S");
  });

  it("refuses salts, charges, isotopes and unparseable SMILES instead of guessing", () => {
    expect(computeFormula("CN.Cl").ok).toBe(false);
    expect(computeFormula("C[N+](C)(C)C").ok).toBe(false);
    expect(computeFormula("[2H]C([2H])([2H])N").ok).toBe(false);
    expect(computeFormula("C1CC(").ok).toBe(false);
    expect(computeFormula("  ").ok).toBe(false);
  });

  it("repairs only empty, truncated and prose formulas", () => {
    expect(classifyFormula("", "C13H18N2O")).toEqual({ action: "repair", reason: "empty" });
    expect(classifyFormula("C17H15C", "C17H15ClN4S")).toEqual({ action: "repair", reason: "truncated" });
    expect(classifyFormula("C12H14B", "C12H14BrNO2")).toEqual({ action: "repair", reason: "truncated" });
    expect(classifyFormula("C", "C13H18N2O")).toEqual({ action: "repair", reason: "truncated" });
    expect(classifyFormula("being C13H19NO3 and a molecular weight of 237.29 g/mol.", "C13H19NO3")).toEqual({ action: "repair", reason: "prose" });
    expect(classifyFormula("C 5 H 11 OH. 2-methyl-2-butanol is comprised of butane", "C5H12O")).toEqual({ action: "repair", reason: "prose" });
    expect(classifyFormula("C17H15ClN4S", "C17H15ClN4S")).toEqual({ action: "none" });
    expect(classifyFormula("C₁₇H₁₅ClN₄S", "C17H15ClN4S")).toEqual({ action: "none" });
    expect(classifyFormula("C17H15N4ClS", "C17H15ClN4S").action).toBe("review");
    expect(classifyFormula("C17H15", "C17H15ClN4S").action).toBe("review");
    expect(classifyFormula("C18H22N2O", "C13H18N2O").action).toBe("review");
    expect(classifyFormula("C17H21NO4·HCl", "C17H21NO4").action).toBe("review");
  });

  it("plans a before/after edit for each repairable formula and reports the rest", () => {
    const plan = planHygiene([
      { slug: "etizolam", identification: { smiles: ETIZOLAM, molecular_formula: "C17H15C" } },
      { slug: "4-ho-met", identification: { smiles: FOUR_HO_MET, molecular_formula: "" } },
      { slug: "salt", identification: { smiles: "CN.Cl", molecular_formula: "" } },
      { slug: "wrong", identification: { smiles: FOUR_HO_MET, molecular_formula: "C12H16N2" } },
    ], { computeFormula });
    expect(plan.edits).toEqual([
      { slug: "etizolam", kind: "formula", path: "identification.molecular_formula", before: "C17H15C", after: "C17H15ClN4S", reason: "truncated" },
      { slug: "4-ho-met", kind: "formula", path: "identification.molecular_formula", before: "", after: "C13H18N2O", reason: "empty" },
    ]);
    expect(plan.formulaReviews.map((item) => item.slug)).toEqual(["salt", "wrong"]);
  });
});

describe("unit spelling within one route", () => {
  it("unifies micro sign and Greek mu without touching values", () => {
    const route = { route: "insufflated", dose_ranges: { threshold: range(50, 100, "µg"), light: range(100, 300, "μg"), moderate: range(300, 600, "μg") } };
    const { edits, finding } = planRouteUnitRepair("25i-nbome", route, 0);
    expect(finding).toBeNull();
    expect(edits.map((edit) => [edit.path, edit.before, edit.after])).toEqual([
      ["dosage.routes[0].dose_ranges.light.unit", "μg", "µg"],
      ["dosage.routes[0].dose_ranges.moderate.unit", "μg", "µg"],
    ]);
    const article = { slug: "25i-nbome", editorial_review: { status: "completed" }, dosage: { routes: [route] } };
    const repaired = applyEdits(article, edits);
    expect(repaired.dosage.routes[0].dose_ranges.light).toEqual(range(100, 300, "µg"));
    expect(repaired.dosage.routes[0].dose_ranges.moderate).toEqual(range(300, 600, "µg"));
    expect(repaired.editorial_review).toEqual({ status: "completed" });
  });

  it("unifies casing of the same unit", () => {
    const route = { route: "oral", dose_ranges: { light: range(5, 10, "mg"), moderate: range(10, 20, "Mg") } };
    expect(planRouteUnitRepair("x", route, 1).edits.map((edit) => [edit.path, edit.after])).toEqual([["dosage.routes[1].dose_ranges.moderate.unit", "mg"]]);
  });

  it("never converts between magnitudes and flags the route instead", () => {
    for (const units of [["mg", "µg"], ["g", "mg"], ["mg", "mg/day"]]) {
      const route = { route: "oral", dose_ranges: { light: range(1, 2, units[0]), moderate: range(500, 750, units[1]) } };
      const { edits, finding } = planRouteUnitRepair("x", route, 0);
      expect(edits).toEqual([]);
      expect(finding?.units).toEqual(units);
    }
  });

  it("rejects a stale plan whose value moved since the dry run", () => {
    const route = { route: "oral", dose_ranges: { light: range(5, 10, "mg"), moderate: range(10, 20, "Mg") } };
    const { edits } = planRouteUnitRepair("x", route, 0);
    const moved = { slug: "x", dosage: { routes: [{ ...route, dose_ranges: { ...route.dose_ranges, moderate: range(10, 20, "mg") } }] } };
    expect(() => applyEdits(moved, edits)).toThrow(/Stale plan/);
  });
});

describe("audit detectors", () => {
  it("reports overlapping and reversed tiers with exact values", () => {
    const findings = detectTierOrder("mdpv", { route: "Oral", dose_ranges: { threshold: range(1, 2, "mg"), light: range(2, 5, "mg"), moderate: range(5, 11, "mg"), strong: range(10, 20, "mg"), heavy: range(30, 20, "mg") } }, 0);
    expect(findings.map((item) => item.detail)).toEqual(["heavy.min 30 mg > heavy.max 20 mg", "moderate.max 11 mg > strong.min 10 mg"]);
    expect(detectTierOrder("x", { route: "oral", dose_ranges: { light: range(2, 5, "mg"), moderate: range(5, 10, "mg") } }, 0)).toEqual([]);
  });

  it("compares mixed mass units after conversion so a unit slip is not reported as overlap", () => {
    expect(detectTierOrder("aspirin", { route: "Oral", dose_ranges: { strong: range(500, 1000, "mg"), heavy: range(1.6, null, "g") } }, 0)).toEqual([]);
    const flagged = detectTierOrder("butyrfentanyl", { route: "oral", dose_ranges: { moderate: range(1000, 1500, "µg"), strong: range(1.5, 3, "mg") } }, 0);
    expect(flagged).toEqual([]);
    const real = detectTierOrder("x", { route: "oral", dose_ranges: { moderate: range(1000, 2500, "µg"), strong: range(2, 3, "mg") } }, 0);
    expect(real).toEqual([{ slug: "x", route: "oral", routeIndex: 0, detail: "moderate.max 2500 µg > strong.min 2 mg", unitsDiffer: true }]);
  });

  it("reports duplicate targets, leaked citation markers and tag conflicts", () => {
    const findings = detectBindingArtifacts("x", [
      { target: "DAT" },
      { target: "dat" },
      { target: "TLR4[citation-needed]" },
      { target: "NMDA[cite:doi-10-1007-164-2018-124]" },
      { target: "Alpha-1", tag: "Alpha-1 adrenergic receptor agonist", efficacy: "Antagonist" },
    ]);
    expect(findings.map((item) => item.kind).sort()).toEqual(["citation-marker", "citation-marker", "duplicate-target", "tag-efficacy-conflict"]);
    expect(findings.find((item) => item.kind === "duplicate-target")?.detail).toBe("dat x2 at binding_sites[0, 1]");
  });

  it("flags fentanyl-class ladders above the class ceiling and curated route exceptions", () => {
    const acetylfentanyl = {
      slug: "acetylfentanyl",
      dosage: {
        routes: [
          { route: "Insufflated", dose_ranges: { light: range(1, 3, "mg"), moderate: range(3, 5, "mg") } },
          { route: "Oral", dose_ranges: { light: range(500, 1500, "µg") } },
        ],
      },
    };
    const findings = detectPotencyFlags(acetylfentanyl);
    expect(findings.map((item) => [item.route, item.kind])).toEqual([
      ["Insufflated", "above-class-ceiling"],
      ["Oral", "curated-route-exception"],
    ]);
    const microgram = detectPotencyFlags({ slug: "fentanyl", dosage: { routes: [{ route: "Intranasal", dose_ranges: { light: range(25, 50, "µg") } }] } });
    expect(microgram).toEqual([]);
    const dmt = detectPotencyFlags({ slug: "5-meo-dmt", dosage: { routes: [{ route: "Oral", dose_ranges: { light: range(5, 8, "mg") } }] } });
    expect(dmt.map((item) => item.kind)).toEqual(["curated-route-exception"]);
  });
});

describe("write guard", () => {
  const base = {
    NODE_ENV: "test",
    DATA_BACKEND: "postgres",
    TARGET_POSTGRES_URL: "postgresql://localhost/test-deployment",
    DATA_ADMIN_KEY: "test-token",
  } as NodeJS.ProcessEnv;
  const quiet = { log: vi.fn() };

  it("refuses --write while writes are frozen, before any read", async () => {
    const createClient = vi.fn();
    await expect(runRepairChemistryDoseHygiene(
      ["--write", "--confirm-write=repair-chemistry-dose-hygiene", "--expected-deployment=localhost/test-deployment"],
      { env: { ...base, DATA_WRITES_FROZEN: "1" } as NodeJS.ProcessEnv, logger: quiet, createClient },
    )).rejects.toThrow(/frozen/i);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("refuses --write without the confirmation phrase and deployment, before any read", async () => {
    const createClient = vi.fn();
    await expect(runRepairChemistryDoseHygiene(["--write"], { env: base, logger: quiet, createClient })).rejects.toThrow(/--confirm-write=repair-chemistry-dose-hygiene/);
    await expect(runRepairChemistryDoseHygiene(["--write", "--confirm-write=repair-chemistry-dose-hygiene"], { env: base, logger: quiet, createClient })).rejects.toThrow(/--expected-deployment=localhost\/test-deployment/);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("refuses a remote write whose POSTGRES_IMPORT_CONFIRM names another host", async () => {
    const createClient = vi.fn();
    const env = { ...base, TARGET_POSTGRES_URL: "postgresql://db.example.com/dosewiki", POSTGRES_IMPORT_CONFIRM: "other.example.com" } as NodeJS.ProcessEnv;
    await expect(runRepairChemistryDoseHygiene(
      ["--write", "--confirm-write=repair-chemistry-dose-hygiene", "--expected-deployment=db.example.com/dosewiki"],
      { env, logger: quiet, createClient },
    )).rejects.toThrow(/POSTGRES_IMPORT_CONFIRM must equal db\.example\.com/);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("writes through articleLifecycle with the loaded baseHash and leaves editorial_review alone", async () => {
    const article = {
      id: "etizolam",
      slug: "etizolam",
      title: "Etizolam",
      editorial_review: { status: "completed" },
      identification: {
        common_name: "Etizolam",
        substitutive_name: "",
        iupac_name: "",
        alternative_names: [],
        smiles: ETIZOLAM,
        inchi_key: "",
        cas_number: "",
        molecular_formula: "C17H15C",
        molecular_weight: "",
        skeletal_structure_image: "",
        botanical_name: "",
      },
    };
    const mutation = vi.fn(async (_fn: unknown, _args: unknown) => ({ ok: true }));
    const query = vi.fn(async (_fn: unknown, args: { slug: string; apiKey?: string }) => (args.apiKey ? { article, baseHash: "hash-1" } : article));
    const updateAudit = vi.fn();
    const writeAudit = vi.fn(() => ({ path: "/tmp/audit.json", entry: {} }));
    const result = await runRepairChemistryDoseHygiene(
      ["--write", "--slug=etizolam", "--only=formula", "--confirm-write=repair-chemistry-dose-hygiene", "--expected-deployment=localhost/test-deployment"],
      { env: base, logger: quiet, createClient: () => ({ query, mutation }) as never, writeAudit: writeAudit as never, updateAudit: updateAudit as never },
    );
    expect(result.wrote).toBe(1);
    expect(mutation).toHaveBeenCalledTimes(1);
    const sent = mutation.mock.calls[0][1] as { baseHash: string; article: typeof article; action: string };
    expect(sent.baseHash).toBe("hash-1");
    expect(sent.action).toBe("publish");
    expect(sent.article.identification.molecular_formula).toBe("C17H15ClN4S");
    expect(sent.article.editorial_review).toEqual({ status: "completed" });
  });
});
