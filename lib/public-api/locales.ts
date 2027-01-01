import { PUBLIC_LOCALES } from "../../src/i18n/localeRegistry.mjs";
import {
  pageTranslationStatus,
  type PageReviewState,
  type PageTranslationStatus,
} from "../translation/pageReview";

export const PUBLIC_API_ORIGIN = "https://dose.wiki";
export const PUBLIC_API_SOURCE_LOCALE = "en" as const;

export type PublicApiLocale = { code: string; host: string; pathPrefix?: string | null };

export const PUBLIC_API_LOCALES: readonly PublicApiLocale[] = Object.freeze([
  { code: PUBLIC_API_SOURCE_LOCALE, host: "dose.wiki" },
  ...PUBLIC_LOCALES.map((locale) => ({ code: locale.code, host: locale.publicHost })),
]);

export const PUBLIC_API_LOCALE_CODES: readonly string[] = Object.freeze(
  PUBLIC_API_LOCALES.map((locale) => locale.code),
);

export type PublicApiLocaleResult =
  | { ok: true; locale: PublicApiLocale }
  | { ok: false };

export function parsePublicApiLocale(value: string | null): PublicApiLocaleResult {
  if (value === null || value.trim() === "") return { ok: true, locale: PUBLIC_API_LOCALES[0] };
  const wanted = value.trim().toLowerCase();
  const locale = PUBLIC_API_LOCALES.find((entry) => entry.code.toLowerCase() === wanted);
  return locale ? { ok: true, locale } : { ok: false };
}

export function unsupportedLocaleError(value: string | null) {
  return {
    error: {
      code: "unsupported_locale" as const,
      message: `locale ${JSON.stringify(value)} is not supported. Use one of: ${PUBLIC_API_LOCALE_CODES.join(", ")}.`,
      supported_locales: [...PUBLIC_API_LOCALE_CODES],
    },
    meta: { api_version: "v1" as const },
  };
}

export function localePageUrl(locale: PublicApiLocale, pathname: string): string {
  return new URL((locale.pathPrefix ?? "") + pathname, `https://${locale.host}`).toString();
}

export function localeApiUrl(locale: PublicApiLocale, apiPath: string): string {
  const url = new URL(apiPath, PUBLIC_API_ORIGIN);
  if (locale.code !== PUBLIC_API_SOURCE_LOCALE) url.searchParams.set("locale", locale.code);
  return url.toString();
}

export type PublicApiAvailableLanguage = { locale: string; url: string; api_url: string | null };

export function availableLanguages(pathname: string, apiPath: string | null): PublicApiAvailableLanguage[] {
  return PUBLIC_API_LOCALES.map((locale) => ({
    locale: locale.code,
    url: localePageUrl(locale, pathname),
    api_url: apiPath ? localeApiUrl(locale, apiPath) : null,
  }));
}

export type PublicApiTranslation = {
  locale: string;
  source_locale: typeof PUBLIC_API_SOURCE_LOCALE;
  status: PageTranslationStatus;
  segments: {
    total: number;
    human_reviewed: number;
    human_needs_recheck: number;
    machine_translated: number;
    untranslated: number;
  };
  reviewed_at: string | null;
  url: string;
  english: { url: string; api_url: string | null };
};

export function projectPublicApiTranslation(
  locale: PublicApiLocale,
  review: PageReviewState,
  pathname: string,
  apiPath: string | null,
): PublicApiTranslation {
  const english = PUBLIC_API_LOCALES[0];
  return {
    locale: locale.code,
    source_locale: PUBLIC_API_SOURCE_LOCALE,
    status: pageTranslationStatus(review),
    segments: {
      total: review.total,
      human_reviewed: review.reviewed,
      human_needs_recheck: review.needsRecheck,
      machine_translated: review.machine,
      untranslated: review.untranslated,
    },
    reviewed_at: review.latestApprovedAt === null ? null : new Date(review.latestApprovedAt).toISOString(),
    url: localePageUrl(locale, pathname),
    english: {
      url: localePageUrl(english, pathname),
      api_url: apiPath ? localeApiUrl(english, apiPath) : null,
    },
  };
}

export function localeUrlForCode(code: string, pathname: string): string {
  const locale = PUBLIC_API_LOCALES.find((entry) => entry.code === code) ?? PUBLIC_API_LOCALES[0];
  return localePageUrl(locale, pathname);
}
