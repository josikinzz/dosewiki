import "server-only";

import type { Metadata } from "next";
import { isEffectIndex } from "../../src/config/siteFlavor";
import type { TranslationRecordKind } from "../translation/liveTranslation";
import {
  getIndexableTranslatedPages,
  getMirrorSitemapIndexablePages,
  indexableLocalesFor,
  servedLocalesForPage,
  translatedPagePath,
} from "../translation/pageIndexing";
import {
  hreflangAlternates,
  INTERFACE_INDEXABLE_LOCALES,
  interfacePageAlternates,
  isLocalizedInterfacePath,
  mirrorUrl,
} from "./interfacePageIndexing";
import type { LiveLocale } from "./localeHostPolicy";
import { getPublicRoutePlan, getPublicRouteSitemapPaths } from "./publicRoutePlan";
import type { PublicPageMetadataInput } from "./publicSite";

export { hreflangAlternates };

export const MIRROR_PAGE_DEFAULT_METADATA: Metadata = { robots: { index: false, follow: true } };

const failureLogged = { english: false, mirror: false };

async function withFallbackOnFailure<T>(surface: keyof typeof failureLogged, read: () => Promise<T>, fallback: T): Promise<T> {
  try {
    const value = await read();
    failureLogged[surface] = false;
    return value;
  } catch (error) {
    if (!failureLogged[surface]) {
      failureLogged[surface] = true;
      console.error(`[translated-page-indexing] ${surface}-indexing:failed`, {
        message: error instanceof Error ? error.message : String(error),
      });
    }
    return fallback;
  }
}

export async function englishPageAlternates(kind: TranslationRecordKind, slug: string, pathname: string) {
  if (isEffectIndex()) return undefined;
  return withFallbackOnFailure(
    "english",
    async () => hreflangAlternates(pathname, await indexableLocalesFor(kind, slug)),
    undefined,
  );
}

export async function translatedPageIndexing(
  kind: TranslationRecordKind,
  slug: string,
  locale: LiveLocale,
  pathname: string,
): Promise<Pick<PublicPageMetadataInput, "indexable" | "canonicalUrl" | "languages">> {
  const locales = await withFallbackOnFailure("mirror", () => servedLocalesForPage(kind, slug), []);
  if (!locales.includes(locale.code)) return {};
  return {
    indexable: true,
    canonicalUrl: mirrorUrl(locale.code, pathname) ?? undefined,
    languages: hreflangAlternates(pathname, locales),
  };
}

export async function translationAlternatesByPath(): Promise<Map<string, Record<string, string>>> {
  if (isEffectIndex()) return new Map();
  const localesByPath = new Map<string, string[]>();
  for (const page of await getIndexableTranslatedPages()) {
    const path = translatedPagePath(page.kind, page.slug);
    localesByPath.set(path, [...(localesByPath.get(path) ?? []), page.locale]);
  }
  const result = new Map<string, Record<string, string>>();
  for (const [path, locales] of localesByPath) {
    const languages = hreflangAlternates(path, locales);
    if (languages) result.set(path, languages);
  }
  return result;
}

export function englishSitemapAlternatesByPath(): Promise<Map<string, Record<string, string>>> {
  return withFallbackOnFailure("english", translationAlternatesByPath, new Map());
}

export function englishSitemapAlternates(
  pathname: string,
  recordAlternates: ReadonlyMap<string, Record<string, string>>,
): Record<string, string> | undefined {
  return recordAlternates.get(pathname) ?? interfacePageAlternates(pathname);
}

async function mirrorInterfaceSitemapPages(localeCode: string) {
  if (isEffectIndex() || !INTERFACE_INDEXABLE_LOCALES.includes(localeCode)) return [];
  const paths = getPublicRouteSitemapPaths(await getPublicRoutePlan()).filter(isLocalizedInterfacePath);
  return paths.flatMap((path) => {
    const url = mirrorUrl(localeCode, path);
    return url ? [{ url, languages: interfacePageAlternates(path) }] : [];
  });
}

export async function mirrorSitemapPages(localeCode: string): Promise<Array<{ url: string; languages: Record<string, string> | undefined }>> {
  const [pages, everyLocale, interfacePages] = await Promise.all([
    getMirrorSitemapIndexablePages(localeCode),
    getIndexableTranslatedPages(),
    mirrorInterfaceSitemapPages(localeCode),
  ]);
  const othersByPath = new Map<string, string[]>();
  for (const page of everyLocale) {
    if (page.locale === localeCode) continue;
    const path = translatedPagePath(page.kind, page.slug);
    othersByPath.set(path, [...(othersByPath.get(path) ?? []), page.locale]);
  }
  return [
    ...interfacePages,
    ...pages.flatMap((page) => {
      const path = translatedPagePath(page.kind, page.slug);
      const url = mirrorUrl(localeCode, path);
      return url ? [{ url, languages: hreflangAlternates(path, [localeCode, ...(othersByPath.get(path) ?? [])]) }] : [];
    }),
  ];
}
