import { buildFieldPath } from "../../src/data/schema/fieldPath";

export const DOSE_TIERS = ["threshold", "light", "moderate", "strong", "heavy"] as const;
export type DoseTier = (typeof DOSE_TIERS)[number];

export type DoseRangeLike = { min?: number | null; max?: number | null; unit?: string };
export type DosageRouteLike = { route?: string; dose_ranges?: Partial<Record<string, DoseRangeLike>> };
export type BindingSiteLike = { target?: string; tag?: string; affinity?: string; efficacy?: string };
export type HygieneArticle = {
  slug?: string;
  title?: string;
  identification?: { smiles?: string; molecular_formula?: string; inchi_key?: string };
  classification?: { chemical_class?: string[]; psychoactive_class?: string[] };
  dosage?: { routes?: DosageRouteLike[] };
  pharmacology?: { binding_sites?: BindingSiteLike[] };
  editorial_review?: { status?: string } | null;
};

export type FormulaComputer = (smiles: string) => FormulaComputation;
export type FormulaComputation =
  | { ok: true; formula: string; reason?: undefined }
  | { ok: false; formula?: undefined; reason: string };

export type HygieneEdit = {
  slug: string;
  kind: "formula" | "unit";
  path: string;
  before: unknown;
  after: unknown;
  reason: string;
};

export type FormulaReview = {
  slug: string;
  current: string;
  computed: string | null;
  reason: string;
};

export type MixedUnitFinding = { slug: string; route: string; routeIndex: number; units: string[]; reason: string };
export type TierOrderFinding = { slug: string; route: string; routeIndex: number; detail: string; unitsDiffer: boolean };
export type BindingFinding = { slug: string; kind: "duplicate-target" | "citation-marker" | "tag-efficacy-conflict"; detail: string };
export type PotencyFinding = { slug: string; route: string; kind: "above-class-ceiling" | "milligram-ladder" | "curated-route-exception" | "non-mass-unit"; detail: string };
export type SharedStructureFinding = { key: string; slugs: string[] };

export type HygienePlan = {
  edits: HygieneEdit[];
  formulaReviews: FormulaReview[];
  mixedUnits: MixedUnitFinding[];
  tierOrder: TierOrderFinding[];
  binding: BindingFinding[];
  potency: PotencyFinding[];
  sharedStructures: SharedStructureFinding[];
  reviewedSlugs: string[];
};

const SUBSCRIPT_DIGITS: Record<string, string> = {
  "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4",
  "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9",
};
const FORMULA_GRAMMAR = /^(?:[A-Z][a-z]?\d*)+$/;
const ELEMENT_TOKEN = /([A-Z][a-z]?)(\d*)/g;
const ISOTOPE_SYMBOLS = new Set(["D", "T"]);

export function normalizeFormulaText(value: string): string {
  return value.replace(/[₀-₉]/g, (digit) => SUBSCRIPT_DIGITS[digit]).replace(/\s+/g, "");
}

export function parseFormulaCounts(formula: string): Map<string, number> | null {
  if (!FORMULA_GRAMMAR.test(formula)) return null;
  const counts = new Map<string, number>();
  for (const [, symbol, digits] of formula.matchAll(ELEMENT_TOKEN)) {
    counts.set(symbol, (counts.get(symbol) ?? 0) + (digits ? Number(digits) : 1));
  }
  return counts;
}

export function hillFormula(counts: Map<string, number>): string {
  const format = (symbol: string) => {
    const count = counts.get(symbol) ?? 0;
    return count === 1 ? symbol : `${symbol}${count}`;
  };
  const symbols = [...counts.keys()].filter((symbol) => (counts.get(symbol) ?? 0) > 0);
  if (!counts.get("C")) return symbols.sort().map(format).join("");
  const rest = symbols.filter((symbol) => symbol !== "C" && symbol !== "H").sort();
  return ["C", ...(counts.get("H") ? ["H"] : []), ...rest].map(format).join("");
}

type OclMolecule = {
  getMolecularFormula(): { formula: string };
  getAllAtoms(): number;
  getAtomCharge(atom: number): number;
  getAtomMass?(atom: number): number;
};
export type OclLike = { Molecule: { fromSmiles(smiles: string): OclMolecule } };

