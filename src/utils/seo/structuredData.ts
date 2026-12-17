import type { SubstanceArticle } from "../../schema";
import type { Reference } from "../../schema/substance/shared";
import type { SubjectiveEffectArticle } from "../../features/effects/articleSectionModel";
import { SITE_FLAVOR_CONFIG, type SiteFlavorConfig } from "../../config/siteFlavor";
import { stripCitationTokens } from "../../lib/citations/citationTokens";
import { hasKnownCreator } from "../../features/effects/components/replicationCredit";
import { getReferenceDisplayTitle } from "../../lib/citations/referenceModel";
import { formatMessage, msg, type Translate } from "../../i18n/messages";

interface ArticleSchema {
  "@context": "https://schema.org";
  "@type": "Article";
  "@id": string;
  url: string;
  headline: string;
  name: string;
  alternateName?: string[];
  description: string;
  mainEntityOfPage: {
    "@type": "WebPage";
    "@id": string;
  };
  about: DrugSchema | DefinedTermSchema;
  citation?: CitationSchema[];
  keywords?: string[];
  inLanguage: string;
  translationOfWork?: {
    "@type": "Article";
    "@id": string;
    url: string;
    inLanguage: string;
  };
  creativeWorkStatus?: string;
  isAccessibleForFree: boolean;
  dateModified?: string;
  license?: string;
  author: {
    "@type": "Organization";
    name: string;
    url: string;
  };
  publisher: {
    "@type": "Organization";
    name: string;
    url: string;
  };
}

interface DrugSchema {
  "@type": "Drug";
  name: string;
  alternateName?: string[];
  description?: string;
  drugClass?: string[];
  mechanismOfAction?: string;
}

interface DefinedTermSchema {
  "@type": "DefinedTerm";
  name: string;
  description?: string;
  inDefinedTermSet: {
    "@type": "DefinedTermSet";
    name: string;
    url: string;
  };
}

interface CitationSchema {
  "@type": "CreativeWork";
  name: string;
  url?: string;
  author?: {
    "@type": "Person";
    name: string;
  }[];
  datePublished?: string;
  publisher?: {
    "@type": "Organization";
    name: string;
  };
  identifier?: string[];
  isAccessibleForFree?: boolean;
}

interface ItemListEntry {
  name: string;
  url: string;
}

interface ItemListSchema {
  "@context": "https://schema.org";
  "@type": "ItemList";
  "@id": string;
  name: string;
  description?: string;
  url: string;
  inLanguage: string;
  numberOfItems: number;
  mainEntityOfPage: {
    "@type": "WebPage";
    "@id": string;
  };
  itemListElement: Array<{
    "@type": "ListItem";
    position: number;
    name: string;
    url: string;
  }>;
}

interface MediaObjectSchema {
  "@context": "https://schema.org";
  "@type": "ImageObject" | "VideoObject" | "AudioObject";
  "@id": string;
  url: string;
  name: string;
  description?: string;
  contentUrl: string;
  thumbnailUrl?: string;
  width?: number;
  height?: number;
  encodingFormat?: string;
  duration?: string;
  uploadDate?: string;
  creditText?: string;
  copyrightNotice?: string;
  license?: string;
  acquireLicensePage?: string;
  creator?: {
    "@type": "Person";
    name: string;
    url?: string;
  };
  mainEntityOfPage: {
    "@type": "WebPage";
    "@id": string;
  };
  isPartOf?: {
    "@type": "WebSite";
    name: string;
    url: string;
  };
}

type JsonLdSchema = ArticleSchema | ItemListSchema | MediaObjectSchema;

export type StructuredDataTranslation = {
  inLanguage: string;
  englishUrl: string;
  status: "human_reviewed" | "machine_translated" | "untranslated";
};

const SOURCE_LANGUAGE = "en-US";

function claimedTranslation(translation: StructuredDataTranslation | undefined) {
  return translation && translation.status !== "untranslated" ? translation : undefined;
}

