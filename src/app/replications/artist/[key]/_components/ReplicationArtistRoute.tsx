import { parseUiLocale } from "@/i18n/messages";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { cache, Suspense } from "react";

import { ArtistIdentityHeader } from "@/features/replications/artist/ArtistIdentityHeader";
import { ArtistShowcase } from "@/features/replications/artist/ArtistShowcase";
import ArtistProfileEditor from "@/features/replications/artist/ArtistProfile.editor";
import {
  artistPagePublicLinks,
  buildArtistShowcaseGroup,
  showcaseWorkFromPreview,
} from "@/features/replications/artist/artistPageModel";
import { SHOWCASE_WORK_CAP } from "@/features/replications/components/showcaseWork";
import {
  canonicalArtistPageRedirectKey,
  resolveArtistPageProfileKey,
  resolveGalleryFocus,
  type ResolvedGalleryFocus,
} from "@/features/replications/galleryFocus";
import { getReplicationArtistRouteAlias } from "@server/next/publicRouteAliases";
import { buildGalleryBrowseUrl } from "@/features/replications/galleryUrlState";
import {
  viewerCollectionFromGalleryGroups,
  type ReplicationViewerCollection,
} from "@/features/replications/viewer/viewerModel";
import {
  effectNameLookup,
  UNATTRIBUTED_KEY,
} from "@/features/effects/gallery/galleryArtistIdentity";
import { ProfileBioMarkdown } from "@/components/pages/ProfileBioMarkdown";
import { ProfileContributionCounts } from "@/components/pages/ProfileContributionCounts";
import { UserProfilePage } from "@/components/pages/UserProfilePage";
import type { NormalizedUserProfile } from "@/data/userProfiles";
import {
  loadContributorAdditionalContributions,
  type ContributorAdditionalContributions,
} from "@server/next/routeLoaders.contributors";
import type { ContributorDirectory } from "@server/contributorDirectory";
import type { PublicGalleryReplicationPreview } from "@/types/replications";
import {
  getPublicContributorByKey,
  getPublicContributorIdentity,
  type PublicEffectPreview,
} from "@server/data/publicData";
import {
  getLocalizedEffectNames,
  getLocalizedPublicContributorByKey,
} from "@server/translation/localizedRecords";
import { readerLocale, type LiveLocale } from "@server/next/localeHostPolicy";
import {
  buildPublicPageMetadata,
  getPublicRoutePath,
} from "@server/next/publicSite";
import { entitySocialCardImage } from "@/data/mappings/entitySocialCardUrl";
import { msg, t } from "@/i18n/server";
import { getGalleryBrowseIndex, hydrateGalleryPage } from "@server/next/galleryBrowseIndex";

interface LoadedArtistFocus {
  replications: PublicGalleryReplicationPreview[];
  effects: Array<Pick<PublicEffectPreview, "slug" | "name">>;
  contributorDirectory: ContributorDirectory;
  focus: ResolvedGalleryFocus | null;
}

const loadArtistFocus = cache(async (
  key: string,
  locale: LiveLocale | null,
): Promise<LoadedArtistFocus> => {
  const index = await getGalleryBrowseIndex("en");
  const focus = resolveGalleryFocus({ kind: "artist", key }, index.rows, {
    effects: index.effects,
    contributorDirectory: index.directory,
  });
  const effectSlugs = new Set(
    focus?.group.items.flatMap((item) => item.effect_tags ?? []) ?? [],
  );
  if (focus?.group.items.some((item) => item.effect_slug)) {
    for (const item of focus.group.items) {
      if (item.effect_slug) effectSlugs.add(item.effect_slug);
    }
  }
  const canonicalEffects = index.effects.filter((effect) =>
    effectSlugs.has(effect.slug),
  );
  const localizedNames = locale
    ? await getLocalizedEffectNames(
        canonicalEffects.map((effect) => effect.name),
        locale.code,
      )
    : null;

  return {
    replications: index.rows,
    effects: localizedNames
      ? canonicalEffects.map((effect) => ({
          ...effect,
          name: localizedNames.get(effect.name) ?? effect.name,
        }))
      : canonicalEffects,
    contributorDirectory: index.directory,
    focus,
  };
});

function redirectToArtist(key: string, locale: LiveLocale | null): never {
  const prefix = locale ? readerLocale(locale.code)?.pathPrefix ?? "" : "";
  permanentRedirect(prefix + getPublicRoutePath({ family: "replicationArtist", params: { key } }));
}

function forwardRetiredKeyOr404(key: string, locale: LiveLocale | null): never {
  const aliasTarget = getReplicationArtistRouteAlias(key);
  if (aliasTarget) {
    redirectToArtist(aliasTarget, locale);
  }
  notFound();
}

async function ArtistContributionCounts({
  contributions,
  name,
}: {
  contributions: Promise<ContributorAdditionalContributions>;
  name: string;
}) {
  const { tripReports, effectArticles, reviewedArticles, history } = await contributions;
  return (
    <ProfileContributionCounts
      name={name}
      className="mt-1.5"
      totals={{
        tripReports: tripReports.length,
        effectArticles: effectArticles.length,
        reviewedArticles: reviewedArticles.length,
        history: history.length,
      }}
    />
  );
}

/** Non-art work stays reachable below the gallery; empty sections render nothing. */
export async function ArtistAdditionalContributions({
  profile,
  contributions,
}: {
  profile: NormalizedUserProfile;
  contributions: Promise<ContributorAdditionalContributions>;
}) {
  const { tripReports, effectArticles, reviewedArticles, history } = await contributions;
  return (
    <UserProfilePage
      profile={profile}
      history={history}
      tripReports={tripReports}
      effectArticles={effectArticles}
      reviewedArticles={reviewedArticles}
      reportHrefPrefix="/reports/"
      sectionsOnly
      hideBio
      showEmptyState={false}
    />
  );
}

