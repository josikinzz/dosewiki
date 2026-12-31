import "server-only";

import { cache } from "react";
import { getPublicServerReadTarget } from "./runtimeTargets";
import { buildLibrary } from "../../src/data/builders/libraryBuilder";
import { parseManualConfig, type NormalizedManualIndexConfig } from "../../src/data/builders/manualIndexLoader";
import type { LibraryData } from "../../src/data/SubstanceIndexProvider";
import type {
  CategoryDetail,
  EffectDetail,
  MechanismDetail,
} from "../../src/data/builders/library";
import {
  buildSearchIndex,
  createSearchIndexInput,
  localizeSearchIndex,
  toSearchSuggestion,
  type LocalizedSearchEntry,
  type SearchIndex,
  type SearchSuggestion,
} from "../../src/data/builders/search";
import {
  createSearchManifest,
  type SearchManifest,
} from "../../src/data/builders/searchManifest";
import {
  getIndexLayoutByType,
  getPublicContributorProfiles,
  getPublicEffectArticles,
  getPublicEffectMembershipInput,
  getPublicReports,
  getPublicSubstanceTaxonomyInput,
  getRawSubstances,
  type IndexLayoutType,
} from "./publicData";
import { stripCitationTokens } from "../../src/lib/citations/citationTokens";
import { localizedSubstanceName } from "../../src/i18n/substanceNames";
import { readPublicGlossaryDataForLocale } from "../translation/publicGlossaryData";
import { getLocalizedLeaves } from "../translation/localizedRecords";
import { approvedTitles } from "../translation/approvedTitles";
import {
  getPublicEffectSummariesBySlugs,
  getPublicReportSearchSummaries,
  getPublicSubstanceSearchSummaries,
} from "./publicData";
import type { PublicationSource, PublicationTarget } from "../next/publicationWire";
import {
  getPublicDerivedCacheIdentity,
  PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  PUBLIC_SEARCH_SOURCE_TAGS,
  publicDataCache,
} from "./publicData.cache";
import { PUBLIC_DATA_CACHE_TAGS, PUBLIC_TRANSLATIONS_TAG } from "./publicData.cacheTags";
import { buildSearchSourceSignature } from "./publicSearchSignature";
import { projectArticleNormalization } from "../../src/data/builders/articleNormalization";
import { buildCategorySystem, resolveSubstanceClassDetail } from "../../src/data/builders/libraryBuilderCategories";
import { buildEffectData, buildMechanismData, resolveArticleClassCategory } from "../../src/data/builders/libraryBuilderTaxonomy";
import { createEffectDetailResolvers, createMechanismDetailResolvers } from "../../src/data/builders/libraryBuilderDetails";
import { createManualLayoutTaxonomy, normalizeTaxonomyKey } from "../../src/data/builders/taxonomy";
import { buildSubstanceRecord, type SubstanceRecord } from "../../src/data/builders/contentBuilder";

const LIBRARY_CACHE_TTL_MS = 15 * 60 * 1000;
const SEARCH_INDEX_CACHE_TTL_MS = 10 * 60 * 1000;
const LOCALIZED_SEARCH_INDEX_CACHE_TTL_MS = 5 * 60 * 1000;

export type PublicDerivedDataCacheInvalidation = {
  source: PublicationSource;
  targets?: readonly PublicationTarget[];
  conservative?: boolean;
};

const EMPTY_LAYOUT = {
  version: 1,
  categories: [
    {
      key: "miscellaneous",
      label: "Miscellaneous",
      iconKey: "miscellaneous",
      drugs: [],
      sections: [],
    },
  ],
};

async function getNormalizedLayout(type: IndexLayoutType) {
  const layout = await getIndexLayoutByType(type);
  return parseManualConfig(layout ?? EMPTY_LAYOUT);
}

let publicLibraryCache:
  | {
      expiresAt: number;
      readTarget: string | null;
      identity: string;
      value: LibraryData;
    }
  | null = null;

let publicSearchIndexCache:
  | {
      expiresAt: number;
      library: LibraryData;
      identity: string;
      sourceSignature: string;
      value: SearchIndex;
    }
  | null = null;

let libraryGeneration = 0;
let searchGeneration = 0;
const publicLibraryInFlight = new Map<string, Promise<LibraryData>>();
const publicSearchInFlight = new Map<string, Promise<SearchIndex>>();
type LocalizedSearchIndexSlot = { canonical: SearchIndex; generation: number; value: Promise<SearchIndex> };
const localizedSearchIndexCache = new Map<string, LocalizedSearchIndexSlot & { expiresAt: number }>();
const localizedSearchInFlight = new Map<string, LocalizedSearchIndexSlot>();