function translationFields(translation: StructuredDataTranslation | undefined) {
  if (!translation) return { inLanguage: SOURCE_LANGUAGE };
  return {
    inLanguage: translation.inLanguage,
    translationOfWork: {
      "@type": "Article" as const,
      "@id": `${translation.englishUrl}#article`,
      url: translation.englishUrl,
      inLanguage: SOURCE_LANGUAGE,
    },
    creativeWorkStatus: translation.status,
  };
}

const SUBJECTIVE_EFFECT_INDEX = "Subjective Effect Index";

export function subjectiveEffectIndexName(config: SiteFlavorConfig, translate: Translate): string {
  const name = config.organization.subjectiveEffectIndexName;
  return name.endsWith(SUBJECTIVE_EFFECT_INDEX)
    ? `${name.slice(0, -SUBJECTIVE_EFFECT_INDEX.length)}${translate(msg("Subjective Effect Index"))}`
    : name;
}

function cleanText(value: string | null | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  return stripCitationTokens(value) || undefined;
}

function getSchemaSiteUrl(url: string, config: SiteFlavorConfig): string {
  try {
    return new URL(url).origin;
  } catch {
    return config.launchSiteUrl;
  }
}

function articleLicense(config: SiteFlavorConfig, siteUrl: string): string {
  const href = config.footer.licence.linkHref;
  return /^https?:\/\//i.test(href) ? href : new URL(href, siteUrl).toString();
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}

function generateDescription(article: SubstanceArticle, translate: Translate): string {
  const summary = cleanText(article.summary);
  if (summary) {
    return summary;
  }

  const name = article.identification?.common_name || article.title;
  const psychoactive = article.classification?.psychoactive_class ?? [];
  const chemical = article.classification?.chemical_class ?? [];
  const values = {
    name,
    psychoactiveClass: psychoactive.map((value) => translate(value)).join(", "),
    chemicalClass: chemical.map((value) => translate(value)).join(", "),
  };

  if (psychoactive.length > 0 && chemical.length > 0) {
    return translate(msg("{{name}} is a {{psychoactiveClass}} ({{chemicalClass}})"), values);
  }
  if (psychoactive.length > 0) {
    return translate(msg("{{name}} is a {{psychoactiveClass}}"), values);
  }
  if (chemical.length > 0) {
    return translate(msg("{{name}} ({{chemicalClass}})"), values);
  }
  return translate(msg("Dosage, effects, and safety information for {{name}}."), values);
}

function referenceIdentifier(reference: Reference): string[] | undefined {
  const identifiers = unique([
    reference.doi ? `doi:${reference.doi}` : "",
    reference.pmid ? `pmid:${reference.pmid}` : "",
    reference.isbn ? `isbn:${reference.isbn}` : "",
  ]);

  return identifiers.length > 0 ? identifiers : undefined;
}

function referenceDate(reference: Reference): string | undefined {
  const date = cleanText(reference.date);

  if (date) {
    return date;
  }

  return reference.year ? String(reference.year) : undefined;
}

function referencePublisher(reference: Reference): CitationSchema["publisher"] | undefined {
  const name = cleanText(reference.publisher) ?? cleanText(reference.siteName) ?? cleanText(reference.containerTitle);

  return name
    ? {
        "@type": "Organization",
        name,
      }
    : undefined;
}

function buildCitationSchema(reference: Reference): CitationSchema | null {
  const name = getReferenceDisplayTitle(reference);

  if (!name) {
    return null;
  }

  const url = cleanText(reference.url) ?? cleanText(reference.archiveUrl);

  return {
    "@type": "CreativeWork",
    name,
    url,
    author:
      reference.authors?.length > 0
        ? reference.authors.flatMap((author) => {
            const name = cleanText(author);
            return name ? [{ "@type": "Person" as const, name }] : [];
          })
        : undefined,
    datePublished: referenceDate(reference),
    publisher: referencePublisher(reference),
    identifier: referenceIdentifier(reference),
    isAccessibleForFree: reference.access === "open" ? true : undefined,
  };
}

