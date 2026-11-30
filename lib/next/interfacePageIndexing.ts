import coverage from "../../src/i18n/catalogCoverage.generated.json";
import { isEffectIndex } from "../../src/config/siteFlavor";
import { LOCALE_REGISTRY, PUBLIC_LOCALES } from "../../src/i18n/localeRegistry.mjs";
import { isInterfaceServedInLocale, type UiCatalogCoverageSummary } from "../translation/uiCatalogCoverage";
import { LOCALIZED_ROUTE_FAMILIES, localizedRecordRoutePath, type LiveLocale } from "./localeHostPolicy";

const ENGLISH_ORIGIN = `https://${LOCALE_REGISTRY.en.publicHost}`;

export const INTERFACE_NOINDEX_PATHS: Readonly<Record<string, string>> = {
  "/search": "the English search page is noindex and disallowed in robots.txt",
  "/changes": "the page body is the English edit log, not interface text",
};

const INTERFACE_DETAIL_KINDS: ReadonlySet<string> = new Set([
  "category",
  "effect-category",
  "chemical-class",
  "replication-artist",
  "psychoactive-summary",
]);

const INTERFACE_INDEX_PATHS: ReadonlySet<string> = new Set(
  LOCALIZED_ROUTE_FAMILIES.indexes.filter((path) => !(path in INTERFACE_NOINDEX_PATHS)),
);

export const INTERFACE_INDEXABLE_LOCALES: readonly string[] = PUBLIC_LOCALES
  .filter((locale) => isInterfaceServedInLocale((coverage as UiCatalogCoverageSummary)[locale.code]))
  .map((locale) => locale.code);

const PROBE_LOCALE: LiveLocale = { code: PUBLIC_LOCALES[0].code, pathPrefix: "/_", htmlLang: "" };

export function mirrorUrl(code: string, pathname: string): string | null {
  const locale = PUBLIC_LOCALES.find((entry) => entry.code === code);
  return locale ? new URL(pathname, `https://${locale.publicHost}`).toString() : null;
}

export function hreflangAlternates(pathname: string, locales: readonly string[]): Record<string, string> | undefined {
  const english = new URL(pathname, ENGLISH_ORIGIN).toString();
  const languages: Record<string, string> = { [LOCALE_REGISTRY.en.htmlLanguage]: english };
  for (const code of locales) {
    const url = mirrorUrl(code, pathname);
    const identity = PUBLIC_LOCALES.find((entry) => entry.code === code);
    if (url && identity) languages[identity.htmlLanguage] = url;
  }
  if (Object.keys(languages).length < 2) return undefined;
  return { ...languages, "x-default": english };
}

export function isLocalizedInterfacePath(pathname: string): boolean {
  if (INTERFACE_INDEX_PATHS.has(pathname)) return true;
  const detail = localizedRecordRoutePath(PROBE_LOCALE, pathname);
  return detail !== null && INTERFACE_DETAIL_KINDS.has(detail.kind);
}

export function interfacePageAlternates(pathname: string): Record<string, string> | undefined {
  if (isEffectIndex() || !isLocalizedInterfacePath(pathname)) return undefined;
  return hreflangAlternates(pathname, INTERFACE_INDEXABLE_LOCALES);
}

export function interfacePageIndexing(
  pathname: string,
  requestLocale: string,
): { indexable?: true; canonicalUrl?: string; languages?: Record<string, string> } {
  const languages = interfacePageAlternates(pathname);
  if (!languages) return {};
  if (requestLocale === LOCALE_REGISTRY.en.code) return { languages };
  if (!INTERFACE_INDEXABLE_LOCALES.includes(requestLocale)) return {};
  const canonicalUrl = mirrorUrl(requestLocale, pathname);
  return canonicalUrl ? { indexable: true, canonicalUrl, languages } : {};
}