type EffectMembership = {
  effectMap: Map<string, { name: string; records: Set<SubstanceRecord> }>;
  effectSlugAliasMap: Map<string, string>;
  psychoactive: NormalizedManualIndexConfig;
};
let effectMembershipCache: { identity: string; expiresAt: number; value: EffectMembership } | null = null;
const effectMembershipInFlight = new Map<string, Promise<EffectMembership>>();

type TaxonomySource = Awaited<ReturnType<typeof buildPublicTaxonomySource>>;
type MechanismMembership = ReturnType<typeof buildMechanismData>;
let taxonomySourceCache: { identity: string; expiresAt: number; value: TaxonomySource } | null = null;
const taxonomySourceInFlight = new Map<string, Promise<TaxonomySource>>();
let categoryTaxonomySourceCache: { identity: string; expiresAt: number; value: TaxonomySource } | null = null;
const categoryTaxonomySourceInFlight = new Map<string, Promise<TaxonomySource>>();
const mechanismMembershipBySource = new WeakMap<TaxonomySource, MechanismMembership>();

export function invalidatePublicDerivedDataCache(
  invalidation: PublicDerivedDataCacheInvalidation = { source: "manual" },
) {
  const targets = invalidation.targets ?? [];
  const conservative = invalidation.conservative === true || invalidation.targets === undefined;
  const invalidatesLibrary = conservative || targets.some((target) =>
    target.kind === "substance-lists" ||
    target.kind === "chemical-lists" ||
    target.kind === "mechanism-lists" ||
    target.kind === "chemical-class-lists" ||
    (target.kind === "article" && target.dependency !== "detail"));
  const invalidatesSearch = invalidatesLibrary || targets.some((target) =>
    target.kind === "effect" ||
    target.kind === "effect-lists" ||
    target.kind === "report" ||
    target.kind === "report-lists" ||
    target.kind === "contributor" ||
    target.kind === "contributor-lists");

  if (invalidatesLibrary) {
    libraryGeneration += 1;
    publicLibraryCache = null;
    effectMembershipCache = null;
    taxonomySourceCache = null;
    categoryTaxonomySourceCache = null;
  }
  if (invalidatesSearch) {
    searchGeneration += 1;
    publicSearchIndexCache = null;
    localizedSearchIndexCache.clear();
  }
}

async function buildPublicLibrary(): Promise<LibraryData> {
  const [articles, psychoactive, chemical, mechanism] = await Promise.all([
    getRawSubstances(),
    getNormalizedLayout("psychoactive"),
    getNormalizedLayout("chemical"),
    getNormalizedLayout("mechanism"),
  ]);

  return buildLibrary(articles, {
    psychoactive,
    chemical,
    mechanism,
  });
}

export const getPublicLibrary = cache(async (): Promise<LibraryData> => {
  const readTarget = getPublicServerReadTarget().selectedUrl;
  const durableIdentity = await getPublicDerivedCacheIdentity("library");
  if (
    publicLibraryCache &&
    publicLibraryCache.readTarget === readTarget &&
    publicLibraryCache.identity === durableIdentity &&
    publicLibraryCache.expiresAt > Date.now()
  ) {
    return publicLibraryCache.value;
  }

  const generation = libraryGeneration;
  const identity = `${readTarget ?? ""}\u0000${durableIdentity}\u0000${generation}`;
  const existing = publicLibraryInFlight.get(identity);
  if (existing) return existing;

  const pending = buildPublicLibrary().then((value) => {
    if (libraryGeneration === generation) {
      publicLibraryCache = {
        value,
        readTarget,
        identity: durableIdentity,
        expiresAt: Date.now() + LIBRARY_CACHE_TTL_MS,
      };
    }
    return value;
  });
  publicLibraryInFlight.set(identity, pending);
  void pending.finally(() => {
    if (publicLibraryInFlight.get(identity) === pending) publicLibraryInFlight.delete(identity);
  }).catch(() => undefined);
  return pending;
});

async function readPublicSearchSources() {
  const [effectDefinitions, reports, profiles] = await Promise.all([
    getPublicEffectArticles(),
    getPublicReports(),
    getPublicContributorProfiles(),
  ]);
  return { effectDefinitions, reports, profiles };
}