function buildCitationSchemas(article: SubstanceArticle): CitationSchema[] | undefined {
  const citations = (article.references ?? [])
    .flatMap((reference) => {
      const citation = buildCitationSchema(reference);
      return citation ? [citation] : [];
    })
    .slice(0, 25);

  return citations.length > 0 ? citations : undefined;
}

function buildEffectCitationSchemas(effect: SubjectiveEffectArticle): CitationSchema[] | undefined {
  const citations = (effect.citations ?? [])
    .flatMap((citation) => {
      const url = cleanText(citation.url);
      const name = cleanText(citation.text) ?? cleanText(citation.from) ?? url;

      if (!name) {
        return [];
      }

      return [
        {
          "@type": "CreativeWork" as const,
          name,
          url,
          publisher: citation.from
            ? {
                "@type": "Organization" as const,
                name: citation.from,
              }
            : undefined,
        },
      ];
    })
    .slice(0, 25);

  return citations.length > 0 ? citations : undefined;
}

export function buildSubstanceSchema(
  article: SubstanceArticle,
  url?: string,
  config: SiteFlavorConfig = SITE_FLAVOR_CONFIG,
  translationInput?: StructuredDataTranslation,
  translate: Translate = formatMessage,
): ArticleSchema {
  const translation = claimedTranslation(translationInput);
  const pageUrl = url ?? config.launchSiteUrl;
  const name = article.identification?.common_name || article.title;
  const alternateNames = unique(article.identification?.alternative_names ?? []);
  const siteUrl = getSchemaSiteUrl(pageUrl, config);

  const description = generateDescription(article, translate);

  const keywords: string[] = [];
  if (article.classification?.psychoactive_class) {
    keywords.push(...article.classification.psychoactive_class);
  }
  if (article.classification?.chemical_class) {
    keywords.push(...article.classification.chemical_class);
  }
  if (article.index_categories) {
    keywords.push(...article.index_categories);
  }

  const drugSchema: DrugSchema = {
    "@type": "Drug",
    name,
    alternateName: alternateNames.length > 0 ? alternateNames : undefined,
    description: cleanText(article.summary),
    drugClass: article.classification?.psychoactive_class,
    mechanismOfAction: article.pharmacology.binding_sites
      .flatMap((entry) => {
        const tag = cleanText(entry.tag);
        return tag ? [tag] : [];
      })
      .join("; ") || undefined,
  };

  return {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": `${pageUrl}#article`,
    url: pageUrl,
    headline: translation ? name : translate(msg("{{name}} dosage, duration, effects, interactions, and safety information"), { name }),
    name,
    alternateName: alternateNames.length > 0 ? alternateNames : undefined,
    description,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": pageUrl,
    },
    about: drugSchema,
    citation: buildCitationSchemas(article),
    keywords: unique(keywords).length > 0 ? unique(keywords) : undefined,
    ...translationFields(translation),
    isAccessibleForFree: true,
    license: articleLicense(config, siteUrl),
    author: {
      "@type": "Organization",
      name: config.organization.contributorsName,
      url: siteUrl,
    },
    publisher: {
      "@type": "Organization",
      name: config.organization.publisherName,
      url: siteUrl,
    },
  };
}