export function createFormulaComputer(ocl: OclLike): FormulaComputer {
  return (smiles: string) => {
    const trimmed = smiles.trim();
    if (!trimmed) return { ok: false, reason: "SMILES is empty" };
    if (trimmed.includes(".")) return { ok: false, reason: "SMILES has more than one fragment (salt or mixture); choose the parent formula by hand" };
    let molecule: OclMolecule;
    try {
      molecule = ocl.Molecule.fromSmiles(trimmed);
    } catch (error) {
      return { ok: false, reason: `SMILES did not parse: ${error instanceof Error ? error.message : String(error)}` };
    }
    for (let atom = 0; atom < molecule.getAllAtoms(); atom += 1) {
      if (molecule.getAtomCharge(atom) !== 0) return { ok: false, reason: "SMILES carries a formal charge; choose the neutral or salt formula by hand" };
      if (molecule.getAtomMass && molecule.getAtomMass(atom) !== 0) return { ok: false, reason: "SMILES carries an isotope label" };
    }
    const counts = parseFormulaCounts(molecule.getMolecularFormula().formula);
    if (!counts || counts.size === 0) return { ok: false, reason: "openchemlib returned a formula outside the element grammar" };
    if ([...counts.keys()].some((symbol) => ISOTOPE_SYMBOLS.has(symbol))) return { ok: false, reason: "SMILES carries an isotope label" };
    return { ok: true, formula: hillFormula(counts) };
  };
}

export type FormulaVerdict =
  | { action: "none" }
  | { action: "repair"; reason: "empty" | "truncated" | "prose" }
  | { action: "review"; reason: string };

function looksLikeProse(value: string): boolean {
  return /[a-z]{3,}/.test(value) || /\s\S+\s/.test(value.trim()) || value.length > 60;
}

export function classifyFormula(current: string, computed: string): FormulaVerdict {
  const raw = typeof current === "string" ? current : "";
  if (!raw.trim()) return { action: "repair", reason: "empty" };
  const normalized = normalizeFormulaText(raw);
  const counts = parseFormulaCounts(normalized);
  if (!counts) {
    if (looksLikeProse(raw)) return { action: "repair", reason: "prose" };
    return { action: "review", reason: "formula is outside the plain element grammar (salt, hydrate, charge or notation); compare by hand" };
  }
  if (normalized === computed) return { action: "none" };
  if (hillFormula(counts) === computed) return { action: "review", reason: "same composition in non-Hill order" };
  const next = computed.charAt(normalized.length);
  const cutMidSymbol = computed.startsWith(normalized) && (/^[a-z]$/.test(next) || /^[A-Z][a-z]?$/.test(normalized));
  if (cutMidSymbol) return { action: "repair", reason: "truncated" };
  return { action: "review", reason: "formula disagrees with the SMILES; one of them is wrong" };
}

const UNIT_SPELLINGS: Record<string, string> = {
  "µg": "µg",
  "μg": "µg",
  ug: "µg",
  mcg: "µg",
  mg: "mg",
  g: "g",
  ng: "ng",
  ml: "mL",
};
const MICROGRAMS_PER_UNIT: Record<string, number> = { ng: 0.001, "µg": 1, mg: 1000, g: 1_000_000 };

export function canonicalUnit(unit: string): string | null {
  return UNIT_SPELLINGS[unit.trim().toLowerCase()] ?? null;
}

function unitKey(unit: string): string {
  return canonicalUnit(unit) ?? unit.trim();
}

function isPopulated(range: DoseRangeLike | undefined): range is DoseRangeLike {
  return !!range && (typeof range.min === "number" || typeof range.max === "number");
}

function rangeUnit(range: DoseRangeLike): string {
  return typeof range.unit === "string" ? range.unit : "";
}

