import ceilingTable from "../../../data/verification/dose-class-ceilings.json";
import { doseMilligrams, durationMinutes, foldDoseUnit, isMassUnit } from "./units";
import { smilesMatchesScaffold, storedFormulaMatchesSmiles } from "./molecule";

export type GateIssue = { path: string; message: string };

type Range = { min?: number | null; max?: number | null; unit?: string } | null | undefined;

type DosageRouteLike = {
  route?: string;
  dose_ranges?: Record<string, Range> | null;
  reference_ids?: string[] | null;
};

type DurationRouteLike = {
  route?: string;
  stages?: Record<string, Range> | null;
  reference_ids?: string[] | null;
};

type ReferenceLike = { id?: string; sourceType?: string | null };

type ArticleLike = {
  title?: string;
  slug?: string;
  identification?: { smiles?: string; inchi_key?: string; molecular_formula?: string } | null;
  classification?: { chemical_class?: string[] } | null;
  references?: ReferenceLike[] | null;
};

type ExemptSubstance = { slug?: string; inchi_key?: string };
type Ceiling = {
  class_context: string;
  max_tier_mg: number;
  scaffold_smiles: string;
  class_aliases: string[];
  exempt_substances?: ExemptSubstance[];
};

const DOSE_TIERS: Array<readonly [string, string]> = [
  ["threshold", "Threshold"],
  ["light", "Light"],
  ["moderate", "Moderate"],
  ["strong", "Strong"],
  ["heavy", "Heavy"],
];

const ABSORPTION_ROUTES = new Set([
  "oral",
  "sublingual",
  "buccal",
  "rectal",
  "transdermal",
  "insufflated",
]);

const CEILINGS = ceilingTable.gates as Ceiling[];
const BYPASS_SOURCE_TYPES = new Set(ceilingTable.bypass_source_types as string[]);

function populated(range: Range): range is { min?: number | null; max?: number | null; unit?: string } {
  return !!range && (typeof range.min === "number" || typeof range.max === "number");
}

function lowestBound(range: { min?: number | null; max?: number | null }): number {
  return typeof range.min === "number" ? range.min : (range.max as number);
}

function comparable(value: number, unit: string | undefined): number | null {
  if (isMassUnit(unit)) return doseMilligrams(value, unit);
  return value;
}

export function ladderIssue(doseRanges: Record<string, Range> | null | undefined, path: string): GateIssue | null {
  const tiers = DOSE_TIERS.map(([tier, label]) => ({ tier, label, range: doseRanges?.[tier] })).filter((entry) => populated(entry.range));
  if (tiers.length < 2) return null;
  const units = new Set(tiers.map((entry) => foldDoseUnit(entry.range!.unit)));
  if (units.size > 1) return null;
  for (const bound of ["min", "max"] as const) {
    let previous: { label: string; value: number } | null = null;
    for (const entry of tiers) {
      const raw = entry.range![bound];
      if (typeof raw !== "number") continue;
      const value = comparable(raw, entry.range!.unit);
      if (value === null) continue;
      if (previous && value < previous.value) {
        const unit = (entry.range!.unit ?? "").trim();
        return {
          path: `${path}.dose_ranges`,
          message: `Dose tiers must rise from threshold to heavy. ${entry.label} starts at ${raw} ${unit}, below ${previous.label}. Reorder the tiers or fix the values.`,
        };
      }
      previous = { label: entry.label, value };
    }
  }
  return null;
}

export function absorptionFloorIssue(route: DurationRouteLike, path: string): GateIssue | null {
  const key = (route.route ?? "").trim().toLowerCase();
  if (!ABSORPTION_ROUTES.has(key)) return null;
  for (const [stage, label] of [["onset", "Onset"], ["come_up", "Come-up"]] as const) {
    const range = route.stages?.[stage];
    if (!populated(range)) continue;
    const minutes = durationMinutes(lowestBound(range), range.unit);
    if (minutes !== null && minutes < 1) {
      return {
        path: `${path}.stages.${stage}`,
        message: `${label} on the ${key} route cannot be under one minute. A dose taken by this route takes at least a minute to act, so this reads as a unit error.`,
      };
    }
  }
  return null;
}