export function buildSubjectiveEffectSchema(
  effect: SubjectiveEffectArticle,
  url?: string,
  config: SiteFlavorConfig = SITE_FLAVOR_CONFIG,
  translationInput?: StructuredDataTranslation,
  translate: Translate = formatMessage,
): ArticleSchema {
  const translation = claimedTranslation(translationInput);
  const pageUrl = url ?? new URL("/effects", config.launchSiteUrl).toString();
  const description = cleanText(effect.summary)
    ?? translate(msg("{{name}} subjective effect entry in {{siteName}}."), { name: effect.name, siteName: config.name });
  const keywords = unique(effect.tags ?? []);
  const siteUrl = getSchemaSiteUrl(pageUrl, config);
  const effectsIndexUrl = new URL("/effects", siteUrl).toString();

  return {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": `${pageUrl}#article`,
    url: pageUrl,
    headline: translation ? effect.name : translate(msg("{{name}} subjective effect description, related substances, and references"), { name: effect.name }),
    name: effect.name,
    description,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": pageUrl,
    },
    about: {
      "@type": "DefinedTerm",
      name: effect.name,
      description,
      inDefinedTermSet: {
        "@type": "DefinedTermSet",
        name: subjectiveEffectIndexName(config, translate),
        url: effectsIndexUrl,
      },
    },
    citation: buildEffectCitationSchemas(effect),
    keywords: keywords.length > 0 ? keywords : undefined,
    ...translationFields(translation),
    isAccessibleForFree: true,
    license: articleLicense(config, siteUrl),
    author: {
      "@type": "Organization",
      name: config.organization.contributorsName,
      url: siteUrl,
    },
    publisher: {
      "@type": "Organization",
      name: config.organization.publisherName,
      url: siteUrl,
    },
  };
}

export function buildItemListSchema(input: {
  url: string;
  name: string;
  description?: string;
  items: ItemListEntry[];
  idSuffix?: string;
  inLanguage?: string;
}): ItemListSchema {
  const items = input.items.filter((item) => cleanText(item.name) && cleanText(item.url));

  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    "@id": `${input.url}#${input.idSuffix ?? "item-list"}`,
    name: input.name,
    description: cleanText(input.description),
    url: input.url,
    inLanguage: input.inLanguage ?? SOURCE_LANGUAGE,
    numberOfItems: items.length,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": input.url,
    },
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      url: item.url,
    })),
  };
}

export interface ReplicationSchemaInput {
  slug: string;
  title: string;
  type: "image" | "video" | "audio";
  contentUrl: string;
  thumbnailUrl?: string;
  width?: number;
  height?: number;
  format?: string;
  durationSeconds?: number;
  createdAt?: string;
  artist?: string;
  artistUrl?: string;
  creditLine?: string;
  rightsholder?: string;
  licenseName?: string;
  licenseUrl?: string;
  effectName?: string | null;
}

export function buildReplicationSchema(
  input: ReplicationSchemaInput,
  url: string,
  config: SiteFlavorConfig = SITE_FLAVOR_CONFIG,
  translate: Translate = formatMessage,
): MediaObjectSchema {
  const siteUrl = getSchemaSiteUrl(url, config);
  const creator = cleanText(input.artist);
  const hasNamedCreator = hasKnownCreator(creator);

  return {
    "@context": "https://schema.org",
    "@type":
      input.type === "video"
        ? "VideoObject"
        : input.type === "audio"
          ? "AudioObject"
          : "ImageObject",
    "@id": `${url}#media`,
    url,
    name: input.title,
    description: cleanText(
      input.effectName
        ? translate(msg("A replication of the subjective effect {{effect}}."), { effect: input.effectName })
        : undefined,
    ),
    contentUrl: input.contentUrl,
    thumbnailUrl: input.thumbnailUrl,
    width: input.width,
    height: input.height,
    encodingFormat: input.format ? input.format.toLowerCase() : undefined,
    duration: input.durationSeconds
      ? `PT${Math.round(input.durationSeconds)}S`
      : undefined,
    uploadDate: input.createdAt,
    creditText: cleanText(input.creditLine),
    copyrightNotice: cleanText(input.rightsholder ?? (hasNamedCreator ? creator : undefined)),
    license: input.licenseUrl ?? undefined,
    acquireLicensePage: input.licenseUrl ? url : undefined,
    creator: hasNamedCreator
      ? { "@type": "Person", name: creator as string, url: input.artistUrl }
      : undefined,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": url,
    },
    isPartOf: {
      "@type": "WebSite",
      name: config.name,
      url: siteUrl,
    },
  };
}

export function serializeJsonLd(schema: JsonLdSchema): string {
  return JSON.stringify(schema)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

