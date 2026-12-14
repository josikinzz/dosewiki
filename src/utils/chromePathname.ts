import { usePathname } from "next/navigation";
import { useUiLocale } from "@/i18n/client";
import { PUBLIC_LOCALES } from "@/i18n/localeRegistry.mjs";

/**
 * A mirror host rewrites `/` to `/zh`, so the server renders with the prefixed
 * path while the browser reports the address bar's. Under a mirror locale both
 * resolve to the unprefixed path, so chrome renders the same on each side.
 */
export function localeNeutralPathname(pathname: string, locale: string): string {
  const prefix = PUBLIC_LOCALES.find((entry) => entry.code === locale)?.pathPrefix;
  if (!prefix) return pathname;
  if (pathname === prefix) return "/";
  return pathname.startsWith(`${prefix}/`) ? pathname.slice(prefix.length) : pathname;
}

export function useChromePathname(): string {
  return localeNeutralPathname(usePathname() ?? "/", useUiLocale());
}
