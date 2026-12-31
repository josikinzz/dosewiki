import { atlasImage } from "../og/atlas/image";
import type { Metadata, MetadataRoute } from "next";
import {
  buildCanonicalPath,
  getPublicRoutePath,
  type PublicRouteIdentity,
} from "../../src/utils/publicRouteIdentity";
import {
  SITE_FLAVOR_CONFIG,
  type SiteFlavor,
  type SiteFlavorConfig,
  type SiteSocialCard,
} from "../../src/config/siteFlavor";
import { getRequestLocale, t } from "../../src/i18n/requestLocale";
import { formatMessage, msg, type UiLocale } from "../../src/i18n/messages";
import { translateMessage } from "../../src/i18n/serverMessages";
import { resolveLocaleIdentity } from "../../src/i18n/localeRegistry.mjs";
import { interfacePageIndexing } from "./interfacePageIndexing";
import { LIVE_LOCALE_CODES } from "./localeHostPolicy";
import { agentRouteForPath, apiUrlForRoute, markdownPathFor } from "../agent-markdown/routes";
import { editionBase } from "../agent-markdown/http";

export { buildCanonicalPath, getPublicRoutePath, type PublicRouteIdentity };

export const DEFAULT_PUBLIC_SITE_URL = SITE_FLAVOR_CONFIG.defaultSiteUrl;
export const PUBLIC_LAUNCH_SITE_URL = SITE_FLAVOR_CONFIG.launchSiteUrl;

type PublicSiteEnv = {
  NEXT_PUBLIC_SITE_URL?: string;
};

