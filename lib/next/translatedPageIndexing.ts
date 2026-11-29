import "server-only";

import type { Metadata } from "next";
import { isEffectIndex } from "../../src/config/siteFlavor";
import { LOCALE_REGISTRY, PUBLIC_LOCALES } from "../../src/i18n/localeRegistry.mjs";
import type { TranslationRecordKind } from "../translation/liveTranslation";
import {
  getIndexableTranslatedPages,
  getMirrorSitemapIndexablePages,
  indexableLocalesFor,
  isTranslatedPageFullyReviewed,
  translatedPagePath,
} from "../translation/pageIndexing";
import type { LiveLocale } from "./localeHostPolicy";
import type { PublicPageMetadataInput } from "./publicSite";

export const MIRROR_PAGE_DEFAULT_METADATA: Metadata = { robots: { index: false, follow: true } };

const ENGLISH_ORIGIN = `https://${LOCALE_REGISTRY.en.publicHost}`;

let englishAlternatesFailureLogged = false;

function mirrorUrl(code: string, pathname: string): string | null {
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

async function withoutEnglishAlternatesOnFailure<T>(read: () => Promise<T>, fallback: T): Promise<T> {
  try {
    const value = await read();
    englishAlternatesFailureLogged = false;
    return value;
  } catch (error) {
    if (!englishAlternatesFailureLogged) {
      englishAlternatesFailureLogged = true;
      console.error("[translated-page-indexing] english-alternates:failed", {
        message: error instanceof Error ? error.message : String(error),
      });
    }
    return fallback;
  }
}

export async function englishPageAlternates(kind: TranslationRecordKind, slug: string, pathname: string) {
  if (isEffectIndex()) return undefined;
  return withoutEnglishAlternatesOnFailure(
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
  if (!(await isTranslatedPageFullyReviewed(kind, slug, locale.code))) return {};
  const others = await indexableLocalesFor(kind, slug);
  return {
    indexable: true,
    canonicalUrl: mirrorUrl(locale.code, pathname) ?? undefined,
    languages: hreflangAlternates(pathname, [...new Set([locale.code, ...others])]),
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
  return withoutEnglishAlternatesOnFailure(translationAlternatesByPath, new Map());
}

export async function mirrorSitemapPages(localeCode: string): Promise<Array<{ url: string; languages: Record<string, string> | undefined }>> {
  const [pages, everyLocale] = await Promise.all([getMirrorSitemapIndexablePages(localeCode), getIndexableTranslatedPages()]);
  const othersByPath = new Map<string, string[]>();
  for (const page of everyLocale) {
    if (page.locale === localeCode) continue;
    const path = translatedPagePath(page.kind, page.slug);
    othersByPath.set(path, [...(othersByPath.get(path) ?? []), page.locale]);
  }
  return pages.flatMap((page) => {
    const path = translatedPagePath(page.kind, page.slug);
    const url = mirrorUrl(localeCode, path);
    return url ? [{ url, languages: hreflangAlternates(path, [localeCode, ...(othersByPath.get(path) ?? [])]) }] : [];
  });
}