// Next skips cached entries inside another cached read, so this signature
// describes the database rows, not the cached copies an index may be built from.
const readPublicSearchSourceSignature = publicDataCache(
  async (): Promise<string> => {
    const { effectDefinitions, reports, profiles } = await readPublicSearchSources();
    return buildSearchSourceSignature(effectDefinitions, reports, profiles);
  },
  ["public-search-source-signature-v1"],
  {
    revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
    tags: [
      PUBLIC_DATA_CACHE_TAGS.all,
      PUBLIC_DATA_CACHE_TAGS.effects,
      PUBLIC_DATA_CACHE_TAGS.reports,
      PUBLIC_DATA_CACHE_TAGS.contributors,
    ],
  },
);

let searchRevisionInFlight: { generation: number; value: Promise<string> } | null = null;

// Each concurrent miss would mint its own revision, and so start its own index build.
function readSharedSearchRevision(): Promise<string> {
  if (searchRevisionInFlight?.generation === searchGeneration) return searchRevisionInFlight.value;
  const slot = { generation: searchGeneration, value: getPublicDerivedCacheIdentity("search") };
  searchRevisionInFlight = slot;
  void slot.value.finally(() => {
    if (searchRevisionInFlight === slot) searchRevisionInFlight = null;
  }).catch(() => undefined);
  return slot.value;
}

export const getPublicSearchIndex = cache(async (): Promise<SearchIndex> => {
  const readTarget = getPublicServerReadTarget().selectedUrl;
  const durableIdentity = await readSharedSearchRevision();
  const generation = searchGeneration;
  const identity = `${readTarget ?? ""}\u0000${durableIdentity}\u0000${generation}`;
  const existing = publicSearchInFlight.get(identity);
  if (existing) return existing;

  const usableIndex = () =>
    publicSearchIndexCache?.identity === durableIdentity && publicSearchIndexCache.expiresAt > Date.now()
      ? publicSearchIndexCache
      : null;
  const matchingIndex = (library: LibraryData, sourceSignature: string | null) => {
    const cachedIndex = usableIndex();
    return cachedIndex?.library === library && cachedIndex.sourceSignature === sourceSignature
      ? cachedIndex.value
      : null;
  };

  const pending = (async () => {
    if (usableIndex()) {
      // A failed signature read falls through to the source reads, which report their own errors.
      const current = matchingIndex(...await Promise.all([
        getPublicLibrary(),
        readPublicSearchSourceSignature().catch(() => null),
      ]));
      if (current) return current;
    }

    const [library, { effectDefinitions, reports, profiles }] = await Promise.all([
      getPublicLibrary(),
      readPublicSearchSources(),
    ]);
    const sourceSignature = buildSearchSourceSignature(effectDefinitions, reports, profiles);
    const current = matchingIndex(library, sourceSignature);
    if (current) return current;

    const searchIndex = buildSearchIndex(
      createSearchIndexInput(library, { effectDefinitions, reports, profiles }),
    );
    if (searchGeneration === generation) {
      publicSearchIndexCache = {
        identity: durableIdentity,
        value: searchIndex,
        library,
        sourceSignature,
        expiresAt: Date.now() + SEARCH_INDEX_CACHE_TTL_MS,
      };
    }
    return searchIndex;
  })();
  publicSearchInFlight.set(identity, pending);
  void pending.finally(() => {
    if (publicSearchInFlight.get(identity) === pending) publicSearchInFlight.delete(identity);
  }).catch(() => undefined);
  return pending;
});
const getPublicLocalizedSearchIndex = cache(async (locale: string): Promise<SearchIndex> => {
  const canonicalIndex = await getPublicSearchIndex();
  if (locale === "en") return canonicalIndex;
  const generation = searchGeneration;
  const cached = localizedSearchIndexCache.get(locale);
  if (
    cached &&
    cached.canonical === canonicalIndex &&
    cached.generation === generation &&
    cached.expiresAt > Date.now()
  ) {
    return cached.value;
  }
  const existing = localizedSearchInFlight.get(locale);
  if (existing && existing.canonical === canonicalIndex && existing.generation === generation) return existing.value;

  const slot: LocalizedSearchIndexSlot = {
    canonical: canonicalIndex,
    generation,
    value: buildPublicLocalizedSearchIndex(canonicalIndex, locale),
  };
  localizedSearchInFlight.set(locale, slot);
  void slot.value.then(() => {
    if (searchGeneration === generation) {
      localizedSearchIndexCache.set(locale, { ...slot, expiresAt: Date.now() + LOCALIZED_SEARCH_INDEX_CACHE_TTL_MS });
    }
  }, () => undefined).finally(() => {
    if (localizedSearchInFlight.get(locale) === slot) localizedSearchInFlight.delete(locale);
  });
  return slot.value;
});

