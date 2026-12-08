import * as OCL from "openchemlib";

export type ElementCounts = Record<string, number>;

const fragmentCache = new Map<string, OCL.Molecule | null>();

function molecule(smiles: string): OCL.Molecule | null {
  const trimmed = smiles.trim();
  if (!trimmed) return null;
  try {
    return OCL.Molecule.fromSmiles(trimmed);
  } catch {
    return null;
  }
}

function scaffold(scaffoldSmiles: string): OCL.Molecule | null {
  if (fragmentCache.has(scaffoldSmiles)) return fragmentCache.get(scaffoldSmiles) ?? null;
  const parsed = molecule(scaffoldSmiles);
  if (parsed) parsed.setFragment(true);
  fragmentCache.set(scaffoldSmiles, parsed);
  return parsed;
}

export function elementCounts(formula: string): ElementCounts | null {
  const head = formula.trim().replace(/\s+/g, "").split(/[·.*]/)[0];
  if (!head) return null;
  const counts: ElementCounts = {};
  const pattern = /([A-Z][a-z]?)(\d*)/g;
  let matched = false;
  let token: RegExpExecArray | null;
  while ((token = pattern.exec(head)) !== null) {
    if (token[0] === "") break;
    matched = true;
    const element = token[1];
    const amount = token[2] === "" ? 1 : Number.parseInt(token[2], 10);
    counts[element] = (counts[element] ?? 0) + amount;
  }
  return matched ? counts : null;
}

function sameCounts(left: ElementCounts, right: ElementCounts): boolean {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) {
    if ((left[key] ?? 0) !== (right[key] ?? 0)) return false;
  }
  return true;
}

export function smilesFormula(smiles: string): string | null {
  const parsed = molecule(smiles);
  if (!parsed) return null;
  try {
    return parsed.getMolecularFormula().formula;
  } catch {
    return null;
  }
}

export function storedFormulaMatchesSmiles(storedFormula: string, smiles: string): boolean | null {
  const computed = smilesFormula(smiles);
  if (!computed) return null;
  const computedCounts = elementCounts(computed);
  const storedCounts = elementCounts(storedFormula);
  if (!computedCounts || !storedCounts) return null;
  return sameCounts(storedCounts, computedCounts);
}

export function smilesMatchesScaffold(smiles: string, scaffoldSmiles: string): boolean {
  const target = molecule(smiles);
  const query = scaffold(scaffoldSmiles);
  if (!target || !query) return false;
  const searcher = new OCL.SSSearcher();
  searcher.setFragment(query);
  searcher.setMolecule(target);
  return searcher.isFragmentInMolecule();
}