export function planRouteUnitRepair(slug: string, route: DosageRouteLike, routeIndex: number): { edits: HygieneEdit[]; finding: MixedUnitFinding | null } {
  const ranges = route.dose_ranges ?? {};
  const populated = DOSE_TIERS.map((tier) => [tier, ranges[tier]] as const).filter(([, range]) => isPopulated(range) && rangeUnit(range).trim());
  const spellings = [...new Set(populated.map(([, range]) => rangeUnit(range)))];
  if (spellings.length <= 1) return { edits: [], finding: null };
  const routeName = route.route ?? `#${routeIndex}`;
  const keys = [...new Set(spellings.map(unitKey))];
  const canonical = keys.length === 1 ? canonicalUnit(spellings[0]) : null;
  if (!canonical) {
    return {
      edits: [],
      finding: {
        slug,
        route: routeName,
        routeIndex,
        units: spellings,
        reason: keys.length === 1
          ? "spellings differ but are not a recognised unit; settle the unit by hand"
          : "different units in one ladder; a magnitude conversion needs a human decision and is never automatic",
      },
    };
  }
  const edits: HygieneEdit[] = [];
  for (const tier of DOSE_TIERS) {
    const range = ranges[tier];
    if (!range || typeof range.unit !== "string" || range.unit === canonical || canonicalUnit(range.unit) !== canonical) continue;
    edits.push({
      slug,
      kind: "unit",
      path: buildFieldPath("dosage", "routes", routeIndex, "dose_ranges", tier, "unit"),
      before: range.unit,
      after: canonical,
      reason: `route ${routeName} mixes ${spellings.map((spelling) => JSON.stringify(spelling)).join(" and ")}; one spelling of ${canonical}`,
    });
  }
  return { edits, finding: null };
}

function micrograms(value: number, unit: string): number | null {
  const canonical = canonicalUnit(unit);
  const factor = canonical ? MICROGRAMS_PER_UNIT[canonical] : undefined;
  return factor === undefined ? null : value * factor;
}

function describe(tier: string, bound: "min" | "max", range: DoseRangeLike): string {
  return `${tier}.${bound} ${range[bound]} ${rangeUnit(range)}`.trim();
}

export function detectTierOrder(slug: string, route: DosageRouteLike, routeIndex: number): TierOrderFinding[] {
  const ranges = route.dose_ranges ?? {};
  const routeName = route.route ?? `#${routeIndex}`;
  const findings: TierOrderFinding[] = [];
  const populated = DOSE_TIERS.map((tier) => [tier, ranges[tier]] as const).filter(([, range]) => isPopulated(range));
  for (const [tier, range] of populated) {
    if (typeof range.min === "number" && typeof range.max === "number" && range.min > range.max) {
      findings.push({ slug, route: routeName, routeIndex, detail: `${describe(tier, "min", range)} > ${describe(tier, "max", range)}`, unitsDiffer: false });
    }
  }
  for (let index = 1; index < populated.length; index += 1) {
    const [lowerTier, lower] = populated[index - 1];
    const [upperTier, upper] = populated[index];
    const lowerBound: "min" | "max" = typeof lower.max === "number" ? "max" : "min";
    const upperBound: "min" | "max" = typeof upper.min === "number" ? "min" : "max";
    const lowerValue = lower[lowerBound] as number;
    const upperValue = upper[upperBound] as number;
    const unitsDiffer = unitKey(rangeUnit(lower)) !== unitKey(rangeUnit(upper));
    let overlaps: boolean;
    if (unitsDiffer) {
      const a = micrograms(lowerValue, rangeUnit(lower));
      const b = micrograms(upperValue, rangeUnit(upper));
      overlaps = a === null || b === null ? lowerValue > upperValue : a > b;
    } else {
      overlaps = lowerValue > upperValue;
    }
    if (overlaps) {
      findings.push({
        slug,
        route: routeName,
        routeIndex,
        detail: `${describe(lowerTier, lowerBound, lower)} > ${describe(upperTier, upperBound, upper)}`,
        unitsDiffer,
      });
    }
  }
  return findings;
}

const CITATION_MARKER = /\[(?:cite:[^\]]*|citation[\s-]needed|\d+(?:\s*[,–-]\s*\d+)*)\]/gi;

export function stripCitationMarkers(target: string): string {
  return target.replace(CITATION_MARKER, "").replace(/\s+/g, " ").trim();
}

function role(text: string | undefined): "antagonist" | "agonist" | null {
  if (!text) return null;
  if (/antagonis/i.test(text)) return "antagonist";
  if (/agonis/i.test(text)) return "agonist";
  return null;
}

