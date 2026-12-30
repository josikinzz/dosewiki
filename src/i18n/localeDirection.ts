import { LOCALE_REGISTRY, isLocaleCode, type LocaleDirection } from "./localeRegistry.mjs";

export type { LocaleDirection };

const RTL_FALLBACK_LANGUAGES = new Set(["ar", "fa", "he", "ur"]);

const DIRECTION_BY_LANGUAGE: ReadonlyMap<string, LocaleDirection> = new Map([
  ...[...RTL_FALLBACK_LANGUAGES].map((code) => [code, "rtl" as const] as const),
  ...Object.values(LOCALE_REGISTRY).flatMap((locale) => [
    [locale.code.toLowerCase(), locale.direction] as const,
    [locale.htmlLanguage.toLowerCase(), locale.direction] as const,
  ]),
]);

// Accepts registry codes ("ar", "zh-Hans") and BCP 47 tags ("ar-EG", "zh-CN").
// Anything unknown is left to right, the direction of the English baseline.
export function localeDirection(locale: string | null | undefined): LocaleDirection {
  if (!locale) return "ltr";
  if (isLocaleCode(locale)) return LOCALE_REGISTRY[locale].direction;
  const tag = locale.toLowerCase();
  return DIRECTION_BY_LANGUAGE.get(tag) ?? DIRECTION_BY_LANGUAGE.get(tag.split("-", 1)[0]) ?? "ltr";
}

export function isRtlLocale(locale: string | null | undefined): boolean {
  return localeDirection(locale) === "rtl";
}
