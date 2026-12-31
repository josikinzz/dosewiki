import faSubstanceNames from "../../data/i18n/substance-names/fa.json";

const SUBSTANCE_NAMES_BY_LOCALE: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  fa: faSubstanceNames,
};

export function localizedSubstanceName(
  locale: string | null | undefined,
  slug: string | null | undefined,
  fallback: string,
): string {
  if (!locale || !slug) return fallback;
  const table = SUBSTANCE_NAMES_BY_LOCALE[locale];
  if (!table) return fallback;
  const normalized = slug.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(table, normalized)
    ? table[normalized]
    : fallback;
}
