import "server-only";

import { getPublicReplicationBySlug } from "../data/publicData";
import { PUBLIC_DATA_CACHE_REVALIDATE_SECONDS, publicDataCache } from "../data/publicData.cache";
import {
  PUBLIC_DATA_CACHE_TAGS,
  PUBLIC_TRANSLATIONS_TAG,
  publicReplicationTranslationTag,
  publicSubstanceTag,
  publicSubstanceTranslationTag,
} from "../data/publicData.cacheTags";
import type { PublicSubstanceRecord } from "../data/publicData.shared";
import { getPublicSubstanceBySlug } from "../data/publicData.substances";
import { localizeRecord } from "../translation/liveTranslation";
import type { PageReviewState } from "../translation/pageReview";
import type { ReplicationWithUrl } from "../../src/types/replications";

export type PublicApiLocalized<T> = { record: T; review: PageReviewState };

export const getPublicApiLocalizedSubstance = publicDataCache(
  async (slug: string, locale: string): Promise<PublicApiLocalized<PublicSubstanceRecord> | null> => {
    const substance = await getPublicSubstanceBySlug(slug);
    if (!substance) return null;
    const localized = await localizeRecord({ ...substance, slug }, locale, "article");
    return { record: localized.record, review: localized.review };
  },
  ["public-api-localized-substance-v1"],
  {
    revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
    tags: (slug, locale) => [
      PUBLIC_DATA_CACHE_TAGS.all,
      PUBLIC_DATA_CACHE_TAGS.substances,
      PUBLIC_TRANSLATIONS_TAG,
      publicSubstanceTag(slug),
      publicSubstanceTranslationTag(locale, slug),
    ],
  },
);

export const getPublicApiLocalizedReplication = publicDataCache(
  async (slug: string, locale: string): Promise<PublicApiLocalized<ReplicationWithUrl> | null> => {
    const replication = await getPublicReplicationBySlug(slug);
    if (!replication) return null;
    const localized = await localizeRecord(replication, locale, "replication");
    return { record: localized.record, review: localized.review };
  },
  ["public-api-localized-replication-v1"],
  {
    revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
    tags: (slug, locale) => [
      PUBLIC_DATA_CACHE_TAGS.all,
      PUBLIC_DATA_CACHE_TAGS.replications,
      PUBLIC_TRANSLATIONS_TAG,
      publicReplicationTranslationTag(locale, slug),
    ],
  },
);
