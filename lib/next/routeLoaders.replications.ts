import "server-only";

import { cache } from "react";
import {
  getPublicContributorByKey,
  getPublicContributorProfiles,
  getPublicEffectIndex,
  getPublicReplicationIdentityAttribution,
  getPublicReplicationBySlug,
  type PublicReplicationIdentityAttribution,
} from "@server/data/publicData";
import { getLocalizedPublicEffectBySlug, getLocalizedPublicReplicationPage } from "@server/translation/localizedRecords";
import type { PageReviewState } from "@server/translation/pageReview";
import type { LiveLocale } from "@server/next/localeHostPolicy";
import { msg, type UiLocale } from "../../src/i18n/messages";
import { translateMessage } from "../../src/i18n/serverMessages";
import {
  isPublishableReplication,
  type ReplicationWithUrl,
} from "../../src/types/replications";
import { hasKnownCreator } from "../../src/features/effects/components/replicationCredit";
import { decodeWorkTitle } from "../../src/features/effects/gallery/workTitle";
import { artistPageHrefForWork } from "../../src/features/replications/galleryFocus";
import {
  resolveEffectCategories,
  type EffectCategoryLink,
} from "../../src/features/effects/pages/replicationSubject";
import { findContributorProfileByAuthorName } from "../contributorProfileIdentity";
import { getReplicationRouteAlias } from "./publicRouteAliases";
import { getPublicRoutePath } from "./publicSite";
import {
  type NotFoundRouteResult,
  type OkRouteResult,
  type RedirectRouteResult,
  toRouteMetadata,
} from "./routeLoaderResults";

interface ReplicationPageProps {
  replication: ReplicationWithUrl;
  effectName: string | null;
  effectSlug: string | null;
  artistProfileHref: string | null;
  identityAttribution: PublicReplicationIdentityAttribution | null;
  effectCategories: EffectCategoryLink[];
}

export type ReplicationRouteResult =
  | (OkRouteResult<ReplicationPageProps> & { review?: PageReviewState })
  | RedirectRouteResult
  | NotFoundRouteResult;

const TITLE_LIMIT = 60;

/** Some titles are whole posts, which no browser tab or search result can show. */
function browserTitle(title: string): string {
  const text = decodeWorkTitle(title).trim();
  if (text.length <= TITLE_LIMIT) return text;
  const head = text.slice(0, TITLE_LIMIT + 1);
  const lastSpace = head.lastIndexOf(" ");
  return `${head.slice(0, lastSpace > TITLE_LIMIT / 2 ? lastSpace : TITLE_LIMIT).replace(/[\s,.;:–-]+$/, "")}…`;
}

const hasRealEffect = (effectSlug?: string | null): effectSlug is string =>
  Boolean(effectSlug && effectSlug !== "unknown");

function replicationMetadata(title: string, creator: string | null, subject: string | null, locale: UiLocale) {
  const values = { title, creator: creator ?? "", effect: subject ?? "" };
  const description = subject
    ? creator
      ? msg("{{title}} by {{creator}} - a replication of the subjective effect {{effect}}.")
      : msg("{{title}} - a replication of the subjective effect {{effect}}.")
    : creator
      ? msg("{{title}} by {{creator}} - a subjective effect replication.")
      : msg("{{title}} - a subjective effect replication.");
  return {
    title: creator ? translateMessage(locale, msg("{{title}} by {{creator}}"), { ...values, title: browserTitle(title) }) : browserTitle(title),
    description: translateMessage(locale, description, values),
  };
}

export const loadReplicationRoute = cache(
  async (slug: string, locale: LiveLocale | null = null): Promise<ReplicationRouteResult> => {
    const aliasTarget = getReplicationRouteAlias(slug);
    if (aliasTarget) {
      const canonicalRoute = {
        family: "replication" as const,
        params: { slug: aliasTarget },
      };
      return {
        kind: "redirect",
        target: getPublicRoutePath(canonicalRoute),
        metadata: toRouteMetadata({
          title: "Replication",
          description: "Replication permalink.",
        }),
        canonicalRoute,
      };
    }

    const effectIndexRead = locale ? null : getPublicEffectIndex();
    void effectIndexRead?.catch(() => undefined);
    const localized = locale ? await getLocalizedPublicReplicationPage(slug, locale.code) : null;
    const replication = locale
      ? localized?.record ?? null
      : await getPublicReplicationBySlug(slug);
    if (
      !replication ||
      !replication.url ||
      !isPublishableReplication(replication)
    ) {
      return { kind: "not-found" };
    }

    const effectSlug = hasRealEffect(replication.effect_slug)
      ? replication.effect_slug
      : null;
    const legacyCreator = hasKnownCreator(replication.artist)
      ? replication.artist.trim()
      : null;
    const directArtistHref = artistPageHrefForWork(replication);
    const [effect, identityAttribution] = await Promise.all([
      effectSlug
        ? locale
          ? getLocalizedPublicEffectBySlug(effectSlug, locale.code)
          : (effectIndexRead ?? getPublicEffectIndex()).then((entries) => entries.find((entry) => entry.slug === effectSlug) ?? null)
        : Promise.resolve(null),
      getPublicReplicationIdentityAttribution(replication._id),
    ]);
    const creator = identityAttribution?.creator.display_name.trim() || legacyCreator;
    const needsContributorFallback =
      Boolean(creator) &&
      (identityAttribution?.proven_different_creator === true || directArtistHref === null);
    const profilesRead = needsContributorFallback && creator ? getPublicContributorProfiles() : null;
    void profilesRead?.catch(() => undefined);
    const identityProfile = needsContributorFallback && identityAttribution?.creator.profile_key
      ? await getPublicContributorByKey(identityAttribution.creator.profile_key)
      : null;
    const artistProfile = identityProfile ?? (
      profilesRead && creator
        ? findContributorProfileByAuthorName(await profilesRead, creator)
        : null
    );
    const subject = effect?.name ?? null;

    return {
      kind: "ok",
      ...(localized ? { review: localized.review } : {}),
      pageProps: {
        replication,
        effectName: subject,
        effectSlug,
        artistProfileHref:
          (identityAttribution?.proven_different_creator
            ? null
            : directArtistHref) ??
          (artistProfile
            ? getPublicRoutePath({
                family: "contributor",
                params: { profileKey: artistProfile.key },
              })
            : null),
        identityAttribution,
        effectCategories: effect ? resolveEffectCategories(effect.tags) : [],
      },
      metadata: toRouteMetadata(replicationMetadata(replication.title, creator, subject, locale?.code ?? "en")),
      canonicalRoute: { family: "replication", params: { slug } },
    };
  },
);
