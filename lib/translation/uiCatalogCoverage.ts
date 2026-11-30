export type UiCatalogCoverageEntry = { total: number; translated: number };

export type UiCatalogCoverageSummary = Record<string, UiCatalogCoverageEntry>;

export const INTERFACE_SERVED_SHARE = { numerator: 99, denominator: 100 } as const;

export function summarizeUiCatalogCoverage(
  inventory: Readonly<Record<string, { catalogKey: string }>>,
  catalogs: Readonly<Record<string, Readonly<Record<string, string>>>>,
): UiCatalogCoverageSummary {
  const keys = [...new Set(Object.values(inventory).map((entry) => entry.catalogKey))];
  return Object.fromEntries(Object.keys(catalogs).sort().map((locale) => {
    const catalog = catalogs[locale];
    const translated = keys.filter((key) => Boolean(catalog[key]?.trim())).length;
    return [locale, { total: keys.length, translated }];
  }));
}

export function isInterfaceServedInLocale(entry: UiCatalogCoverageEntry | undefined): boolean {
  if (!entry || entry.total <= 0) return false;
  return entry.translated * INTERFACE_SERVED_SHARE.denominator >= entry.total * INTERFACE_SERVED_SHARE.numerator;
}
