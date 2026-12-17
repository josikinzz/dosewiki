import {
  localeForPathPrefix,
  localizedArticleRoutePath,
  localizedIndexRoutePath,
  localizedRecordRoutePath,
  readerLocale,
} from "@server/next/localeHostPolicy";
import { isReservedRootSegment } from "./publicRouteSegments";

export function readerLocaleForPath(pathname: string) {
  return pathname.startsWith("/read/") ? localeForPathPrefix(pathname) : null;
}

export function readerAppPath(pathname: string): string {
  const locale = readerLocaleForPath(pathname);
  return locale ? pathname.slice(locale.pathPrefix.length) || "/" : pathname;
}

export function readerHref(href: string, code: string): string {
  const locale = readerLocale(code);
  if (!locale || !href.startsWith("/") || href.startsWith("//")) return href;
  const [path] = href.split(/[?#]/, 1);
  const pathname = path.length > 1 ? path.replace(/\/$/, "") : path;
  if (pathname === "/reports/submit") return href;

  const slug = pathname.match(/^\/([a-z0-9-]+)$/)?.[1];
  const localized = slug && !isReservedRootSegment(slug)
    ? localizedArticleRoutePath(locale, slug)
    : localizedIndexRoutePath(locale, pathname) ?? localizedRecordRoutePath(locale, pathname)?.path;
  return localized ? localized + href.slice(path.length) : href;
}
