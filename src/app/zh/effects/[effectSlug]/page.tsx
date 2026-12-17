import { notFound } from "next/navigation";
import { getStaticEffectParams, renderEditorOnRequest } from "@server/next/staticParams";
import { buildPublicPageMetadata, buildSiteUrl, getPublicRoutePath } from "@server/next/publicSite";
import { buildSubjectiveEffectSchema, serializeJsonLd } from "@/utils/seo/structuredData";
import { localeUrlForCode } from "@server/public-api/locales";
import { pageTranslationStatus } from "@server/translation/pageReview";
import { loadEffectMetadataRoute, loadEffectRoute } from "@server/next/routeLoaders.substances";
import { EffectArticleServer } from "@/app/_components/public-routes/EffectArticleServer";
import { UiLocaleProvider } from "@/i18n/client"
import { setRequestLocale, t } from "@/i18n/server";
import { LIVE_LOCALES } from "@server/next/localeHostPolicy";
import { PageTranslationNotice } from "@/features/article/components/MachineTranslationNotice";
import { translatedPageIndexing } from "@server/next/translatedPageIndexing";

export const revalidate = 21600;
export const dynamicParams = true;

export async function generateStaticParams() {
  return await getStaticEffectParams(LOCALE.code);
}

const LOCALE = LIVE_LOCALES["zh.dose.wiki"];

type LocalizedEffectPageProps = {
  params: Promise<{
    effectSlug: string;
  }>;
};

export async function generateMetadata({ params }: LocalizedEffectPageProps) {
  await renderEditorOnRequest();
  setRequestLocale(LOCALE.code);
  const { effectSlug } = await params;
  const speculativePath = getPublicRoutePath({ family: "effect", params: { effectSlug } });
  const speculativeIndexing = translatedPageIndexing("effect", effectSlug, LOCALE, speculativePath);
  const result = await loadEffectMetadataRoute(effectSlug, LOCALE);

  if (result.kind === "not-found") {
    notFound();
  }

  const canonicalPath = getPublicRoutePath(result.canonicalRoute);

  return buildPublicPageMetadata({
    ...result.metadata,
    route: result.canonicalRoute,
    ...(await (canonicalPath === speculativePath ? speculativeIndexing : translatedPageIndexing("effect", effectSlug, LOCALE, canonicalPath))),
  });
}

export default async function LocalizedEffectPage({ params }: LocalizedEffectPageProps) {
  await renderEditorOnRequest();
  setRequestLocale(LOCALE.code);
  const { effectSlug } = await params;
  const result = await loadEffectRoute(effectSlug, LOCALE);

  if (result.kind === "not-found") {
    notFound();
  }

  const { sourceEffect, ...pageProps } = result.pageProps;
  const pathname = getPublicRoutePath(result.canonicalRoute);
  const jsonLd = serializeJsonLd(buildSubjectiveEffectSchema(
    sourceEffect,
    localeUrlForCode(LOCALE.code, pathname),
    undefined,
    {
      inLanguage: LOCALE.htmlLang,
      englishUrl: buildSiteUrl(pathname),
      status: result.review ? pageTranslationStatus(result.review) : "untranslated",
    },
    t,
  ));

  return (
    <UiLocaleProvider locale={LOCALE.code}>
      <div lang={LOCALE.htmlLang}>
        <PageTranslationNotice locale={LOCALE.code} englishUrl={buildSiteUrl(pathname)} review={result.review} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd }}
        />
        <EffectArticleServer {...pageProps} effectSlug={effectSlug} />
      </div>
    </UiLocaleProvider>
  );
}