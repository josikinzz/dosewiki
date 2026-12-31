import "server-only";
import ar from "../../content/i18n/messages/ar.json";
import cs from "../../content/i18n/messages/cs.json";
import de from "../../content/i18n/messages/de.json";
import es from "../../content/i18n/messages/es.json";
import fa from "../../content/i18n/messages/fa.json";
import fr from "../../content/i18n/messages/fr.json";
import hi from "../../content/i18n/messages/hi.json";
import ja from "../../content/i18n/messages/ja.json";
import ko from "../../content/i18n/messages/ko.json";
import nl from "../../content/i18n/messages/nl.json";
import pl from "../../content/i18n/messages/pl.json";
import pt from "../../content/i18n/messages/pt.json";
import ru from "../../content/i18n/messages/ru.json";
import zh from "../../content/i18n/messages/zh-Hans.json";
import publications from "../../src/i18n/catalogPublication.json";
import type { TranslationLocaleCode } from "../../src/i18n/localeRegistry.mjs";
import { readPendingRefresh, type UiCatalogPublication } from "./uiCatalogPublication";

type UiCatalog = Readonly<Record<string, string>>;

const catalogs: Readonly<Record<string, UiCatalog>> = {
  ar, cs, de, es, fa, fr, hi, ja, ko, nl, pl, pt, ru, "zh-Hans": zh,
} satisfies Record<TranslationLocaleCode, UiCatalog>;

export function getCompiledUiCatalog(locale: string): UiCatalog {
  return Object.prototype.hasOwnProperty.call(catalogs, locale) ? catalogs[locale] : {};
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
