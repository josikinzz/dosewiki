// schema.org JSON-LD builders for pages without a record-specific schema in
// src/utils/seo/structuredData.ts. Pure: callers pass loaded data and URLs.

import { SITE_FLAVOR_CONFIG, type SiteFlavorConfig } from "../../src/config/siteFlavor";
import { PUBLIC_SITE, buildSiteAssetUrl, buildSiteUrl, type PublicSiteIdentity } from "./publicSite";
import { getRequestLocale } from "../../src/i18n/requestLocale";
import { resolveLocaleIdentity } from "../../src/i18n/localeRegistry.mjs";
import { resolveTripReportLicense, type TripReport } from "../../src/types/tripReport";
import type { PublicEffectIndexArticle } from "../data/publicData.shared";

type JsonLdNode = Record<string, unknown>;

// Same escaping as serializeJsonLd: safe inside a <script> element.
export function serializeJsonLdNode(node: object | object[]): string {
  return JSON.stringify(node)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function siteLicenseUrl(config: SiteFlavorConfig = SITE_FLAVOR_CONFIG, site: PublicSiteIdentity = PUBLIC_SITE): string {
  const href = config.footer.licence.linkHref;
  return /^https?:\/\//i.test(href) ? href : buildSiteUrl(href, site);
}

function organizationId(site: PublicSiteIdentity): string {
  return `${site.url}/#organization`;
}

export function buildOrganizationNode(
  site: PublicSiteIdentity = PUBLIC_SITE,
  config: SiteFlavorConfig = SITE_FLAVOR_CONFIG,
): JsonLdNode {
  return {
    "@type": "Organization",
    "@id": organizationId(site),
    name: config.organization.publisherName,
    url: site.url,
    logo: buildSiteAssetUrl(site.logoPath, site),
  };
}

// Home: WebSite with a sitelinks SearchAction, plus the publisher.
export function buildHomeJsonLd(input: {
  url: string;
  inLanguage: string;
  description?: string;
  site?: PublicSiteIdentity;
  config?: SiteFlavorConfig;
}): JsonLdNode {
  const site = input.site ?? PUBLIC_SITE;
  const config = input.config ?? SITE_FLAVOR_CONFIG;
  const origin = new URL(input.url).origin;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${input.url.replace(/\/$/, "")}/#website`,
        url: input.url,
        name: site.name,
        description: input.description ?? site.description,
        inLanguage: input.inLanguage,
        license: siteLicenseUrl(config, site),
        publisher: { "@id": organizationId(site) },
        potentialAction: {
          "@type": "SearchAction",
          target: { "@type": "EntryPoint", urlTemplate: `${origin}/search?q={search_term_string}` },
          "query-input": "required name=search_term_string",
        },
      },
      buildOrganizationNode(site, config),
    ],
  };
}

export type BreadcrumbItem = { name: string; url: string };

export function buildBreadcrumbJsonLd(items: BreadcrumbItem[]): JsonLdNode {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

// Article-like records (trip reports, editorial articles, blog posts).
export function buildCreativeWorkJsonLd(input: {
  type?: "Article" | "BlogPosting" | "Report";
  url: string;
  headline: string;
  description?: string | null;
  inLanguage: string;
  authors?: string[];
  datePublished?: string | null;
  dateModified?: string | null;
  license?: string | null;
  keywords?: string[];
  about?: string[];
  site?: PublicSiteIdentity;
  config?: SiteFlavorConfig;
}): JsonLdNode {
  const site = input.site ?? PUBLIC_SITE;
  const config = input.config ?? SITE_FLAVOR_CONFIG;
  const authors = (input.authors ?? []).map((name) => name.trim()).filter(Boolean);
  return {
    "@context": "https://schema.org",
    "@type": input.type ?? "Article",
    "@id": `${input.url}#article`,
    url: input.url,
    mainEntityOfPage: { "@type": "WebPage", "@id": input.url },
    headline: input.headline.slice(0, 110),
    name: input.headline,
    ...(input.description ? { description: input.description } : {}),
    inLanguage: input.inLanguage,
    isAccessibleForFree: true,
    ...(input.datePublished ? { datePublished: input.datePublished } : {}),
    ...((input.dateModified || input.datePublished) ? { dateModified: input.dateModified || input.datePublished } : {}),
    license: input.license ?? siteLicenseUrl(config, site),
    ...(input.keywords?.length ? { keywords: input.keywords } : {}),
    ...(input.about?.length ? { about: input.about.map((name) => ({ "@type": "Thing", name })) } : {}),
    author: authors.length > 0
      ? authors.map((name) => ({ "@type": "Person", name }))
      : { "@type": "Organization", name: config.organization.contributorsName, url: site.url },
    publisher: { "@type": "Organization", "@id": organizationId(site), name: config.organization.publisherName, url: site.url },
  };
}

// Index pages that list other pages.
export function buildCollectionPageJsonLd(input: {
  url: string;
  name: string;
  description?: string | null;
  inLanguage: string;
  items: Array<{ name: string; url: string }>;
  limit?: number;
}): JsonLdNode {
  const items = input.items.slice(0, input.limit ?? 100);
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": input.url,
    url: input.url,
    name: input.name,
    ...(input.description ? { description: input.description } : {}),
    inLanguage: input.inLanguage,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: items.length,
      itemListElement: items.map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.name, url: item.url })),
    },
  };
}

