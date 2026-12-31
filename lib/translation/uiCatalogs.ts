import "server-only";
import zhCatalog from "../../content/i18n/messages/zh-Hans.json";
import ruCatalog from "../../content/i18n/messages/ru.json";
import faCatalog from "../../content/i18n/messages/fa.json";
import publications from "../../src/i18n/catalogPublication.json";
import { readPendingRefresh, type UiCatalogPublication } from "./uiCatalogPublication";

export function getCompiledUiCatalog(locale: string): Readonly<Record<string, string>> {
  return locale === "zh-Hans" ? zhCatalog : locale === "ru" ? ruCatalog : locale === "fa" ? faCatalog : {};
}

const pendingRefreshByLocale = new Map<string, ReturnType<typeof readPendingRefresh>>();

export function getUiCatalogPendingRefresh(locale: string): ReturnType<typeof readPendingRefresh> {
  let pending = pendingRefreshByLocale.get(locale);
  if (!pending) {
    pending = readPendingRefresh((publications as Record<string, UiCatalogPublication>)[locale]);
    pendingRefreshByLocale.set(locale, pending);
  }
  return pending;
}