async function buildPublicLocalizedSearchIndex(canonicalIndex: SearchIndex, locale: string): Promise<SearchIndex> {
  const entries = canonicalIndex.entries;
  const titledEntries = (type: string) => entries.filter((entry) => entry.type === type).map(({ slug, label }) => ({ slug, title: label }));
  const [previews, effectSummaries, reportSummaries, glossary, effectTitles, reportTitles] = await Promise.all([
    getPublicSubstanceSearchSummaries(),
    getPublicEffectSummariesBySlugs(entries.filter(({ type }) => type === "effect").map(({ slug }) => slug)),
    getPublicReportSearchSummaries(),
    readPublicGlossaryDataForLocale(locale),
    approvedTitles(locale, "effect", titledEntries("effect")),
    approvedTitles(locale, "report", titledEntries("report")),
  ]);
  const approvedLabel = (entry: { type: string; slug: string }) =>
    entry.type === "effect" ? effectTitles.get(entry.slug) : entry.type === "report" ? reportTitles.get(entry.slug) : undefined;
  const glossaryRenderings = new Map<string, string[]>();
  for (const row of glossary) {
    const key = row.term.trim().toLowerCase();
    glossaryRenderings.set(key, [...(glossaryRenderings.get(key) ?? []), row.rendering, ...row.variants]);
  }
  const glossaryAliases = (names: readonly string[]) =>
    names.flatMap((name) => glossaryRenderings.get(name.trim().toLowerCase()) ?? []);
  const effectSummariesBySlug = new Map(effectSummaries.map((effect) => [effect.slug, effect.summary]));
  const reportSummariesBySlug = new Map(reportSummaries.map((report) => [report.slug, report]));
  const substancesBySlug = new Map(previews.map((preview) => [preview.slug, preview.summary]));
  const localizedLeaves = await getLocalizedLeaves(
    entries.flatMap(({ type, slug, label, aliases, secondary, description }) => {
      const sourceSummary = type === "substance"
        ? substancesBySlug.get(slug)
        : type === "effect"
          ? effectSummariesBySlug.get(slug)
          : reportSummariesBySlug.get(slug)?.introduction;
      const displayLeaves = [sourceSummary ?? secondary, description, label, ...(aliases ?? [])];
      return displayLeaves.filter((value): value is string => Boolean(value));
    }),
    locale,
  );
  const localizedEntries: LocalizedSearchEntry[] = entries.map((entry) => {
    const substanceLabel = entry.type === "substance"
      ? localizedSubstanceName(locale, entry.slug, entry.label)
      : entry.label;
    return {
    id: entry.id,
    label: entry.type === "substance"
      ? substanceLabel
      : (approvedLabel(entry) ?? localizedLeaves.get(entry.label) ?? entry.label),
    aliases: [
      ...(entry.type === "substance"
        ? [
          ...(substanceLabel !== entry.label ? [entry.label] : []),
          ...[entry.label, ...(entry.aliases ?? [])].flatMap((name) => {
            const translated = localizedLeaves.get(name);
            return translated && translated !== name ? [translated] : [];
          }),
        ]
        : (entry.aliases ?? []).map((alias) => localizedLeaves.get(alias) ?? alias)),
      ...glossaryAliases([entry.label, ...(entry.aliases ?? [])]),
    ],
    secondary: entry.type === "substance" && substancesBySlug.get(entry.slug)
      ? stripCitationTokens(
        localizedLeaves.get(substancesBySlug.get(entry.slug)!) ??
        substancesBySlug.get(entry.slug)!,
      ).trim()
      : entry.type === "effect" && effectSummariesBySlug.get(entry.slug)
        ? localizedLeaves.get(effectSummariesBySlug.get(entry.slug)!) ?? effectSummariesBySlug.get(entry.slug)!
        : entry.secondary
          ? (localizedLeaves.get(entry.secondary) ?? entry.secondary)
          : undefined,
    description: entry.type === "report" && reportSummariesBySlug.get(entry.slug)?.introduction
      ? (localizedLeaves.get(reportSummariesBySlug.get(entry.slug)!.introduction!) ??
        reportSummariesBySlug.get(entry.slug)!.introduction!).trim() || entry.description
      : entry.description
        ? (localizedLeaves.get(entry.description) ?? entry.description)
        : undefined,
    };
  });

  return localizeSearchIndex(canonicalIndex, locale, localizedEntries);
}