// ---- Page-level helpers: each returns one serialized JSON-LD script body.

function requestLanguage(): string {
  return resolveLocaleIdentity(getRequestLocale()).htmlLanguage;
}

function crumbs(...items: Array<[string, string]>): BreadcrumbItem[] {
  return [["Home", "/"] as [string, string], ...items].map(([name, path]) => ({ name, url: buildSiteUrl(path) }));
}

export function homePageJsonLd(description?: string): string {
  return serializeJsonLdNode(buildHomeJsonLd({ url: buildSiteUrl("/"), inLanguage: requestLanguage(), description }));
}

export function substanceBreadcrumbJsonLd(name: string, slug: string) {
  return buildBreadcrumbJsonLd(crumbs(["Substances", "/substances"], [name, `/${slug}`]));
}

export function effectBreadcrumbJsonLd(name: string, slug: string) {
  return buildBreadcrumbJsonLd(crumbs(["Effects", "/effects"], [name, `/effects/${slug}`]));
}

export function categoryBreadcrumbJsonLd(name: string, key: string): string {
  return serializeJsonLdNode(buildBreadcrumbJsonLd(crumbs(["Substances", "/substances"], [name, `/category/${key}`])));
}

export function reportPageJsonLd(report: Pick<TripReport, "slug" | "title" | "introduction" | "subject" | "substances" | "tags" | "license">): string {
  const url = buildSiteUrl(`/reports/${report.slug}`);
  return serializeJsonLdNode([
    buildCreativeWorkJsonLd({
      type: "Report",
      url,
      headline: report.title,
      description: report.introduction?.replace(/\s+/g, " ").trim().slice(0, 300) || null,
      inLanguage: requestLanguage(),
      authors: report.subject?.name ? [report.subject.name] : [],
      license: resolveTripReportLicense(report.license) === "public-domain"
        ? "https://creativecommons.org/publicdomain/mark/1.0/"
        : null,
      keywords: report.tags,
      about: (report.substances ?? []).map((substance) => substance.name).filter(Boolean),
    }),
    buildBreadcrumbJsonLd(crumbs(["Reports", "/reports"], [report.title, `/reports/${report.slug}`])),
  ]);
}

export function articlePageJsonLd(article: Pick<PublicEffectIndexArticle, "slug" | "title" | "shortDescription" | "publicationDate" | "authors" | "tags">): string {
  const url = buildSiteUrl(`/articles/${article.slug}`);
  return serializeJsonLdNode([
    buildCreativeWorkJsonLd({
      url,
      headline: article.title,
      description: article.shortDescription,
      inLanguage: requestLanguage(),
      authors: article.authors,
      datePublished: article.publicationDate,
      keywords: article.tags,
    }),
    buildBreadcrumbJsonLd(crumbs(["Articles", "/articles"], [article.title, `/articles/${article.slug}`])),
  ]);
}

export function blogPostPageJsonLd(post: { slug: string; title: string; dateTime: string | null; author?: string; bylineAuthors?: Array<{ name: string }> }, description?: string): string {
  const url = buildSiteUrl(`/blog/${post.slug}`);
  return serializeJsonLdNode([
    buildCreativeWorkJsonLd({
      type: "BlogPosting",
      url,
      headline: post.title,
      description,
      inLanguage: requestLanguage(),
      authors: post.bylineAuthors?.map((author) => author.name) ?? (post.author ? [post.author] : []),
      datePublished: post.dateTime,
    }),
    buildBreadcrumbJsonLd(crumbs(["Blog", "/blog"], [post.title, `/blog/${post.slug}`])),
  ]);
}

export function collectionPageJsonLd(input: { path: string; name: string; description?: string | null; trail?: Array<[string, string]> }): string {
  return serializeJsonLdNode([
    buildCollectionPageJsonLd({
      url: buildSiteUrl(input.path),
      name: input.name,
      description: input.description,
      inLanguage: requestLanguage(),
      items: [],
    }),
    buildBreadcrumbJsonLd(crumbs(...(input.trail ?? []), [input.name, input.path])),
  ]);
}

export function contributorPageJsonLd(input: { path: string; name: string; description?: string | null }): string {
  const url = buildSiteUrl(input.path);
  return serializeJsonLdNode([
    {
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      "@id": url,
      url,
      inLanguage: requestLanguage(),
      mainEntity: {
        "@type": "Person",
        name: input.name,
        url,
        ...(input.description ? { description: input.description } : {}),
      },
    },
    buildBreadcrumbJsonLd(crumbs(["About", "/about"], [input.name, input.path])),
  ]);
}
