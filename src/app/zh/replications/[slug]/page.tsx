import { permanentRedirect, notFound } from "next/navigation";
import { buildPublicPageMetadata, buildSiteUrl, getPublicRoutePath } from "@server/next/publicSite";
import { loadReplicationRoute } from "@server/next/routeLoaders.replications";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";
import { ReplicationDetailPage } from "@/features/effects/pages/ReplicationDetailPage";
import { buildReplicationSchema, serializeJsonLd } from "@/utils/seo/structuredData";
import { entitySocialCardImage } from "@/data/mappings/entitySocialCardUrl";
import { UiLocaleProvider } from "@/i18n/client"
import { msg, setRequestLocale, t } from "@/i18n/server";
import { LIVE_LOCALES } from "@server/next/localeHostPolicy";
import { translatedPageIndexing } from "@server/next/translatedPageIndexing";
import { PageTranslationNotice } from "@/features/article/components/MachineTranslationNotice";
import { renderEditorOnRequest, routeStaticParams, EDITOR_DYNAMIC_PROBE } from "@server/next/staticParams";

export const revalidate = 21600;
export const dynamicParams = true;

export function generateStaticParams() {
  return routeStaticParams({ slug: EDITOR_DYNAMIC_PROBE }, () => []);
}

const LOCALE = LIVE_LOCALES["zh.dose.wiki"];

type LocalizedReplicationPageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export async function generateMetadata({ params }: LocalizedReplicationPageProps) {
  await renderEditorOnRequest();
  setRequestLocale(LOCALE.code);
  const { slug } = await params;
  const result = await loadReplicationRoute(slug, LOCALE);

  if (result.kind !== "ok") {
    return buildPublicPageMetadata({
      title: msg("Replication"),
      description: t(msg("Browse subjective effect replications on {{siteName}}."), { siteName: SITE_FLAVOR_CONFIG.name }),
      route: result.kind === "redirect" ? result.canonicalRoute : { family: "replication", params: { slug } },
    });
  }

  return buildPublicPageMetadata({
    ...result.metadata,
    route: result.canonicalRoute,
    socialImage: entitySocialCardImage(
      "replications",
      result.pageProps.replication.slug,
      t(msg("{{title}} replication card"), { title: result.pageProps.replication.title }),
    ),
    ...(await translatedPageIndexing("replication", slug, LOCALE, getPublicRoutePath(result.canonicalRoute))),
  });
}

export default async function LocalizedReplicationPage({ params }: LocalizedReplicationPageProps) {
  await renderEditorOnRequest();
  setRequestLocale(LOCALE.code);
  const { slug } = await params;
  const result = await loadReplicationRoute(slug, LOCALE);

  if (result.kind === "redirect") {
    permanentRedirect(result.target);
  }

  if (result.kind === "not-found") {
    notFound();
  }

  const { replication, effectName } = result.pageProps;
  const canonicalUrl = buildSiteUrl(getPublicRoutePath(result.canonicalRoute));
  const jsonLd = serializeJsonLd(
    buildReplicationSchema(
      {
        slug: replication.slug,
        title: replication.title,
        type: replication.type,
        contentUrl: replication.url,
        thumbnailUrl: replication.thumbnail_url,
        width: replication.width,
        height: replication.height,
        format: replication.format,
        durationSeconds: replication.duration,
        createdAt: replication.created_at,
        artist: replication.artist,
        artistUrl: replication.artist_url,
        creditLine: replication.credit_line,
        rightsholder: replication.rightsholder,
        licenseName: replication.license_name,
        licenseUrl: replication.license_url,
        effectName,
      },
      canonicalUrl,
      undefined,
      t,
    ),
  );

  return (
    <UiLocaleProvider locale={LOCALE.code}>
      <div lang={LOCALE.htmlLang}>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd }}
        />
        <PageTranslationNotice locale={LOCALE.code} englishUrl={canonicalUrl} review={result.review} />
        <ReplicationDetailPage {...result.pageProps} />
      </div>
    </UiLocaleProvider>
  );
}
