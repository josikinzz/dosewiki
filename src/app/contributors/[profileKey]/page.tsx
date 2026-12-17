import { buildPublicPageMetadata, getPublicRoutePath } from "@server/next/publicSite";
import { loadContributorIdentityRoute } from "@server/next/routeLoaders.contributors";
import { ContributorRoutePage } from "@/components/pages/ContributorRoutePage";
import { entitySocialCardImage } from "@/data/mappings/entitySocialCardUrl";
import { contributorPageJsonLd } from "@server/next/jsonLd";
import { renderEditorOnRequest, routeStaticParams, EDITOR_DYNAMIC_PROBE } from "@server/next/staticParams";

export const revalidate = 86400;
export const dynamicParams = true;

export function generateStaticParams() {
  return routeStaticParams({ profileKey: EDITOR_DYNAMIC_PROBE }, () => []);
}

type ContributorPageProps = {
  params: Promise<{
    profileKey: string;
  }>;
};

export async function generateMetadata({ params }: ContributorPageProps) {
  await renderEditorOnRequest();
  const { profileKey } = await params;
  const result = await loadContributorIdentityRoute(profileKey);

  if (result.kind === "not-found") {
    return buildPublicPageMetadata({
      title: "Contributor",
      description: `Browse contributor profile ${result.normalizedKey}.`,
      route: { family: "contributor", params: { profileKey: result.normalizedKey } },
    });
  }

  return buildPublicPageMetadata({
    ...result.metadata,
    route: result.canonicalRoute,
    socialImage: entitySocialCardImage(
      "contributors",
      result.socialCardProfileKey,
      `${result.metadata.title} contributor profile card`,
    ),
  });
}

export default async function ContributorPage({ params }: ContributorPageProps) {
  await renderEditorOnRequest();
  const { profileKey } = await params;
  const identity = await loadContributorIdentityRoute(profileKey);
  return (
    <>
      {identity.kind === "ok" ? (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: contributorPageJsonLd({ path: getPublicRoutePath(identity.canonicalRoute), name: identity.metadata.title, description: identity.metadata.description }) }} />
      ) : null}
      <ContributorRoutePage profileKey={profileKey} />
    </>
  );
}
