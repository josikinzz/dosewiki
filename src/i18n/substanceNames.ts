import type { ClientMessageLocale } from "./routeMessagePacks";
import arNames from "../../data/i18n/substance-names/ar.json";
import csNames from "../../data/i18n/substance-names/cs.json";
import deNames from "../../data/i18n/substance-names/de.json";
import esNames from "../../data/i18n/substance-names/es.json";
import faNames from "../../data/i18n/substance-names/fa.json";
import frNames from "../../data/i18n/substance-names/fr.json";
import hiNames from "../../data/i18n/substance-names/hi.json";
import jaNames from "../../data/i18n/substance-names/ja.json";
import koNames from "../../data/i18n/substance-names/ko.json";
import nlNames from "../../data/i18n/substance-names/nl.json";
import plNames from "../../data/i18n/substance-names/pl.json";
import ptNames from "../../data/i18n/substance-names/pt.json";
import ruNames from "../../data/i18n/substance-names/ru.json";
import zhHansNames from "../../data/i18n/substance-names/zh-Hans.json";

type NameTable = Readonly<Record<string, string>>;

export const SUBSTANCE_NAMES_BY_LOCALE: Readonly<Record<string, NameTable>> = {
  ar: arNames,
  cs: csNames,
  de: deNames,
  es: esNames,
  fa: faNames,
  fr: frNames,
  hi: hiNames,
  ja: jaNames,
  ko: koNames,
  nl: nlNames,
  pl: plNames,
  pt: ptNames,
  ru: ruNames,
  "zh-Hans": zhHansNames,
} satisfies Record<ClientMessageLocale, NameTable>;

const PSILOCYBIN_BY_LOCALE: Readonly<Record<string, string>> = {
  ar: "سيلوسيبين",
  cs: "Psilocybin",
  de: "Psilocybin",
  es: "Psilocibina",
  fa: "سیلوسایبین",
  fr: "Psilocybine",
  hi: "साइलोसाइबिन",
  ja: "サイロシビン",
  ko: "사일로시빈",
  nl: "Psilocybine",
  pl: "Psylocybina",
  pt: "Psilocibina",
  ru: "Псилоцибин",
  "zh-Hans": "赛洛西宾",
} satisfies Record<ClientMessageLocale, string>;

export function localizedSubstanceName(
  locale: string | null | undefined,
  slug: string | null | undefined,
  fallback: string,
): string {
  if (!locale || !slug || !Object.prototype.hasOwnProperty.call(SUBSTANCE_NAMES_BY_LOCALE, locale)) return fallback;
  const table = SUBSTANCE_NAMES_BY_LOCALE[locale];
  const normalized = slug.trim().toLowerCase();
  if (normalized === "psilocybin") return PSILOCYBIN_BY_LOCALE[locale];
  return Object.prototype.hasOwnProperty.call(table, normalized) ? table[normalized] : fallback;
}