// A new serverless instance would otherwise rebuild the library and search
// index (about 3.6 s) before it could answer its first search.
const readPublicSearchManifest = publicDataCache(
  async (locale: string): Promise<SearchManifest> => {
    const index = await getPublicSearchIndex();
    // The in-memory translated index can be 5 minutes old, and this entry lasts 5 more.
    return createSearchManifest(locale === "en" ? index : await buildPublicLocalizedSearchIndex(index, locale), locale);
  },
  ["public-search-manifest-v1"],
  {
    revalidate: LOCALIZED_SEARCH_INDEX_CACHE_TTL_MS / 1000,
    tags: (locale) => locale === "en" ? PUBLIC_SEARCH_SOURCE_TAGS : [...PUBLIC_SEARCH_SOURCE_TAGS, PUBLIC_TRANSLATIONS_TAG],
  },
);

export const getPublicSearchManifest = cache(
  async (locale = "en"): Promise<SearchManifest> => readPublicSearchManifest(locale),
);

export const getPublicSearchMatches = cache(async (query: string, limit = 20, locale = "en") => {
  if (!query.trim()) {
    return [];
  }

  return (await getPublicLocalizedSearchIndex(locale)).query(query, { limit });
});

const getCachedSearchSuggestions = cache(
  async (query: string, limit: number, locale: string): Promise<SearchSuggestion[]> =>
    (await getPublicSearchMatches(query, limit, locale)).map(toSearchSuggestion),
);

export const getPublicSearchSuggestions = cache(
  async (query: string, limit = 20, locale = "en"): Promise<SearchSuggestion[]> => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      return [];
    }
    return getCachedSearchSuggestions(trimmed, limit, locale);
  },
);

async function buildPublicTaxonomySource() {
  const [articles, psychoactive] = await Promise.all([
    getRawSubstances(),
    getNormalizedLayout("psychoactive"),
  ]);
  return { ...projectArticleNormalization(articles), psychoactive };
}

const getPublicTaxonomySource = cache(async (): Promise<TaxonomySource> => {
  const readTarget = getPublicServerReadTarget().selectedUrl;
  const revision = await getPublicDerivedCacheIdentity("library");
  const generation = libraryGeneration;
  const identity = `${readTarget ?? ""}\u0000${revision}\u0000${generation}`;
  if (taxonomySourceCache?.identity === identity && taxonomySourceCache.expiresAt > Date.now()) {
    return taxonomySourceCache.value;
  }
  const existing = taxonomySourceInFlight.get(identity);
  if (existing) return existing;
  const pending = buildPublicTaxonomySource().then((value) => {
    if (libraryGeneration === generation) {
      taxonomySourceCache = { identity, value, expiresAt: Date.now() + LIBRARY_CACHE_TTL_MS };
    }
    return value;
  });
  taxonomySourceInFlight.set(identity, pending);
  void pending.finally(() => {
    if (taxonomySourceInFlight.get(identity) === pending) taxonomySourceInFlight.delete(identity);
  }).catch(() => undefined);
  return pending;
});

async function buildPublicCategoryTaxonomySource() {
  const [articles, psychoactive] = await Promise.all([
    getPublicSubstanceTaxonomyInput(),
    getNormalizedLayout("psychoactive"),
  ]);
  return { ...projectArticleNormalization(articles), psychoactive };
}

export const getPublicCategoryTaxonomySource = cache(async (): Promise<TaxonomySource> => {
  const readTarget = getPublicServerReadTarget().selectedUrl;
  const revision = await getPublicDerivedCacheIdentity("library");
  const generation = libraryGeneration;
  const identity = `${readTarget ?? ""}\u0000${revision}\u0000${generation}`;
  if (categoryTaxonomySourceCache?.identity === identity && categoryTaxonomySourceCache.expiresAt > Date.now()) {
    return categoryTaxonomySourceCache.value;
  }
  const existing = categoryTaxonomySourceInFlight.get(identity);
  if (existing) return existing;
  const pending = buildPublicCategoryTaxonomySource().then((value) => {
    if (libraryGeneration === generation) {
      categoryTaxonomySourceCache = { identity, value, expiresAt: Date.now() + LIBRARY_CACHE_TTL_MS };
    }
    return value;
  });
  categoryTaxonomySourceInFlight.set(identity, pending);
  void pending.finally(() => {
    if (categoryTaxonomySourceInFlight.get(identity) === pending) categoryTaxonomySourceInFlight.delete(identity);
  }).catch(() => undefined);
  return pending;
});

