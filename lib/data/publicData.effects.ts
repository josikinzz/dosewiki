import "server-only";

import { publicDataCache, PUBLIC_DATA_CACHE_REVALIDATE_SECONDS } from "./publicData.cache";
import { publicDataChunkedCache } from "./publicData.chunkedCache";
import { publicEffectTag, PUBLIC_DATA_CACHE_TAGS } from "./publicData.cacheTags";
import { cache } from "react";
import { contributorMatchNames, profileMatchesName } from "../contributorProfileIdentity";
import type { NormalizedUserProfile } from "../../src/data/userProfiles";
import type { ContributorEffectCredit } from "../../src/types/effectCredits";
import { isPublishableReplication, depictsEffect, type GalleryReplication, type ReplicationWithUrl } from "../../src/types/replications";
import { replicationMediaRank } from "../../src/features/replications/mediaRank";
import { getPublicDataReadAdapter } from "./publicData.reads";
import {
  type PublicEffectArticle,
  type PublicEffectPreview,
  type PublicEffectIndexEntry,
  type SubjectiveEffectDetailRecord,
} from "./publicData.shared";

const PUBLIC_REPLICATION_PAGE_LIMIT = 64;
const PUBLIC_REPLICATION_MAX_PAGES = 512;
const PUBLIC_REPLICATION_MAX_ROWS = 20_000;
export const PUBLIC_EFFECT_ARTICLE_CHUNK_SIZE = 48;
export const PUBLIC_EFFECT_REPLICATIONS_CHUNK_SIZE = 256;
const PUBLIC_REPLICATION_ORDER_CHUNK_SIZE = 8_192;


export const getPublicEffects = cache(publicDataCache(async (): Promise<PublicEffectPreview[]> => {
  return await getPublicDataReadAdapter().getPublicEffects();
}, ["data-public-effect-previews"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.effects],
}));

export const getPublicEffectIndex = cache(publicDataCache(async (): Promise<PublicEffectIndexEntry[]> => {
  return await getPublicDataReadAdapter().getPublicEffectIndex();
}, ["data-public-effect-index"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.effects],
}));

export const getPublicEffectBySlug = cache(publicDataCache(async (slug: string): Promise<SubjectiveEffectDetailRecord | null> => {
  return await getPublicDataReadAdapter().getPublicEffectBySlug(slug);
}, ["data-public-effect-by-slug"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: (slug) => [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.effects, publicEffectTag(slug)],
}));

const readPublicEffectArticles = publicDataChunkedCache(
  async (): Promise<PublicEffectArticle[]> => getPublicDataReadAdapter().getPublicEffectArticles(),
  ["data-public-effect-articles-chunked-v1"],
  (articles) => ({ shell: null, items: articles }),
  (_shell, articles) => articles,
  {
    revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
    tags: () => [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.effects],
    chunkSize: PUBLIC_EFFECT_ARTICLE_CHUNK_SIZE,
  },
);

export const getPublicEffectArticles = cache(async (): Promise<PublicEffectArticle[]> =>
  (await readPublicEffectArticles()) ?? []);

export const getPublicEffectSlugs = cache(publicDataCache(async (): Promise<string[]> => {
  return getPublicDataReadAdapter().getPublicEffectSlugs();
}, ["data-public-effect-slugs"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.effects],
}));

export const getPublicEffectSummariesBySlugs = cache(publicDataCache(
  async (slugs: string[]) => getPublicDataReadAdapter().getPublicEffectSummariesBySlugs(slugs),
  ["data-public-effect-summaries-by-slugs"],
  { revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS, tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.effects] },
));

export const getPublicEffectShowcaseMetaBySlugs = cache(publicDataCache(
  async (slugs: string[]) => getPublicDataReadAdapter().getPublicEffectShowcaseMetaBySlugs(slugs),
  ["data-public-effect-showcase-meta-by-slugs-v1"],
  { revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS, tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.effects] },
));

export const getPublicEffectAudioIndex = cache(publicDataCache(
  async () => getPublicDataReadAdapter().getPublicEffectAudioIndex(),
  ["data-public-effect-audio-index"],
  { revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS, tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.effects] },
));

export const getPublicEffectContributorCredits = cache(publicDataCache(
  async (names?: string[]) => getPublicDataReadAdapter().getPublicEffectContributorCredits(names),
  ["data-public-effect-contributor-credits"],
  { revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS, tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.effects] },
));

export const getEffectArticlesByContributor = cache(async (
  profile: NormalizedUserProfile,
): Promise<ContributorEffectCredit[]> => {
  if (contributorMatchNames(profile).length === 0) {
    return [];
  }

  const effects = await getPublicEffectContributorCredits(contributorMatchNames(profile));

  return effects
    .filter((effect) =>
      (effect.contributors ?? []).some((contributor) => profileMatchesName(profile, contributor)),
    )
    .map((effect) => ({ slug: effect.slug, name: effect.name }))
    .sort((left, right) => left.name.localeCompare(right.name));
});

