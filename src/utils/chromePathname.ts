import { usePathname } from "next/navigation";
import { useUiLocale } from "@/i18n/client";
import { LOCALE_REGISTRY, isLocaleCode } from "@/i18n/localeRegistry.mjs";

/**
 * A mirror host rewrites `/` to `/zh` and reader editions live under `/read/<code>`,
 * so the server renders with the prefixed path while a mirror browser reports the
 * address bar's. Under any prefixed locale both resolve to the unprefixed path,
 * so chrome renders the same on each side.
 */
export function localeNeutralPathname(pathname: string, locale: string): string {
  const prefix = isLocaleCode(locale) ? LOCALE_REGISTRY[locale].pathPrefix : null;
  if (!prefix) return pathname;
  if (pathname === prefix) return "/";
  return pathname.startsWith(`${prefix}/`) ? pathname.slice(prefix.length) : pathname;
}

export function useChromePathname(): string {
  return localeNeutralPathname(usePathname() ?? "/", useUiLocale());
}
