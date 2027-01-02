import "server-only";

import {
  getPublicEffectBySlug,
  getPublicEffectIndexArticleBySlug,
  getPublicEffects,
  getPublicReplicationBySlug,
  getPublicReportBySlug,
  getPublicReports,
  getPublicSubstanceBySlug,
  getPublicSubstances,
  getPublishedPublicationIndex,
} from "../data/publicData";
import { PUBLIC_DATA_CACHE_REVALIDATE_SECONDS, publicDataCache } from "../data/publicData.cache";
import {
  PUBLIC_DATA_CACHE_TAGS,
  PUBLIC_TRANSLATIONS_TAG,
  publicEffectTag,
  publicTranslationTag,
} from "../data/publicData.cacheTags";
import { getPublicApiLocalizedReplication, getPublicApiLocalizedSubstance } from "../public-api/translations";
import { localizeRecord, localizeRecords } from "../translation/liveTranslation";
import { pageTranslationStatus, type PageReviewState } from "../translation/pageReview";
import { loadCategoryMetadataRoute } from "../next/routeLoaders.taxonomy";
import { LIVE_LOCALE_CODES } from "../next/localeHostPolicy";
import { PUBLIC_SITE } from "../next/publicSite";
import { isPublishableReplication } from "../../src/types/replications";
import { isLocaleCode } from "../../src/i18n/localeRegistry.mjs";
import { editionBase } from "./http";
import { SITE_FLAVOR_CONFIG } from "../../src/config/siteFlavor";
import {
  absoluteUrl,
  renderMarkdownDocument,
  siteLicense,
  type MarkdownTranslation,
} from "./document";
import {
  renderArticleBody,
  renderCategoryBody,
  renderEffectBody,
  renderIndexBody,
  renderReplicationBody,
  renderReportBody,
  renderSubstanceBody,
  reportLicense,
  type IndexEntry,
} from "./renderers";
import {
  agentRouteForPath,
  apiUrlForRoute,
  canonicalPathForRoute,
  type AgentRecordRoute,
} from "./routes";

export type AgentMarkdownResult =
  | { status: 200; markdown: string; canonical: string; locale: string }
  | { status: 404; locale: string };

const API_LOCALES: readonly string[] = ["en", ...LIVE_LOCALE_CODES];

const translationTags = (...tags: string[]) => [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_TRANSLATIONS_TAG, ...tags];

const getLocalizedEffect = publicDataCache(
  async (slug: string, locale: string) => {
    const effect = await getPublicEffectBySlug(slug);
    if (!effect) return null;
    const localized = await localizeRecord({ ...effect, slug }, locale, "effect");
    return { record: localized.record, review: localized.review };
  },
  ["agent-markdown-localized-effect-v1"],
  { revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS, tags: (slug, locale) => translationTags(PUBLIC_DATA_CACHE_TAGS.effects, publicEffectTag(slug), publicTranslationTag(locale, "effect", slug)) },
);

const getLocalizedReport = publicDataCache(
  async (slug: string, locale: string) => {
    const report = await getPublicReportBySlug(slug);
    if (!report) return null;
    const localized = await localizeRecord({ ...report, slug }, locale, "report");
    return { record: localized.record, review: localized.review };
  },
  ["agent-markdown-localized-report-v1"],
  { revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS, tags: (slug, locale) => translationTags(PUBLIC_DATA_CACHE_TAGS.reports, publicTranslationTag(locale, "report", slug)) },
);

const getLocalizedArticle = publicDataCache(
  async (slug: string, locale: string) => {
    const article = await getPublicEffectIndexArticleBySlug(slug);
    if (!article) return null;
    const localized = await localizeRecord({ ...article, slug }, locale, "library");
    return { record: localized.record, review: localized.review };
  },
  ["agent-markdown-localized-article-v1"],
  { revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS, tags: (slug, locale) => translationTags(PUBLIC_DATA_CACHE_TAGS.articles, publicTranslationTag(locale, "library", slug)) },
);