export function detectBindingArtifacts(slug: string, sites: BindingSiteLike[] | undefined): BindingFinding[] {
  if (!Array.isArray(sites)) return [];
  const findings: BindingFinding[] = [];
  const groups = new Map<string, number[]>();
  sites.forEach((site, index) => {
    const target = typeof site?.target === "string" ? site.target : "";
    const cleaned = stripCitationMarkers(target);
    if (cleaned !== target.trim()) {
      findings.push({ slug, kind: "citation-marker", detail: `binding_sites[${index}].target ${JSON.stringify(target)} -> ${JSON.stringify(cleaned)} (move the marker into reference_ids)` });
    }
    const key = cleaned.toLowerCase();
    if (key) groups.set(key, [...(groups.get(key) ?? []), index]);
    const tagRole = role(site?.tag);
    const efficacyRole = role(site?.efficacy);
    if (tagRole && efficacyRole && tagRole !== efficacyRole) {
      findings.push({ slug, kind: "tag-efficacy-conflict", detail: `binding_sites[${index}] ${JSON.stringify(cleaned)} tag ${JSON.stringify(site.tag)} vs efficacy ${JSON.stringify(site.efficacy)}` });
    }
  });
  for (const [key, indices] of groups) {
    if (indices.length > 1) findings.push({ slug, kind: "duplicate-target", detail: `${key} x${indices.length} at binding_sites[${indices.join(", ")}]` });
  }
  return findings;
}

export const FENTANYL_CLASS_CEILING_MG = 2;

export const CURATED_ROUTE_EXCEPTIONS: ReadonlyArray<{ slug: string; route: string; note: string }> = Object.freeze([
  { slug: "acetylfentanyl", route: "oral", note: "Piru removed this ladder as a curated exception with cited evidence (report 2026-12-08); re-derive it from a primary source on the microgram scale or remove it" },
  { slug: "furanylfentanyl", route: "insufflation", note: "Piru removed this ladder as a curated exception with cited evidence (report 2026-12-08); re-derive it from a primary source on the microgram scale or remove it" },
  { slug: "furanylfentanyl", route: "oral", note: "Piru removed this ladder as a curated exception with cited evidence (report 2026-12-08); re-derive it from a primary source on the microgram scale or remove it" },
  { slug: "5-meo-dmt", route: "oral", note: "Piru removed this route as a curated exception with cited evidence (report 2026-12-08); the ladder also has overlapping tiers. Confirm the route against a primary source or remove it" },
]);

const ROUTE_FAMILIES: Record<string, string> = {
  insufflated: "insufflation",
  insufflation: "insufflation",
  intranasal: "insufflation",
  nasal: "insufflation",
  snorted: "insufflation",
  smoked: "inhalation",
  vaporized: "inhalation",
  vaporised: "inhalation",
  inhaled: "inhalation",
  inhalation: "inhalation",
  oral: "oral",
  sublingual: "sublingual",
  buccal: "buccal",
  rectal: "rectal",
  intravenous: "intravenous",
  intramuscular: "intramuscular",
};

