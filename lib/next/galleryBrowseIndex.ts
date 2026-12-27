import type { UiLocale } from "@/i18n/messages";
import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { getPublicContributorDirectory, getPublicEffects, getPublicGalleryReplications } from "@server/data/publicData";
import { getPublicGalleryReplicationsBySlugs } from "@server/data/publicData.replications";
import { publicDataCache, PUBLIC_DATA_CACHE_REVALIDATE_SECONDS } from "@server/data/publicData.cache";
import { PUBLIC_DATA_CACHE_TAGS } from "@server/data/publicData.cacheTags";
import { getLocalizedLeaves, getLocalizedLeavesRevision } from "@server/translation/localizedRecords";
import { approvedTitles } from "@server/translation/approvedTitles";
import { localizeRecords } from "@server/translation/liveTranslation";
import { isDisplayable } from "@/features/effects/gallery/galleryArtistIdentity";
import type { PublicGalleryReplicationPreview } from "@/types/replications";
import type { ContributorDirectory } from "@server/contributorDirectory";
import { segmentHash } from "../../scripts/translation/segment-manifest.mjs";

interface CanonicalIndex {
  rows: PublicGalleryReplicationPreview[];
  effects: Array<{ slug: string; name: string }>;
  directory: ContributorDirectory;
  translationHashes: string[];
  contentRevision: string;
}
export interface GalleryBrowseIndex extends CanonicalIndex {
  canonical: CanonicalIndex;
  revision: string;
  cacheIdentity: string;
}

const sourceRevision = publicDataCache(async () => randomUUID(), ["public-gallery-index-revision-v1"], {
  revalidate: PUBLIC_DATA_CACHE_REVALIDATE_SECONDS,
  tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.replications, PUBLIC_DATA_CACHE_TAGS.effects, PUBLIC_DATA_CACHE_TAGS.contributors],
});

function membershipRow(row: PublicGalleryReplicationPreview): PublicGalleryReplicationPreview {
  return {
    _id: row._id, slug: row.slug, title: row.title, artist: row.artist, artist_url: row.artist_url,
    type: row.type, format: row.format, effect_slug: row.effect_slug, effect_tags: row.effect_tags,
    viewing_mode_tags: row.viewing_mode_tags, title_drugs: row.title_drugs, drug_classes: row.drug_classes,
    content_family: row.content_family, artist_type_tags: row.artist_type_tags, url: row.url,
    has_audio: row.has_audio, created_at: row.created_at, date_info: row.date_info, effect_order_index: row.effect_order_index,
  };
}

async function buildCanonicalIndex(): Promise<CanonicalIndex> {
  const [corpus, effects, directory] = await Promise.all([
    getPublicGalleryReplications(), getPublicEffects(), getPublicContributorDirectory(),
  ]);
  const rows = corpus.filter(isDisplayable).map(membershipRow);
  return {
    rows, effects: effects.map(({ slug, name }) => ({ slug, name })), directory,
    contentRevision: createHash("sha256").update(JSON.stringify([rows, effects.map(({ slug, name }) => ({ slug, name })), directory])).digest("hex"),
    translationHashes: [...new Set([...rows.map((row) => row.title), ...effects.map((effect) => effect.name)])].map(segmentHash),
  };
}
let canonicalCache: { revision: string; value: Promise<CanonicalIndex> } | undefined;
// One entry per language. An entry built from an older canonical index would keep
// that whole index in memory, so those are dropped when any language is rebuilt.
const localizedCache = new Map<UiLocale, { revision: string; canonical: CanonicalIndex; value: Promise<CanonicalIndex> }>();

export async function getGalleryBrowseIndex(locale: UiLocale): Promise<GalleryBrowseIndex> {
  const revision = await sourceRevision();
  if (canonicalCache?.revision !== revision) {
    const value = buildCanonicalIndex();
    const entry = { revision, value };
    canonicalCache = entry;
    void value.catch(() => { if (canonicalCache === entry) canonicalCache = undefined; });
  }
  const canonical = await canonicalCache.value;
  if (locale === "en") return { ...canonical, canonical, revision: canonical.contentRevision, cacheIdentity: revision };
  const localizedRevision = `${canonical.contentRevision}:${await getLocalizedLeavesRevision(locale, canonical.translationHashes)}`;
  const cacheIdentity = `${revision}:${localizedRevision}`;
  let localized = localizedCache.get(locale);
  if (localized?.revision !== cacheIdentity) {
    const value = (async () => {
      const [labels, titles, names] = await Promise.all([
        getLocalizedLeaves([...canonical.rows.map((row) => row.title), ...canonical.effects.map((effect) => effect.name)], locale),
        approvedTitles(locale, "replication", canonical.rows),
        approvedTitles(locale, "effect", canonical.effects.map((effect) => ({ slug: effect.slug, title: effect.name }))),
      ]);
      return { ...canonical,
        rows: canonical.rows.map((row) => ({ ...row, title: titles.get(row.slug) ?? labels.get(row.title) ?? row.title })),
        effects: canonical.effects.map((effect) => ({ ...effect, name: names.get(effect.slug) ?? labels.get(effect.name) ?? effect.name })),
      };
    })();
    const entry = { revision: cacheIdentity, canonical, value };
    for (const [key, held] of localizedCache) if (held.canonical !== canonical) localizedCache.delete(key);
    localizedCache.set(locale, entry);
    void value.catch(() => { if (localizedCache.get(locale) === entry) localizedCache.delete(locale); });
    localized = entry;
  }
  return { ...await localized.value, canonical, revision: localizedRevision, cacheIdentity };
}

export async function hydrateGalleryPage(rows: readonly PublicGalleryReplicationPreview[], locale: UiLocale) {
  const resolved = await getPublicGalleryReplicationsBySlugs(rows.map((row) => row.slug));
  const bySlug = new Map(resolved.map((row) => [row.slug, row]));
  const page = rows.flatMap((member) => {
    const record = bySlug.get(member.slug);
    return record ? [{ ...record, effect_order_index: member.effect_order_index }] : [];
  });
  return locale === "en" ? page : (await localizeRecords(page, locale, "replication")).records;
}