function buildDetailContext(
  records: Iterable<SubstanceRecord>,
  psychoactive: NormalizedManualIndexConfig,
) {
  return {
    ...buildCategorySystem(new Map(Array.from(records, (record) => [record.slug, record])), psychoactive),
    psychoactiveIndexManualConfig: psychoactive,
  };
}

export const getPublicCategoryDetail = cache(async (categoryKey: string): Promise<CategoryDetail | null> => {
  const { psychoactive, substanceBySlug, substanceRecords } = await getPublicCategoryTaxonomySource();
  const category = createManualLayoutTaxonomy(psychoactive).categoryLookup.get(normalizeTaxonomyKey(categoryKey));
  if (!category) return resolveArticleClassCategory(categoryKey, substanceRecords);
  return resolveSubstanceClassDetail(category, substanceBySlug);
});

const getPublicEffectMembership = cache(async (): Promise<EffectMembership> => {
  const readTarget = getPublicServerReadTarget().selectedUrl;
  const revision = await getPublicDerivedCacheIdentity("library");
  const generation = libraryGeneration;
  const identity = `${readTarget ?? ""}\u0000${revision}\u0000${generation}`;
  if (effectMembershipCache?.identity === identity && effectMembershipCache.expiresAt > Date.now()) {
    return effectMembershipCache.value;
  }
  const existing = effectMembershipInFlight.get(identity);
  if (existing) return existing;
  const pending = Promise.all([getPublicEffectMembershipInput(), getNormalizedLayout("psychoactive")])
    .then(([articles, psychoactive]) => {
      const records: SubstanceRecord[] = [];
      for (const article of articles) {
        const record = buildSubstanceRecord(article);
        if (record) records.push(record);
      }
      const { effectMap, effectSlugAliasMap } = buildEffectData(records);
      const value = { effectMap, effectSlugAliasMap, psychoactive };
      if (libraryGeneration === generation) {
        effectMembershipCache = { identity, value, expiresAt: Date.now() + LIBRARY_CACHE_TTL_MS };
      }
      return value;
    });
  effectMembershipInFlight.set(identity, pending);
  void pending.finally(() => {
    if (effectMembershipInFlight.get(identity) === pending) effectMembershipInFlight.delete(identity);
  }).catch(() => undefined);
  return pending;
});

export const getPublicEffectDetail = cache(async (effectSlug: string): Promise<EffectDetail | null> => {
  const { effectMap, effectSlugAliasMap, psychoactive } = await getPublicEffectMembership();
  const normalized = normalizeTaxonomyKey(effectSlug);
  const entry = effectMap.get(effectSlugAliasMap.get(normalized) ?? normalized);
  if (!entry) return null;
  return createEffectDetailResolvers(
    effectMap, effectSlugAliasMap, buildDetailContext(entry.records, psychoactive),
  ).getEffectDetail(effectSlug);
});

const getPublicMechanismMembership = cache(async (): Promise<MechanismMembership> => {
  const source = await getPublicTaxonomySource();
  const cached = mechanismMembershipBySource.get(source);
  if (cached) return cached;
  const value = buildMechanismData(source.substanceRecords);
  mechanismMembershipBySource.set(source, value);
  return value;
});

export const getPublicMechanismDetail = cache(async (
  mechanismSlug: string,
  qualifierKey?: string,
): Promise<MechanismDetail | null> => {
  const [{ mechanismMap }, { psychoactive }] = await Promise.all([
    getPublicMechanismMembership(),
    getPublicTaxonomySource(),
  ]);
  const entry = mechanismMap.get(normalizeTaxonomyKey(mechanismSlug));
  if (!entry) return null;
  const records = qualifierKey === undefined ? entry.records : entry.qualifierMap.get(qualifierKey)?.records;
  if (!records) return null;
  return createMechanismDetailResolvers(
    mechanismMap, buildDetailContext(records, psychoactive),
  ).getMechanismDetail(mechanismSlug, qualifierKey);
});