export const getLocalizedEffectList = publicDataCache(
  async (locale: string) => (await localizeRecords(await getPublicEffects(), locale, "effect")).records,
  ["agent-markdown-localized-effect-list-v1"],
  { revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS, tags: () => translationTags(PUBLIC_DATA_CACHE_TAGS.effects) },
);

export const getLocalizedReportList = publicDataCache(
  async (locale: string) => (await localizeRecords(await getPublicReports(), locale, "report")).records,
  ["agent-markdown-localized-report-list-v1"],
  { revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS, tags: () => translationTags(PUBLIC_DATA_CACHE_TAGS.reports) },
);

function translationOf(review: PageReviewState | null | undefined): MarkdownTranslation | null {
  if (!review) return null;
  return {
    status: pageTranslationStatus(review),
    segments: {
      total: review.total,
      human_reviewed: review.reviewed,
      human_needs_recheck: review.needsRecheck,
      machine_translated: review.machine,
      untranslated: review.untranslated,
    },
    reviewed_at: review.latestApprovedAt === null ? null : new Date(review.latestApprovedAt).toISOString(),
  };
}

type Loaded = { title: string; body: string; review?: PageReviewState | null; license?: string; type: string; canonicalPath?: string };

async function loadRecord(route: AgentRecordRoute, locale: string | null, base: string): Promise<Loaded | null> {
  const context = { origin: base };
  switch (route.kind) {
    case "home": {
      const entries: IndexEntry[] = [
        { name: "Substances", path: "/substances", summary: "Index of publicly listed substances" },
        { name: "Subjective effects", path: "/effects", summary: "Index of subjective effects" },
        { name: "Experience reports", path: "/reports", summary: "First-person accounts of individual experiences" },
        { name: "Articles", path: "/articles", summary: "Editorial articles" },
        { name: "Replications", path: "/replications", summary: "Visual and audio replications of effects" },
        { name: "About", path: "/about", summary: "About the project, contributors, downloads and reuse" },
      ];
      const intro = [
        SITE_FLAVOR_CONFIG.description,
        `Every record page has a Markdown twin at the same path plus \`.md\` (for example ${absoluteUrl(base, "/effects.md")}), also served for \`Accept: text/markdown\`. Machine-readable guide: ${absoluteUrl(PUBLIC_SITE.url, "/llms.txt")}. Read-only JSON API: https://dose.wiki/api/v1.`,
      ].join("\n\n");
      return { title: SITE_FLAVOR_CONFIG.name, body: renderIndexBody(entries, context, intro), type: "home" };
    }
    case "index": {
      switch (route.index) {
        case "substances": {
          const items = (await getPublicSubstances())
            .filter((item) => item.priority !== "low")
            .sort((a, b) => a.title.localeCompare(b.title));
          return { title: "Substances", type: "index", body: renderIndexBody(items.map((item) => ({ name: item.title, path: `/${item.slug}`, summary: item.summary })), context) };
        }
        case "effects": {
          const items = locale ? await getLocalizedEffectList(locale) : await getPublicEffects();
          return {
            title: "Subjective effects",
            type: "index",
            body: renderIndexBody([...items].sort((a, b) => a.name.localeCompare(b.name)).map((item) => ({ name: item.name, path: `/effects/${item.slug}`, summary: item.summary })), context),
          };
        }
        case "reports": {
          const items = locale ? await getLocalizedReportList(locale) : await getPublicReports();
          return {
            title: "Experience reports",
            type: "index",
            body: renderIndexBody(items.map((item) => ({
              name: `${item.title}${item.author ? ` (${item.author})` : ""}`,
              path: `/reports/${item.slug}`,
              summary: item.substanceNames?.join(", "),
            })), context),
          };
        }
        case "articles": {
          const items = await getPublishedPublicationIndex("article");
          return { title: "Articles", type: "index", body: renderIndexBody(items.map((item) => ({ name: item.title, path: `/articles/${item.slug}`, summary: item.shortDescription ?? item.excerpt })), context) };
        }
      }
      return null;
    }
    case "substance": {
      const localized = locale ? await getPublicApiLocalizedSubstance(route.slug, locale) : null;
      const record = locale ? localized?.record ?? null : await getPublicSubstanceBySlug(route.slug);
      if (!record) return null;
      const name = record.identification?.common_name || record.title;
      return { title: name, type: "substance", body: renderSubstanceBody({ ...record, slug: route.slug }), review: localized?.review };
    }
    case "effect": {
      const localized = locale ? await getLocalizedEffect(route.slug, locale) : null;
      const record = locale ? localized?.record ?? null : await getPublicEffectBySlug(route.slug);
      if (!record) return null;
      return { title: record.name, type: "effect", body: renderEffectBody({ ...record, slug: route.slug }, context), review: localized?.review };
    }
    case "report": {
      const localized = locale ? await getLocalizedReport(route.slug, locale) : null;
      const record = locale ? localized?.record ?? null : await getPublicReportBySlug(route.slug);
      if (!record) return null;
      return { title: record.title, type: "report", body: renderReportBody(record, context), review: localized?.review, license: reportLicense(record) };
    }
    case "article": {
      const localized = locale ? await getLocalizedArticle(route.slug, locale) : null;
      const record = locale ? localized?.record ?? null : await getPublicEffectIndexArticleBySlug(route.slug);
      if (!record || record.kind === "blog" || record.publication_status !== "published") return null;
      return { title: record.title, type: "article", body: renderArticleBody({ ...record, slug: route.slug }, context), review: localized?.review };
    }
    case "replication": {
      const localized = locale ? await getPublicApiLocalizedReplication(route.slug, locale) : null;
      const record = locale ? localized?.record ?? null : await getPublicReplicationBySlug(route.slug);
      if (!record || !record.url || !isPublishableReplication(record)) return null;
      const effect = record.effect_slug && record.effect_slug !== "unknown" ? await getPublicEffectBySlug(record.effect_slug) : null;
      return {
        title: record.title,
        type: "replication",
        body: renderReplicationBody(record, context, effect?.name ?? null),
        review: localized?.review,
        license: record.license_name ? `${record.license_name}${record.license_url ? ` (${record.license_url})` : ""}` : "Rights remain with the credited creator or rightsholder",
      };
    }
    case "category": {
      const result = await loadCategoryMetadataRoute(route.key);
      if (result.kind === "redirect") {
        const key = result.target.split("/").filter(Boolean).pop();
        if (!key || key === route.key) return null;
        return loadRecord({ kind: "category", key }, locale, base).then((loaded) => loaded && { ...loaded, canonicalPath: `/category/${key}` });
      }
      if (result.kind !== "ok") return null;
      return { title: result.detail.definition.name, type: "category", body: renderCategoryBody(result.detail, context) };
    }
  }
}

export async function loadAgentMarkdown(input: { localeCode: string; sourcePath: string }): Promise<AgentMarkdownResult> {
  const localeCode = input.localeCode === "en" || isLocaleCode(input.localeCode) ? input.localeCode : "en";
  const route = agentRouteForPath(input.sourcePath);
  if (!route) return { status: 404, locale: localeCode };
  const base = editionBase(localeCode, PUBLIC_SITE.url);
  const loaded = await loadRecord(route, localeCode === "en" ? null : localeCode, base);
  if (!loaded) return { status: 404, locale: localeCode };
  const canonicalPath = loaded.canonicalPath ?? canonicalPathForRoute(route);
  const canonical = absoluteUrl(base, canonicalPath);
  const markdown = renderMarkdownDocument(
    {
      title: loaded.title,
      type: loaded.type,
      canonical,
      englishUrl: absoluteUrl(PUBLIC_SITE.url, canonicalPath),
      locale: localeCode,
      translation: translationOf(loaded.review),
      apiUrl: apiUrlForRoute(route, localeCode, API_LOCALES),
      license: loaded.license ?? siteLicense(SITE_FLAVOR_CONFIG),
    },
    loaded.body,
  );
  return { status: 200, markdown, canonical, locale: localeCode };
}
