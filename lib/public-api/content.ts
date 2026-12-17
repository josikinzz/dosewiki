import type {
  PublicEffectArticle,
  PublicEffectIndexArticle,
  PublicEffectPreview,
  PublicReportPreview,
  TripReportDetailRecord,
} from "@server/data/publicData";
import type { CategoryDetail } from "@/data/builders/library";
import { resolveTripReportLicense } from "@/types/tripReport";
import { publicHref } from "@/utils/publicHref";
import { PUBLIC_API_LOCALES, availableLanguages, localeApiUrl, localePageUrl } from "./locales";
import { PUBLIC_API_BASE_PATH, publicApiSubstancePaths } from "./v1";

// Every projection here is an allow-list: a field reaches the API only when it
// is named below, so editorial fields added to a record stay private.

export type PublicApiContentPaths = { page: string; api: string };

export const publicApiContentPaths = {
  effect: (slug: string): PublicApiContentPaths => ({
    page: publicHref.effect(slug),
    api: `${PUBLIC_API_BASE_PATH}/effects/${slug}`,
  }),
  report: (slug: string): PublicApiContentPaths => ({
    page: publicHref.report(slug),
    api: `${PUBLIC_API_BASE_PATH}/reports/${slug}`,
  }),
  article: (slug: string): PublicApiContentPaths => ({
    page: `/articles/${slug}`,
    api: `${PUBLIC_API_BASE_PATH}/articles/${slug}`,
  }),
  category: (key: string): PublicApiContentPaths => ({
    page: publicHref.category(key),
    api: `${PUBLIC_API_BASE_PATH}/categories/${key}`,
  }),
};

const ENGLISH = PUBLIC_API_LOCALES[0];

// Like substances, `url` and `api_url` name the English record. A localized
// response adds a `translation` object that carries the edition's URLs.
function links(paths: PublicApiContentPaths) {
  return {
    url: localePageUrl(ENGLISH, paths.page),
    api_url: localeApiUrl(ENGLISH, paths.api),
    available_languages: availableLanguages(paths.page, paths.api),
  };
}

const SUMMARY_LENGTH = 280;

function excerpt(value: string | null | undefined): string {
  const normalized = (value ?? "").replace(/\s+/g, " ").trim();
  return normalized.length <= SUMMARY_LENGTH
    ? normalized
    : `${normalized.slice(0, SUMMARY_LENGTH).trimEnd()}…`;
}

function optional<K extends string, V>(key: K, value: V | null | undefined): Partial<Record<K, V>> {
  return value === undefined || value === null || value === "" ? {} : ({ [key]: value } as Record<K, V>);
}

export function projectPublicApiEffectPreview(effect: PublicEffectPreview) {
  return {
    slug: effect.slug,
    name: effect.name,
    summary: effect.summary,
    tags: effect.tags ?? [],
    featured: Boolean(effect.featured),
    ...links(publicApiContentPaths.effect(effect.slug)),
  };
}

export function projectPublicApiEffectDetail(
  effect: PublicEffectArticle,
  slug: string,
) {
  const paths = publicApiContentPaths.effect(slug);
  return {
    slug,
    name: effect.name,
    summary: effect.summary,
    tags: effect.tags ?? [],
    featured: Boolean(effect.featured),
    description_raw: effect.description_raw ?? "",
    ...optional("long_summary_raw", effect.long_summary_raw),
    ...optional("analysis_raw", effect.analysis_raw),
    ...optional("style_variations_raw", effect.style_variations_raw),
    ...optional("personal_commentary_raw", effect.personal_commentary_raw),
    see_also: (effect.see_also ?? []).map(({ location, title }) => ({ location, title })),
    external_links: (effect.external_links ?? []).map(({ url, title }) => ({ url, title })),
    subarticles: (effect.subarticles ?? []).map(({ id, title }) => ({ id, title })),
    contributors: effect.contributors ?? [],
    citations: (effect.citations ?? []).map(({ url, text, from }) => ({ url, text, ...optional("from", from) })),
    replications_api_url: localeApiUrl(ENGLISH, `${paths.api}/replications`),
    ...links(paths),
  };
}