export function routeFamily(route: string | undefined): string {
  const head = (route ?? "").toLowerCase().replace(/\(.*$/, "").trim();
  return ROUTE_FAMILIES[head] ?? head;
}

export function isFentanylClass(article: HygieneArticle): boolean {
  if (/fentan[iy]l/i.test(article.slug ?? "")) return true;
  const classes = [...(article.classification?.chemical_class ?? [])];
  return classes.some((entry) => /anilidopiperidine|fentan[iy]l/i.test(entry));
}

export function detectPotencyFlags(article: HygieneArticle): PotencyFinding[] {
  const slug = article.slug ?? "";
  const findings: PotencyFinding[] = [];
  const routes = article.dosage?.routes ?? [];
  if (isFentanylClass(article)) {
    routes.forEach((route, routeIndex) => {
      const routeName = route.route ?? `#${routeIndex}`;
      const ranges = route.dose_ranges ?? {};
      let aboveCeiling: string[] = [];
      let milligram = false;
      for (const tier of DOSE_TIERS) {
        const range = ranges[tier];
        if (!isPopulated(range)) continue;
        const unit = rangeUnit(range);
        if (canonicalUnit(unit) === "mg") milligram = true;
        for (const bound of ["min", "max"] as const) {
          const value = range[bound];
          if (typeof value !== "number") continue;
          const ug = micrograms(value, unit);
          if (ug === null) {
            findings.push({ slug, route: routeName, kind: "non-mass-unit", detail: `${describe(tier, bound, range)} is not a mass unit` });
            continue;
          }
          if (ug > FENTANYL_CLASS_CEILING_MG * 1000) aboveCeiling = [...aboveCeiling, describe(tier, bound, range)];
        }
      }
      if (aboveCeiling.length > 0) {
        findings.push({ slug, route: routeName, kind: "above-class-ceiling", detail: `fentanyl-class ladder above the ${FENTANYL_CLASS_CEILING_MG} mg class ceiling (mg likely written for µg): ${aboveCeiling.join(", ")}` });
      } else if (milligram) {
        findings.push({ slug, route: routeName, kind: "milligram-ladder", detail: "fentanyl-class ladder written in mg; confirm the scale against a primary source" });
      }
    });
  }
  for (const exception of CURATED_ROUTE_EXCEPTIONS) {
    if (exception.slug !== slug) continue;
    routes.forEach((route, routeIndex) => {
      if (routeFamily(route.route) !== exception.route) return;
      const populated = DOSE_TIERS.some((tier) => isPopulated(route.dose_ranges?.[tier]));
      if (!populated) return;
      findings.push({ slug, route: route.route ?? `#${routeIndex}`, kind: "curated-route-exception", detail: exception.note });
    });
  }
  return findings;
}

export type PlanOptions = {
  computeFormula: FormulaComputer;
  structureKey?: (smiles: string) => string | null;
  repairs?: { formula: boolean; units: boolean };
};

export function planHygiene(articles: HygieneArticle[], options: PlanOptions): HygienePlan {
  const repairs = options.repairs ?? { formula: true, units: true };
  const plan: HygienePlan = { edits: [], formulaReviews: [], mixedUnits: [], tierOrder: [], binding: [], potency: [], sharedStructures: [], reviewedSlugs: [] };
  const structures = new Map<string, string[]>();
  for (const article of articles) {
    const slug = article.slug ?? "";
    if (!slug) continue;
    if (article.editorial_review?.status === "completed") plan.reviewedSlugs.push(slug);
    const smiles = typeof article.identification?.smiles === "string" ? article.identification.smiles.trim() : "";
    if (smiles) {
      const current = typeof article.identification?.molecular_formula === "string" ? article.identification.molecular_formula : "";
      const computed = options.computeFormula(smiles);
      if (!computed.ok) {
        if (!current.trim() || !parseFormulaCounts(normalizeFormulaText(current))) {
          plan.formulaReviews.push({ slug, current, computed: null, reason: computed.reason });
        }
      } else {
        const verdict = classifyFormula(current, computed.formula);
        if (verdict.action === "repair" && repairs.formula) {
          plan.edits.push({ slug, kind: "formula", path: "identification.molecular_formula", before: current, after: computed.formula, reason: verdict.reason });
        } else if (verdict.action === "review") {
          plan.formulaReviews.push({ slug, current, computed: computed.formula, reason: verdict.reason });
        }
      }
      const key = options.structureKey?.(smiles) ?? null;
      if (key) structures.set(key, [...(structures.get(key) ?? []), slug]);
    }
    (article.dosage?.routes ?? []).forEach((route, routeIndex) => {
      const { edits, finding } = planRouteUnitRepair(slug, route, routeIndex);
      if (repairs.units) plan.edits.push(...edits);
      if (finding) plan.mixedUnits.push(finding);
      plan.tierOrder.push(...detectTierOrder(slug, route, routeIndex));
    });
    plan.binding.push(...detectBindingArtifacts(slug, article.pharmacology?.binding_sites));
    plan.potency.push(...detectPotencyFlags(article));
  }
  for (const [key, slugs] of structures) {
    if (slugs.length > 1) plan.sharedStructures.push({ key, slugs });
  }
  return plan;
}