export async function getReplicationArtistMetadata(
  key: string,
  locale: LiveLocale | null = null,
  viewer?: string,
): Promise<Metadata> {
  const { focus, contributorDirectory } = await loadArtistFocus(key, locale);

  if (!focus) {
    forwardRetiredKeyOr404(key, locale);
  }

  const attributed = focus.group.key !== UNATTRIBUTED_KEY;
  const profileKey = resolveArtistPageProfileKey(
    focus.group,
    contributorDirectory,
  );
  return buildPublicPageMetadata({
    title: t("{{name}} Replications", { name: focus.label }),
    description: attributed
      ? t("Replication works by {{name}} ({{count}}): image and video recreations of subjective effects.", { name: focus.label, count: focus.group.count })
      : t("Image and video recreations of subjective effects whose creator is unknown, awaiting attribution."),
    route: { family: "replicationArtist", params: { key: focus.key } },
    socialPath: viewer && focus.group.items.some((item) => item.slug === viewer)
      ? getPublicRoutePath({ family: "replicationArtist", params: { key: focus.key } }) + "?viewer=" + viewer
      : undefined,
    socialImage: profileKey
      ? entitySocialCardImage(
          "contributors",
          profileKey,
          t(msg("{{name}} contributor profile card"), { name: focus.label }),
        )
      : undefined,
  });
}

export async function ReplicationArtistRoute({
  artistKey: key,
  locale = null,
}: {
  artistKey: string;
  locale?: LiveLocale | null;
}) {
  const { effects, contributorDirectory, focus } = await loadArtistFocus(key, locale);

  if (!focus) {
    forwardRetiredKeyOr404(key, locale);
  }

  const canonicalRedirectKey = canonicalArtistPageRedirectKey(key, focus);
  if (canonicalRedirectKey) {
    redirectToArtist(canonicalRedirectKey, locale);
  }

  const profileKey = resolveArtistPageProfileKey(
    focus.group,
    contributorDirectory,
  );
  const [profile, identity] = profileKey
    ? await Promise.all([
        locale
          ? getLocalizedPublicContributorByKey(profileKey, locale.code)
          : getPublicContributorByKey(profileKey),
        getPublicContributorIdentity(profileKey),
      ])
    : [null, null];

  const contributions = profile
    ? loadContributorAdditionalContributions(profile.key, locale)
    : null;

  const attributed = focus.group.key !== UNATTRIBUTED_KEY;
  const effectName = effectNameLookup(effects);
  const avatarUrl = identity?.avatar_url ?? profile?.avatarUrl ?? null;
  const sourcePath = getPublicRoutePath({
    family: "replicationArtist",
    params: { key: focus.key },
  });

  const group = buildArtistShowcaseGroup(focus.group.items, t);
  const openingItems = await hydrateGalleryPage(group.items.slice(0, SHOWCASE_WORK_CAP), parseUiLocale(locale?.code));
  const collectionLabel = attributed
    ? t(group.count === 1 ? msg("Work by {{name}}") : msg("Works by {{name}}"), { name: focus.label })
    : t("Unattributed works");
  const collection: ReplicationViewerCollection = {
    ...viewerCollectionFromGalleryGroups(
      [{ ...group, items: openingItems }],
      "effect",
      sourcePath,
      effectName,
      () => avatarUrl,
    ),
    label: collectionLabel,
    kind: "artist",
    grouping: "none",
    editorTarget: attributed
      ? {
          kind: "artist",
          key: profile?.key ?? focus.key,
          label: collectionLabel,
        }
      : undefined,
  };
  const works = openingItems.map((item) =>
    showcaseWorkFromPreview(item, effectName(item.effect_slug), avatarUrl),
  );

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full px-4 pb-20 pt-4 focus:outline-none 2xl:px-8"
    >
      <div className="mx-auto w-full max-w-5xl space-y-8">
        <ArtistIdentityHeader
          name={focus.label}
          browseAllHref={buildGalleryBrowseUrl({ view: "artist" })}
          attributed={attributed}
          avatarUrl={avatarUrl}
          verifiedReplicator={identity?.verified_replicator === true}
          approvedReplicator={profile?.approved_replicator === true}
          role={profile?.role}
          bio={
            profile?.hasCustomBio ? (
              <ProfileBioMarkdown content={profile.bio} />
            ) : attributed ? null : (
              <p>
                {t("Image and video recreations of subjective effects whose creator is unknown, awaiting attribution.")}
              </p>
            )
          }
          links={artistPagePublicLinks(
            profile?.links ?? [],
            focus.group.externalUrl,
            profile !== null,
          )}
          counts={{
            count: focus.group.count,
            imageCount: focus.group.imageCount,
            videoCount: focus.group.videoCount,
          }}
          contributionCounts={
            contributions ? (
              <Suspense fallback={null}>
                <ArtistContributionCounts contributions={contributions} name={focus.label} />
              </Suspense>
            ) : null
          }
        />
        {locale ? null : (
          <ArtistProfileEditor profileKey={profile?.key ?? null} attributed={attributed} counts={{ count: focus.group.count, imageCount: focus.group.imageCount, videoCount: focus.group.videoCount }} verifiedReplicator={identity?.verified_replicator === true} />
        )}
        <ArtistShowcase
          label={collectionLabel}
          works={works}
          totalCount={group.count}
          collection={collection}
          sourcePath={sourcePath}
          artistKey={focus.key}
        />
        {profile && contributions ? (
          <Suspense fallback={null}>
            <ArtistAdditionalContributions profile={profile} contributions={contributions} />
          </Suspense>
        ) : null}
      </div>
    </main>
  );
}