const readPublicReplicationsByEffect = publicDataChunkedCache(
  async (effectSlug: string): Promise<ReplicationWithUrl[]> =>
    getPublicDataReadAdapter().getPublicReplicationsByEffect(effectSlug),
  ["data-public-replications-by-effect-chunked-v1"],
  (replications) => ({ shell: null, items: replications }),
  (_shell, replications) => replications,
  {
    revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
    tags: () => [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.replications],
    chunkSize: PUBLIC_EFFECT_REPLICATIONS_CHUNK_SIZE,
  },
);

export const getPublicReplicationsByEffect = cache(async (
  effectSlug: string,
): Promise<ReplicationWithUrl[]> => {
  const rows = (await readPublicReplicationsByEffect(effectSlug)) ?? [];
  return rows.filter((row) => isPublishableReplication(row) && depictsEffect(row, effectSlug));
});

export const getPublicEffectShowcaseReplications = cache(async (
  effectSlugs: string[],
): Promise<ReplicationWithUrl[]> => {
  const uniqueSlugs = [...new Set(effectSlugs.filter(Boolean))];
  if (uniqueSlugs.length === 0) return [];
  const rows = await getPublicDataReadAdapter().getPublicEffectShowcaseReplications(uniqueSlugs);
  return rows.filter(isPublishableReplication);
});

export const getPublicAudioReplications = cache(publicDataCache(async (): Promise<ReplicationWithUrl[]> => {
  const rows = await getPublicDataReadAdapter().getPublicAudioReplications();
  return rows.filter((row) => isPublishableReplication(row) && row.type === "audio");
}, ["data-public-audio-replications-v1"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.replications],
}));

const getPublicReplicationCorpusPage = cache(publicDataCache(async (
  cursor?: string,
  effectSlug?: string,
) => {
  return await getPublicDataReadAdapter().getPublicGalleryReplicationPage(
    cursor,
    PUBLIC_REPLICATION_PAGE_LIMIT,
    effectSlug,
  );
}, ["data-public-replication-corpus-page-v1"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  awaitRefresh: true,
  tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.replications],
}));

async function readPublicReplicationCorpus(effectSlug?: string): Promise<GalleryReplication[]> {
  const items: GalleryReplication[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | undefined;

  for (
    let pageNumber = 1;
    pageNumber <= PUBLIC_REPLICATION_MAX_PAGES;
    pageNumber += 1
  ) {
    const page = await getPublicReplicationCorpusPage(cursor, effectSlug);
    items.push(...(page.items as GalleryReplication[]));
    if (items.length > PUBLIC_REPLICATION_MAX_ROWS) {
      throw new Error(
        `Public replication corpus exceeded maxRows (${PUBLIC_REPLICATION_MAX_ROWS}).`,
      );
    }
    if (page.isDone) {
      return items.filter(isPublishableReplication);
    }
    if (
      typeof page.cursor !== "string" ||
      page.cursor.length === 0 ||
      seenCursors.has(page.cursor)
    ) {
      throw new Error("Public replication corpus pagination did not advance.");
    }
    seenCursors.add(page.cursor);
    cursor = page.cursor;
  }

  throw new Error(
    `Public replication corpus exceeded maxPages (${PUBLIC_REPLICATION_MAX_PAGES}).`,
  );
}

export const getPublicReplications = cache(async (): Promise<GalleryReplication[]> =>
  readPublicReplicationCorpus(),
);

export type PublicReplicationOrderRow = Pick<GalleryReplication, "slug" | "type" | "effect_slug">;

// Stored as short tuples: the public API reads the whole order on every request.
const readPublicReplicationOrder = publicDataChunkedCache(
  async (): Promise<PublicReplicationOrderRow[]> =>
    (await getPublicDataReadAdapter().getPublicReplicationSortRows())
      .sort((a, b) =>
        replicationMediaRank(a) - replicationMediaRank(b)
        || (a.effect_slug ?? "").localeCompare(b.effect_slug ?? "")
        || (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER)
        || a.slug.localeCompare(b.slug))
      .map(({ slug, type, effect_slug }) => ({ slug, type, effect_slug })),
  ["data-public-replication-order-v1"],
  (rows) => {
    const effects = [...new Set(rows.map((row) => row.effect_slug ?? null))];
    const effectIndex = new Map(effects.map((effect, index) => [effect, index]));
    return {
      shell: effects,
      items: rows.map((row) => [row.slug, row.type, effectIndex.get(row.effect_slug ?? null)!] as const),
    };
  },
  (effects, items) => items.map(([slug, type, effect]) => ({ slug, type, effect_slug: effects[effect] ?? undefined })),
  {
    revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
    tags: () => [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.replications],
    chunkSize: PUBLIC_REPLICATION_ORDER_CHUNK_SIZE,
  },
);

/** Every published work in public API order: media rank, effect, curated position, slug. */
export const getPublicReplicationOrder = cache(async (): Promise<PublicReplicationOrderRow[]> =>
  (await readPublicReplicationOrder()) ?? []);

export const getPublicReplicationBySlug = cache(publicDataCache(async (slug: string): Promise<ReplicationWithUrl | null> => {
  return await getPublicDataReadAdapter().getPublicReplicationBySlug(slug);
}, ["data-public-replication-by-slug"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.replications],
}));
