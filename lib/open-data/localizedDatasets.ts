import "server-only";

import { localizeRecords, type TranslationRecordKind } from "../translation/liveTranslation";
import { readPublicGlossaryData } from "../translation/publicGlossaryData";
import { LOCALE_REGISTRY, TRANSLATION_LOCALE_CODES } from "../../src/i18n/localeRegistry.mjs";
import { projectPublicApiTranslation, type PublicApiLocale } from "../public-api/locales";
import { pageReviewState } from "../translation/pageReview";
import {
  OPEN_DATA_DATASETS,
  OPEN_DATA_GLOSSARY_LICENSE,
  serializeOpenDataDocument,
  stripOpenDataRecord,
  type OpenDataDatasetName,
} from "./datasets";

export const OPEN_DATA_TRANSLATION_KINDS: Readonly<Record<OpenDataDatasetName, TranslationRecordKind>> = {
  SubstanceIndex: "article",
  EffectIndex: "effect",
  TripReports: "report",
};

const PAGE_PATH: Readonly<Record<OpenDataDatasetName, (slug: string) => string>> = {
  SubstanceIndex: (slug) => `/${slug}`,
  EffectIndex: (slug) => `/effects/${slug}`,
  TripReports: (slug) => `/reports/${slug}`,
};

export const OPEN_DATA_TRANSLATED_LOCALES: readonly PublicApiLocale[] = TRANSLATION_LOCALE_CODES.map((code) => {
  const { publicHost, pathPrefix } = LOCALE_REGISTRY[code];
  return { code, host: publicHost ?? "dose.wiki", pathPrefix: publicHost ? "" : pathPrefix };
});

export function isOpenDataDatasetName(value: string): value is OpenDataDatasetName {
  return Object.prototype.hasOwnProperty.call(OPEN_DATA_DATASETS, value);
}

const localizedDocumentsInFlight = new Map<string, Promise<{ count: number; json: string }>>();

export function buildLocalizedOpenDataDocument(
  name: OpenDataDatasetName,
  locale: PublicApiLocale,
): Promise<{ count: number; json: string }> {
  const key = `${name}\u0000${locale.code}`;
  const existing = localizedDocumentsInFlight.get(key);
  if (existing) return existing;
  const pending = buildLocalizedDocument(name, locale);
  localizedDocumentsInFlight.set(key, pending);
  void pending.finally(() => {
    if (localizedDocumentsInFlight.get(key) === pending) localizedDocumentsInFlight.delete(key);
  }).catch(() => undefined);
  return pending;
}

async function buildLocalizedDocument(
  name: OpenDataDatasetName,
  locale: PublicApiLocale,
): Promise<{ count: number; json: string }> {
  const dataset = OPEN_DATA_DATASETS[name];
  const kind = OPEN_DATA_TRANSLATION_KINDS[name];
  const source = (await dataset.loadItems()).filter(
    (item): item is { slug: string } =>
      Boolean(item) && typeof item === "object" && typeof (item as { slug?: unknown }).slug === "string",
  );
  const localized = await localizeRecords(source, locale.code, kind);
  const empty = pageReviewState([], []);
  const items = localized.records.map((record) => {
    const slug = record.slug;
    const pathname = PAGE_PATH[name](slug);
    const apiPath = kind === "article" ? `/api/v1/substances/${slug}` : null;
    return {
      ...stripOpenDataRecord(dataset, record),
      translation: projectPublicApiTranslation(locale, localized.reviews.get(slug) ?? empty, pathname, apiPath),
    };
  });
  return serializeOpenDataDocument(
    { name: dataset.name, license: dataset.license, sortBy: dataset.sortBy },
    items,
    { locale: locale.code, sourceLocale: "en", sourceDataset: `https://dose.wiki/open-data/${dataset.name}.json` },
  );
}

export async function buildGlossaryOpenDataDocument(): Promise<{ count: number; json: string }> {
  const entries = await readPublicGlossaryData();
  const languages = [...new Set(entries.map((entry) => entry.locale))].sort();
  return serializeOpenDataDocument(
    { name: "Glossary", license: OPEN_DATA_GLOSSARY_LICENSE, sortBy: "none" },
    entries,
    { languages },
  );
}