function normalizeSiteUrl(value: string | undefined): string | null {
  if (!value) {
    return null;
  }

  try {
    const url = new URL(value);
    url.pathname = "";
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

export function getPublicSiteUrl(
  env: PublicSiteEnv = { NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL },
  config: SiteFlavorConfig = SITE_FLAVOR_CONFIG,
): string {
  return normalizeSiteUrl(env.NEXT_PUBLIC_SITE_URL) ?? config.defaultSiteUrl;
}

export type PublicSiteIdentity = {
  flavor: SiteFlavor;
  name: string;
  titleSuffix: string;
  url: string;
  description: string;
  logoPath: string;
  socialCard: SiteSocialCard;
};

export function getPublicSite(
  config: SiteFlavorConfig = SITE_FLAVOR_CONFIG,
  env: PublicSiteEnv = { NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL },
): PublicSiteIdentity {
  return {
    flavor: config.flavor,
    name: config.name,
    titleSuffix: config.titleSuffix,
    url: getPublicSiteUrl(env, config),
    description: config.description,
    logoPath: config.logoPath,
    socialCard: config.socialCard,
  };
}

export const PUBLIC_SITE: PublicSiteIdentity = getPublicSite();

const MAX_META_DESCRIPTION_LENGTH = 180;
const MIN_META_DESCRIPTION_LENGTH = 50;

const SHORT_DESCRIPTION_SUFFIX = msg("Explore related {{siteName}} records, sources, and route context.");
const WIDE_CHARACTER = /[\u1100-\u115F\u2E80-\u303E\u3041-\u33FF\u3400-\u4DBF\u4E00-\u9FFF\uA960-\uA97F\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6\u{20000}-\u{3FFFD}]/u;
const SENTENCE_END = /[.!?\u2026\u3002\uFF01\uFF1F]$/u;
const CJK_SENTENCE_END = /[\u3002\uFF01\uFF1F]/gu;
const CJK_CLAUSE_BREAK = /[\u3001\uFF0C\uFF1B\uFF1A]/gu;

function buildShortDescriptionSuffix(siteName: string): string {
  return ` ${formatMessage(SHORT_DESCRIPTION_SUFFIX, { siteName })}`;
}

type PublicPageSocialImage = {
  path: string;
  width: number;
  height: number;
  alt: string;
};

export type PublicPageMetadataInput = {
  title: string;
  description: string;
  route?: PublicRouteIdentity;
  pathname?: string;
  noIndex?: boolean;
  indexable?: boolean;
  canonicalUrl?: string;
  languages?: Record<string, string>;
  socialImage?: PublicPageSocialImage;
  socialPath?: string;
  socialLocale?: string;
  // Markdown and JSON twins for <link rel="alternate">. Derived from the
  // canonical path when omitted; false suppresses them.
  machineAlternates?: false | { markdown?: string | null; json?: string | null };
};

// Open Graph wants language_TERRITORY (en_GB, zh_CN), not a BCP 47 tag.
export function openGraphLocale(locale: string): string {
  try {
    return resolveLocaleIdentity(locale).formattingLocale.replace("-", "_");
  } catch {
    return "en_GB";
  }
}

const API_LOCALE_CODES: readonly string[] = ["en", ...LIVE_LOCALE_CODES];

export function buildMachineAlternates(
  canonicalPath: string,
  locale: string,
  site: PublicSiteIdentity = PUBLIC_SITE,
): Record<string, string> {
  const route = agentRouteForPath(canonicalPath);
  if (!route) return {};
  const types: Record<string, string> = {
    "text/markdown": new URL(markdownPathFor(canonicalPath).slice(1), `${editionBase(locale, site.url)}/`).toString(),
  };
  const api = apiUrlForRoute(route, locale, API_LOCALE_CODES);
  if (api) types["application/json"] = api;
  return types;
}

export function buildSiteUrl(pathname = "/", site: PublicSiteIdentity = PUBLIC_SITE): string {
  return new URL(buildCanonicalPath(pathname), site.url).toString();
}

export function buildSiteAssetUrl(pathname: string, site: PublicSiteIdentity = PUBLIC_SITE): string {
  return /^https?:\/\//i.test(pathname) ? new URL(pathname).toString() : buildSiteUrl(pathname, site);
}

function displayWidth(text: string): number {
  let width = 0;
  for (const character of text) width += WIDE_CHARACTER.test(character) ? 2 : 1;
  return width;
}

function cutToWidth(text: string, maxWidth: number): string {
  let width = 0;
  let end = 0;
  for (const character of text) {
    width += WIDE_CHARACTER.test(character) ? 2 : 1;
    if (width > maxWidth) break;
    end += character.length;
  }
  return text.slice(0, end);
}

function buildLocalizedMetaDescription(description: string, siteName: string, locale: UiLocale): string {
  let normalized = description.replace(/\s+/g, " ").trim();
  const han = resolveLocaleIdentity(locale).coveragePolicy.script === "simplified-han";

  if (normalized && displayWidth(normalized) < MIN_META_DESCRIPTION_LENGTH) {
    const suffix = translateMessage(locale, SHORT_DESCRIPTION_SUFFIX, { siteName });
    if (suffix !== formatMessage(SHORT_DESCRIPTION_SUFFIX, { siteName })) {
      const sentence = SENTENCE_END.test(normalized) ? normalized : `${normalized}${han ? "\u3002" : "."}`;
      normalized = han ? `${sentence}${suffix}` : `${sentence} ${suffix}`;
    }
  }

  if (displayWidth(normalized) <= MAX_META_DESCRIPTION_LENGTH) {
    return normalized;
  }

  if (!han) {
    const truncated = normalized.slice(0, MAX_META_DESCRIPTION_LENGTH - 3);
    const lastSpaceIndex = truncated.lastIndexOf(" ");
    const snippet = lastSpaceIndex > 100 ? truncated.slice(0, lastSpaceIndex) : truncated;
    return `${snippet.trimEnd()}...`;
  }

  const truncated = cutToWidth(normalized, MAX_META_DESCRIPTION_LENGTH - 2);
  const lastBreak = (pattern: RegExp) =>
    [...truncated.matchAll(pattern)].map((match) => match.index ?? -1).filter((index) => displayWidth(truncated.slice(0, index)) > 100).pop();
  const sentenceEnd = lastBreak(CJK_SENTENCE_END);
  if (sentenceEnd !== undefined) {
    return truncated.slice(0, sentenceEnd + 1);
  }
  const clauseBreak = lastBreak(CJK_CLAUSE_BREAK) ?? lastBreak(/ /g);
  return `${truncated.slice(0, clauseBreak ?? truncated.length).trimEnd()}\u2026`;
}

function buildMetaDescription(description: string, siteName: string, locale: UiLocale): string {
  if (locale !== "en") {
    return buildLocalizedMetaDescription(description, siteName, locale);
  }

  let normalized = description.replace(/\s+/g, " ").trim();

  if (normalized && normalized.length < MIN_META_DESCRIPTION_LENGTH) {
    normalized = `${normalized.replace(/\.$/, "")}.${buildShortDescriptionSuffix(siteName)}`;
  }

  if (normalized.length <= MAX_META_DESCRIPTION_LENGTH) {
    return normalized;
  }

  const truncated = normalized.slice(0, MAX_META_DESCRIPTION_LENGTH - 3);
  const lastSpaceIndex = truncated.lastIndexOf(" ");
  const snippet = lastSpaceIndex > 100 ? truncated.slice(0, lastSpaceIndex) : truncated;

  return `${snippet.trimEnd()}...`;
}

function composePageTitle(title: string, site: PublicSiteIdentity): string {
  const pageName = title.trim();
  return pageName ? `${t(pageName)} - ${site.titleSuffix}` : site.titleSuffix;
}

export function buildPublicPageMetadata(
  input: PublicPageMetadataInput,
  site: PublicSiteIdentity = PUBLIC_SITE,
): Metadata {
  const canonicalPath = buildCanonicalPath(input.pathname ?? (input.route ? getPublicRoutePath(input.route) : "/"));
  const interfaceIndexing = input.noIndex || input.indexable || input.canonicalUrl || input.languages
    ? {}
    : interfacePageIndexing(canonicalPath, getRequestLocale());
  const { title, description, noIndex = false, indexable = false, canonicalUrl, languages, socialImage, machineAlternates } = { ...input, ...interfaceIndexing };
  const absoluteUrl = canonicalUrl ?? buildSiteUrl(canonicalPath, site);
  const requestLocale = getRequestLocale();
  const atlas = site.flavor === "dosewiki"
    ? atlasImage(input.socialLocale ?? requestLocale, input.socialPath ?? canonicalPath, t(title))
    : undefined;
  const socialCard = atlas ?? socialImage ?? {
    path: site.socialCard.path,
    width: site.socialCard.width,
    height: site.socialCard.height,
    alt: t(msg("{{siteName}} logo"), { siteName: site.name }),
  };
  const socialCardUrl = buildSiteAssetUrl(socialCard.path, site);
  const metaDescription = buildMetaDescription(description, site.name, requestLocale);
  const pageTitle = composePageTitle(title, site);
  const types = machineAlternates === false
    ? {}
    : machineAlternates
      ? Object.fromEntries(
          [["text/markdown", machineAlternates.markdown], ["application/json", machineAlternates.json]]
            .filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].length > 0),
        )
      : buildMachineAlternates(canonicalPath, requestLocale, site);

  return {
    title: pageTitle,
    description: metaDescription,
    alternates: {
      canonical: absoluteUrl,
      ...(languages ? { languages } : {}),
      ...(Object.keys(types).length > 0 ? { types } : {}),
    },
    openGraph: {
      title: pageTitle,
      description: metaDescription,
      url: absoluteUrl,
      siteName: site.name,
      type: "website",
      locale: openGraphLocale(requestLocale),
      images: [
        {
          url: socialCardUrl,
          width: socialCard.width,
          height: socialCard.height,
          alt: socialCard.alt,
        },
      ],
    },
    twitter: {
      card: "summary",
      title: pageTitle,
      description: metaDescription,
      images: [socialCardUrl],
    },
    ...(noIndex
      ? { robots: { index: false, follow: false } }
      : indexable
        ? { robots: { index: true, follow: true } }
        : {}),
  };
}

export function buildPublicSitemapEntry(
  pathname: string,
  site: PublicSiteIdentity = PUBLIC_SITE,
): MetadataRoute.Sitemap[number] {
  const canonicalPath = buildCanonicalPath(pathname);

  return {
    url: buildSiteUrl(canonicalPath, site),
    changeFrequency: canonicalPath === "/" ? "daily" : "weekly",
    priority: canonicalPath === "/" ? 1 : canonicalPath.startsWith("/reports/") ? 0.6 : 0.8,
  };
}
