import { slugify } from "@/utils/slug";

import chemicalClassAliases from "./chemicalClassAliases.generated.json";

const aliasToKey = new Map<string, string>(Object.entries(chemicalClassAliases.aliases));

export const CHEMICAL_CLASS_KEYS: readonly string[] = chemicalClassAliases.keys;

export function resolveChemicalClassKey(label: string): string | null {
  return aliasToKey.get(slugify(label)) ?? null;
}
