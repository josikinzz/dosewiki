
import { ContributorRoutePage } from "@/components/pages/ContributorRoutePage";
import { entitySocialCardImage } from "@/data/mappings/entitySocialCardUrl";
import { UiLocaleProvider } from "@/i18n/client"
import { msg, setRequestLocale, t } from "@/i18n/server";
import { LIVE_LOCALES } from "@server/next/localeHostPolicy";
import { buildPublicPageMetadata } from "@server/next/publicSite";
import { loadContributorIdentityRoute } from "@server/next/routeLoaders.contributors";

export const revalidate = 21600;
export const dynamicParams = true;

const LOCALE = LIVE_LOCALES["ru.dose.wiki"];

type ContributorPageProps = {
  params: Promise<{ profileKey: string }>;
};

export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: ContributorPageProps) {
  setRequestLocale(LOCALE.code);
  const { profileKey } = await params;
  const result = await loadContributorIdentityRoute(profileKey, LOCALE);

  if (result.kind === "not-found") {
    return buildPublicPageMetadata({
      title: t(msg("Contributor")),
      description: t(msg("Browse contributor profile {{key}}."), { key: result.normalizedKey }),
      route: { family: "contributor", params: { profileKey: result.normalizedKey } },
    });
  }

  return buildPublicPageMetadata({
    ...result.metadata,
    route: result.canonicalRoute,
    socialImage: entitySocialCardImage(
      "contributors",
      result.socialCardProfileKey,
      t(msg("{{name}} contributor profile card"), { name: result.metadata.title }),
    ),
  });
}

export default async function ContributorPage({ params }: ContributorPageProps) {
  setRequestLocale(LOCALE.code);
  const { profileKey } = await params;

  return (
    <UiLocaleProvider locale={LOCALE.code}>
      <div lang={LOCALE.htmlLang}>
        <ContributorRoutePage profileKey={profileKey} locale={LOCALE} />
      </div>
    </UiLocaleProvider>
  );
}
