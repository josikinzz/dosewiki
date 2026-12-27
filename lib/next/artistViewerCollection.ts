import { parseUiLocale } from "@/i18n/messages";
import "server-only";

import { buildArtistShowcaseGroup } from "@/features/replications/artist/artistPageModel";
import { resolveGalleryFocus } from "@/features/replications/galleryFocus";
import {
  artistIdentity,
  artistUrlKeyFromIdentity,
  effectNameLookup,
  isDisplayable,
  UNATTRIBUTED_KEY,
} from "@/features/effects/gallery/galleryArtistIdentity";
import { sortWorksByDate } from "@/features/effects/gallery/galleryOrdering";
import { viewerCollectionFromGalleryGroups } from "@/features/replications/viewer/viewerModel";
import { normalizeProfileAlias } from "@server/contributorProfileIdentity";
import {
  getPublicArtistGalleryWorks,
  getPublicContributorIdentities,
  getPublicDisplayableArtistNames,
} from "@server/data/publicData";
import { projectPublicGalleryReplicationPreview } from "@server/data/publicData.replications";
import type { NormalizedUserProfile } from "@/data/userProfiles";
import type { GalleryReplication } from "@/types/replications";
import { localizeRecords } from "@server/translation/liveTranslation";
import { getLocalizedEffectNames } from "@server/translation/localizedRecords";

export function resolveArtistViewerRawArtists(
  key: string,
  distinctArtists: readonly string[],
  profiles: readonly Pick<NormalizedUserProfile, "displayName" | "aliases" | "exclude_from_gallery">[],
): { canonicalKey: string; rawArtists: string[]; needsFocusDisambiguation: boolean } | null {
  const profileByAlias = new Map<
    string,
    Pick<NormalizedUserProfile, "displayName" | "aliases" | "exclude_from_gallery">
  >();
  for (const profile of profiles) {
    for (const candidate of [profile.displayName, ...(profile.aliases ?? [])]) {
      const normalized = normalizeProfileAlias(candidate);
      if (normalized && !profileByAlias.has(normalized)) {
        profileByAlias.set(normalized, profile);
      }
    }
  }

  const buckets = new Map<
    string,
    { groupUrlKey: string; rawArtists: string[]; creditKeys: Set<string> }
  >();
  for (const rawArtist of distinctArtists) {
    const rawProfile = profileByAlias.get(normalizeProfileAlias(rawArtist));
    if (rawProfile?.exclude_from_gallery === true) continue;

    const credit = artistIdentity(rawArtist);
    const profile =
      credit.key === UNATTRIBUTED_KEY
        ? null
        : (profileByAlias.get(normalizeProfileAlias(credit.label)) ?? null);
    const canonical = profile ? artistIdentity(profile.displayName) : credit;
    const groupUrlKey = artistUrlKeyFromIdentity(canonical.key, canonical.label);
    const creditUrlKey = artistUrlKeyFromIdentity(credit.key, credit.label);

    let bucket = buckets.get(canonical.key);
    if (!bucket) {
      bucket = { groupUrlKey, rawArtists: [], creditKeys: new Set() };
      buckets.set(canonical.key, bucket);
    }
    bucket.rawArtists.push(rawArtist);
    bucket.creditKeys.add(creditUrlKey);
  }

  const directMatches = [...buckets.values()].filter((bucket) => bucket.groupUrlKey === key);
  if (directMatches.length > 0) {
    return {
      canonicalKey: key,
      rawArtists: directMatches.flatMap((bucket) => bucket.rawArtists),
      needsFocusDisambiguation: directMatches.length > 1,
    };
  }

  const creditMatches = [...buckets.values()].filter((bucket) => bucket.creditKeys.has(key));
  if (creditMatches.length === 0) return null;
  return {
    canonicalKey: creditMatches[0].groupUrlKey,
    rawArtists: creditMatches.flatMap((bucket) => bucket.rawArtists),
    needsFocusDisambiguation: creditMatches.length > 1,
  };
}

export async function getArtistViewerGroups(key: string, locale: string) {
  const language = parseUiLocale(locale);
  const [profiles, distinctArtists] = await Promise.all([
    getPublicContributorIdentities(),
    getPublicDisplayableArtistNames(),
  ]);
  const resolved = resolveArtistViewerRawArtists(key, distinctArtists, profiles);
  if (!resolved) return [];

  const { items: fetchedItems, effects: canonicalEffects } =
    await getPublicArtistGalleryWorks(resolved.rawArtists);
  const displayable = fetchedItems
    .filter(isDisplayable)
    .map((item) => projectPublicGalleryReplicationPreview(item as unknown as GalleryReplication));
  if (displayable.length === 0) return [];

  let canonicalKey = resolved.canonicalKey;
  let sortedItems = sortWorksByDate(displayable, "newest");
  if (resolved.needsFocusDisambiguation) {
    const contributorDirectory = profiles.map((profile) => ({
      key: profile.key,
      displayName: profile.displayName,
      aliases: profile.aliases,
      avatarUrl: profile.avatarUrl,
      ...(profile.approved_replicator === true ? { approvedReplicator: true } : {}),
    }));
    const focus = resolveGalleryFocus({ kind: "artist", key }, displayable, {
      effects: canonicalEffects,
      contributorDirectory,
    });
    if (!focus) return [];
    canonicalKey = focus.key;
    sortedItems = focus.group.items;
  }

  const usedEffectSlugs = new Set(
    sortedItems.flatMap((item) => [
      ...(item.effect_tags ?? []),
      ...(item.effect_slug ? [item.effect_slug] : []),
    ]),
  );
  const usedEffects = canonicalEffects.filter((effect) => usedEffectSlugs.has(effect.slug));

  const [items, localizedNames] = language !== "en"
    ? await Promise.all([
        localizeRecords(sortedItems, language, "replication").then((result) => result.records),
        getLocalizedEffectNames(
          usedEffects.map((effect) => effect.name),
          language,
        ),
      ])
    : [sortedItems, null];
  const effects = localizedNames
    ? usedEffects.map((effect) => ({
        ...effect,
        name: localizedNames.get(effect.name) ?? effect.name,
      }))
    : usedEffects;
  const group = buildArtistShowcaseGroup(items);
  return viewerCollectionFromGalleryGroups(
    [group],
    "effect",
    `/replications/artist/${canonicalKey}`,
    effectNameLookup(effects),
  ).groups;
}
