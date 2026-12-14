import { Suspense } from "react";
import { notFound, permanentRedirect } from "next/navigation";
import { loadContributorIdentityRoute, loadContributorRoute, type ContributorRouteResult } from "@server/next/routeLoaders.contributors";
import type { LiveLocale } from "@server/next/localeHostPolicy";
import { UserProfileBio, UserProfilePage } from "./UserProfilePage";
import { ProfileBioMarkdown } from "./ProfileBioMarkdown";
import { ProfileContributionCounts } from "./ProfileContributionCounts";

async function ContributorSections({ result }: { result: Promise<ContributorRouteResult> }) {
  const enriched = await result;
  if (enriched.kind === "not-found") notFound();
  if (enriched.kind === "redirect") permanentRedirect(enriched.target);
  return <UserProfilePage {...enriched.pageProps} sectionsOnly hideBio />;
}

async function ContributorCounts({ result, name }: { result: Promise<ContributorRouteResult>; name: string }) {
  const enriched = await result;
  if (enriched.kind !== "ok") return null;
  const { tripReports, effectArticles, replications, reviewedArticles, history } = enriched.pageProps;
  return (
    <ProfileContributionCounts
      name={name}
      align="center"
      className="mt-2"
      totals={{
        tripReports: tripReports.length,
        effectArticles: effectArticles.length,
        replications: replications.length,
        reviewedArticles: reviewedArticles.length,
        history: history.length,
      }}
    />
  );
}

export async function ContributorRoutePage({ profileKey, locale = null }: { profileKey: string; locale?: LiveLocale | null }) {
  const resolved = await loadContributorIdentityRoute(profileKey, locale);
  if (resolved.kind === "not-found") notFound();
  if (resolved.kind === "redirect") permanentRedirect(resolved.target);
  const enrichment = loadContributorRoute(profileKey, locale);
  const identity = resolved.deliveredIdentity;
  const profile = { ...resolved.profile, avatarUrl: identity?.avatar_url ?? resolved.profile.avatarUrl };
  return (
    <UserProfilePage
      profile={profile}
      history={[]}
      verifiedReplicator={identity?.verified_replicator === true}
      contributionCounts={
        <Suspense fallback={<div className="mt-2 min-h-8" aria-hidden="true" />}>
          <ContributorCounts result={enrichment} name={profile.displayName} />
        </Suspense>
      }
    >
      {profile.hasCustomBio ? (
        <div className="mt-6 sm:mt-8">
          <UserProfileBio><ProfileBioMarkdown content={profile.bio} /></UserProfileBio>
        </div>
      ) : null}
      <Suspense fallback={<div className="mt-12 min-h-24" aria-busy="true" />}>
        <ContributorSections result={enrichment} />
      </Suspense>
    </UserProfilePage>
  );
}
