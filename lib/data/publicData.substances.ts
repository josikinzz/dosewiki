import "server-only";

import { publicDataCache, PUBLIC_DATA_CACHE_REVALIDATE_SECONDS } from "./publicData.cache";
import {
  publicSubstanceTag,
  PUBLIC_SUBSTANCE_CONTENT_TAG,
  PUBLIC_SUBSTANCE_LISTS_TAG,
  PUBLIC_DATA_CACHE_TAGS,
} from "./publicData.cacheTags";
import { cache } from "react";
import {
  getPublicDataReadAdapter,
  type PublicFullSubstanceDocument,
  type PublicSubstancePreviewOffsetPage,
} from "./publicData.reads";
import type {
  PublicSubstanceArticleRecord,
  PublicSubstanceReagentTestingRecord,
} from "./publicData.substanceContract";
import type {
  ContributorReviewedArticle,
  ReviewedArticleCredit,
} from "../../src/types/reviewedArticles";
import {
  type PublicCategoryLayout,
  type PublicMechanismRouteInput,
  type PublicSubstanceLibraryRecord,
  type PublicSubstanceLookupEntry,
  type PublicSubstancePreview,
  type PublicSubstanceRecord,
} from "./publicData.shared";
import type { CoverageRow } from "../../src/features/coverage/coverageModel";

export const getRawSubstances = cache(async (): Promise<PublicSubstanceLibraryRecord[]> => {
  return await getPublicDataReadAdapter().getRawSubstances();
});

export const getPublicEffectMembershipInput = cache(async () =>
  getPublicDataReadAdapter().getPublicEffectMembershipInput(),
);

export const getPublicSubstanceTaxonomyInput = cache(publicDataCache(
  async (): Promise<PublicSubstanceLibraryRecord[]> =>
    getPublicDataReadAdapter().getPublicSubstanceTaxonomyInput(),
  ["data-public-substance-taxonomy-input-v1"],
  {
    revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
    tags: [
      PUBLIC_DATA_CACHE_TAGS.all,
      PUBLIC_DATA_CACHE_TAGS.substances,
      PUBLIC_SUBSTANCE_CONTENT_TAG,
      PUBLIC_SUBSTANCE_LISTS_TAG,
    ],
  },
));

export const getPublicMechanismRouteInput = cache(
  async (): Promise<PublicMechanismRouteInput[]> =>
    getPublicDataReadAdapter().getPublicMechanismRouteInput(),
);

export const getPublicAboutPreviewSubstances = cache(
  async (): Promise<PublicSubstanceArticleRecord[]> =>
    getPublicDataReadAdapter().getPublicAboutPreviewSubstances(),
);

export const getPublicCoverageSubstances = cache(async (): Promise<CoverageRow[]> => {
  return await getPublicDataReadAdapter().getPublicCoverageSubstances();
});

export const getPublicFullSubstanceDocuments = cache(
  async (): Promise<PublicFullSubstanceDocument[]> =>
    getPublicDataReadAdapter().getPublicFullSubstanceDocuments(),
);

export const getPublicCategoryLayout = cache(publicDataCache(async (): Promise<PublicCategoryLayout | null> => {
  return await getPublicDataReadAdapter().getPublicCategoryLayout();
}, ["data-public-category-layout"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.layouts],
}));

export const getPublicSubstanceLookup = cache(publicDataCache(async (): Promise<PublicSubstanceLookupEntry[]> => {
  return await getPublicDataReadAdapter().getPublicSubstanceLookup();
}, ["data-public-substance-lookup"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.substances, PUBLIC_SUBSTANCE_LISTS_TAG],
}));

export const getPublicSubstanceLookupBySlug = cache(publicDataCache(async (
  slug: string,
): Promise<Pick<PublicSubstanceLookupEntry, "slug" | "name"> | null> => {
  return slug ? getPublicDataReadAdapter().getPublicSubstanceLookupBySlug(slug) : null;
}, ["data-public-substance-lookup-by-slug"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: (slug) => [
    PUBLIC_DATA_CACHE_TAGS.all,
    PUBLIC_DATA_CACHE_TAGS.substances,
    PUBLIC_SUBSTANCE_LISTS_TAG,
    publicSubstanceTag(slug),
  ],
}));