function bypassed(route: DosageRouteLike, references: ReferenceLike[]): boolean {
  const ids = new Set(route.reference_ids ?? []);
  if (ids.size === 0) return false;
  return references.some((reference) => reference.id !== undefined && ids.has(reference.id) && BYPASS_SOURCE_TYPES.has(reference.sourceType ?? ""));
}

function exempt(article: ArticleLike, ceiling: Ceiling): boolean {
  const slug = (article.slug ?? "").toLowerCase();
  const inchiKey = article.identification?.inchi_key ?? "";
  return (ceiling.exempt_substances ?? []).some((entry) => (entry.slug !== undefined && entry.slug.toLowerCase() === slug) || (entry.inchi_key !== undefined && entry.inchi_key === inchiKey));
}

function inClass(article: ArticleLike, ceiling: Ceiling): boolean {
  const smiles = article.identification?.smiles?.trim() ?? "";
  if (smiles) return smilesMatchesScaffold(smiles, ceiling.scaffold_smiles);
  const classes = (article.classification?.chemical_class ?? []).map((value) => value.toLowerCase());
  return classes.some((value) => ceiling.class_aliases.some((alias) => value.includes(alias)));
}

function ceilingTierIssue(article: ArticleLike, ceiling: Ceiling, route: DosageRouteLike, path: string): GateIssue | null {
  const name = (article.title ?? article.slug ?? "This substance").trim() || "This substance";
  for (const [tier, label] of DOSE_TIERS) {
    const range = route.dose_ranges?.[tier];
    if (!populated(range)) continue;
    const unit = (range.unit ?? "").trim();
    if (!isMassUnit(range.unit)) {
      return {
        path: `${path}.dose_ranges`,
        message: `${name} belongs to a class dosed in micrograms, so its ${label.toLowerCase()} tier must be written in mg, µg, or g to be checked against the ${ceiling.max_tier_mg} mg class ceiling, not in "${unit || "no unit"}".`,
      };
    }
    for (const bound of ["min", "max"] as const) {
      const raw = range[bound];
      if (typeof raw !== "number") continue;
      const milligrams = doseMilligrams(raw, range.unit);
      if (milligrams !== null && milligrams > ceiling.max_tier_mg) {
        return {
          path: `${path}.dose_ranges`,
          message: `${name} belongs to a class dosed in micrograms, so its ${label.toLowerCase()} tier at ${raw} ${unit} is above the ${ceiling.max_tier_mg} mg class ceiling. Fix the unit, or cite a primary source on this route to record a genuine milligram dose.`,
        };
      }
    }
  }
  return null;
}

export function classCeilingIssue(article: ArticleLike, route: DosageRouteLike, path: string): GateIssue | null {
  const references = article.references ?? [];
  for (const ceiling of CEILINGS) {
    if (!inClass(article, ceiling) || exempt(article, ceiling) || bypassed(route, references)) continue;
    const issue = ceilingTierIssue(article, ceiling, route, path);
    if (issue) return issue;
  }
  return null;
}

export function newMembershipCeilingIssue(before: ArticleLike, article: ArticleLike, route: DosageRouteLike, path: string): GateIssue | null {
  const references = article.references ?? [];
  for (const ceiling of CEILINGS) {
    if (!inClass(article, ceiling) || inClass(before, ceiling) || exempt(article, ceiling) || bypassed(route, references)) continue;
    const issue = ceilingTierIssue(article, ceiling, route, path);
    if (issue) return issue;
  }
  return null;
}

export function formulaIssue(article: ArticleLike): GateIssue | null {
  const smiles = article.identification?.smiles?.trim() ?? "";
  const formula = article.identification?.molecular_formula?.trim() ?? "";
  if (!smiles || !formula) return null;
  const matches = storedFormulaMatchesSmiles(formula, smiles);
  if (matches === false) {
    return {
      path: "identification.molecular_formula",
      message: `The molecular formula ${formula} does not match the structure drawn by the SMILES. Correct the formula or the SMILES so they agree.`,
    };
  }
  return null;
}

export function dosageRouteGateIssue(article: ArticleLike, route: DosageRouteLike, path: string): GateIssue | null {
  return ladderIssue(route.dose_ranges, path) ?? classCeilingIssue(article, route, path);
}