export function projectPublicApiReportPreview(report: PublicReportPreview) {
  return {
    slug: report.slug,
    title: report.title,
    author: report.author,
    ...optional("author_profile_key", report.authorProfileKey),
    featured: Boolean(report.featured),
    substances: report.substances.map(({ name, dose, roa }) => ({
      name,
      ...optional("dose", dose),
      ...optional("roa", roa),
    })),
    summary: excerpt(report.introduction),
    ...optional("published_at", report.publishedAt),
    ...links(publicApiContentPaths.report(report.slug)),
  };
}

const timeline = (entries: TripReportDetailRecord["onset"] | undefined) =>
  (entries ?? []).map(({ time, description }) => ({ ...optional("time", time), description }));

export function projectPublicApiReportDetail(
  report: TripReportDetailRecord,
  slug: string,
) {
  const subject = report.subject ?? { name: "" };
  return {
    slug,
    title: report.title,
    featured: Boolean(report.featured),
    subject: {
      name: subject.name,
      ...optional("profile_key", subject.profile_key),
      ...optional("avatar_url", subject.avatar_url),
      ...optional("trip_date", subject.trip_date),
      ...optional("age", subject.age),
      ...optional("gender", subject.gender),
      ...optional("height", subject.height),
      ...optional("weight", subject.weight),
      ...optional("medications", subject.medications),
      ...optional("setting", subject.setting),
      ...optional("pdf_url", subject.pdf_url),
    },
    substances: (report.substances ?? []).map(({ name, dose, roa }) => ({
      name,
      ...optional("dose", dose),
      ...optional("roa", roa),
    })),
    ...optional("introduction", report.introduction),
    onset: timeline(report.onset),
    peak: timeline(report.peak),
    offset: timeline(report.offset),
    ...optional("conclusion", report.conclusion),
    tags: report.tags ?? [],
    license: resolveTripReportLicense(report.license),
    ...links(publicApiContentPaths.report(slug)),
  };
}

export function isPublicApiArticle(article: Pick<PublicEffectIndexArticle, "kind" | "publication_status">): boolean {
  return article.kind !== "blog" && article.publication_status === "published";
}

export function projectPublicApiArticleDetail(
  article: PublicEffectIndexArticle,
  slug: string,
) {
  return {
    slug,
    title: article.title,
    tags: article.tags ?? [],
    featured: Boolean(article.featured),
    ...optional("short_description", article.shortDescription),
    ...optional("teaser", article.teaser),
    ...optional("publication_date", article.publicationDate),
    ...optional("cover_image_url", article.coverImageUrl),
    authors: article.authors ?? [],
    author_profile_keys: article.authorProfileKeys ?? [],
    body_format: article.bodyFormat ?? "vcode",
    body_raw: article.body_raw ?? "",
    citations: (article.citations ?? []).map(({ url, text }) => ({ url, text })),
    ...links(publicApiContentPaths.article(slug)),
  };
}

export function projectPublicApiCategoryDetail(
  detail: CategoryDetail,
  translate: (text: string) => string,
) {
  const key = detail.definition.key;
  const paths = publicApiContentPaths.category(key);
  return {
    key,
    name: translate(detail.definition.name),
    ...optional("classification", detail.classification),
    total: detail.total,
    groups: detail.groups.map((group) => ({
      name: translate(group.name),
      substances: group.drugs.map((drug) => {
        const substance = publicApiSubstancePaths(drug.slug);
        return {
          slug: drug.slug,
          name: drug.name,
          ...optional("alias", drug.alias),
          url: localePageUrl(ENGLISH, substance.page),
          api_url: localeApiUrl(ENGLISH, substance.api),
        };
      }),
    })),
    ...links(paths),
  };
}