export const getPublicSubstances = cache(publicDataCache(async (): Promise<PublicSubstancePreview[]> => {
  return await getPublicDataReadAdapter().getPublicSubstancePreviews();
}, ["data-public-substance-previews"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.substances, PUBLIC_SUBSTANCE_CONTENT_TAG],
}));

export const getPublicSubstancesPage = cache(publicDataCache(async (
  offset: number,
  limit: number,
): Promise<PublicSubstancePreviewOffsetPage> => {
  return await getPublicDataReadAdapter().getPublicSubstancePreviewsOffsetPage(offset, limit);
}, ["data-public-substance-previews-page-v1"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.substances, PUBLIC_SUBSTANCE_CONTENT_TAG],
}));

export const getPublicSubstanceSearchSummaries = cache(publicDataCache(async () => {
  return await getPublicDataReadAdapter().getPublicSubstanceSearchSummaries();
}, ["data-public-substance-search-summaries"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.substances, PUBLIC_SUBSTANCE_CONTENT_TAG],
}));

export const getPublicSubstanceSlugs = cache(publicDataCache(async (): Promise<string[]> => {
  return await getPublicDataReadAdapter().getPublicSubstanceSlugs();
}, ["data-public-substance-slugs"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.substances, PUBLIC_SUBSTANCE_LISTS_TAG],
}));

export const getPublicSubstanceSlugsByCandidates = cache(publicDataCache(async (
  candidates: string[],
): Promise<string[]> => {
  const normalized = [...new Set(candidates.filter(Boolean))];
  if (normalized.length === 0) return [];
  return getPublicDataReadAdapter().getPublicSubstanceSlugsByCandidates(normalized);
}, ["data-public-substance-slugs-by-candidates"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.substances, PUBLIC_SUBSTANCE_LISTS_TAG],
}));

export const getReviewedArticlesByContributor = cache(publicDataCache(async (
  profileKey: string,
): Promise<ContributorReviewedArticle[]> => {
  const reviewed = await getPublicDataReadAdapter().getPublicReviewedArticlesByContributor(profileKey);
  return [...reviewed].sort((left, right) => left.title.localeCompare(right.title));
}, ["data-public-reviewed-articles-by-contributor"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.substances, PUBLIC_SUBSTANCE_LISTS_TAG, PUBLIC_DATA_CACHE_TAGS.contributors],
}));

export const getReviewedArticleCredits = cache(publicDataCache(async (): Promise<ReviewedArticleCredit[]> => {
  const credits = await getPublicDataReadAdapter().getPublicReviewedArticleCredits();
  return [...credits].sort((left, right) =>
    left.slug === right.slug
      ? left.profileKey.localeCompare(right.profileKey)
      : left.slug.localeCompare(right.slug),
  );
}, ["data-public-reviewed-article-credits"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.substances, PUBLIC_SUBSTANCE_LISTS_TAG, PUBLIC_DATA_CACHE_TAGS.contributors],
}));

export const getPublicSubstanceBySlug = cache(publicDataCache(async (slug: string): Promise<PublicSubstanceRecord | null> => {
  return await getPublicDataReadAdapter().getPublicSubstanceBySlug(slug);
}, ["data-public-substance-by-slug"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: (slug) => [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.substances, publicSubstanceTag(slug)],
}));

export const getPublicSubstanceReagentTestingBySlug = cache(publicDataCache(async (
  slug: string,
): Promise<PublicSubstanceReagentTestingRecord | null> => {
  return await getPublicDataReadAdapter().getPublicSubstanceReagentTestingBySlug(slug);
}, ["data-public-substance-reagent-testing-by-slug-v1"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: (slug) => [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.substances, publicSubstanceTag(slug)],
}));
