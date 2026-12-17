import { notFound, redirect } from "next/navigation";
import { buildPublicPageMetadata, buildSiteUrl, getPublicRoutePath } from "@server/next/publicSite";
import { LIVE_LOCALES } from "@server/next/localeHostPolicy";
import { translatedPageIndexing } from "@server/next/translatedPageIndexing";
import { loadSubstanceMetadataRoute, loadSubstanceRoute } from "@server/next/routeLoaders.substances";
import { getStaticSubstanceParams, renderEditorOnRequest } from "@server/next/staticParams";
import { SubstanceArticlePage } from "@/features/article/pages/SubstanceArticlePage";
import { UiLocaleProvider } from "@/i18n/client"
import { setRequestLocale, t } from "@/i18n/server";
import { MachineTranslationNotice } from "@/features/article/components/MachineTranslationNotice";
import { translatorNoteNodes } from "@/features/article/components/TranslatorNote";
import { buildSubstanceSchema, serializeJsonLd } from "@/utils/seo/structuredData";
import { localeUrlForCode } from "@server/public-api/locales";
import { pageTranslationStatus } from "@server/translation/pageReview";

export const revalidate = 86400;
export const dynamicParams = true;

const LOCALE = LIVE_LOCALES["zh.dose.wiki"];

export async function generateStaticParams() {
  return await getStaticSubstanceParams(LOCALE.code);
}

type LocalizedSubstancePageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: LocalizedSubstancePageProps) {
  await renderEditorOnRequest();
  setRequestLocale(LOCALE.code);
  const { slug } = await params;
  const speculativePath = getPublicRoutePath({ family: "substance", params: { slug } });
  const speculativeIndexing = translatedPageIndexing("article", slug, LOCALE, speculativePath);
  const result = await loadSubstanceMetadataRoute(slug, LOCALE);

  if (result.kind === "not-found") {
    notFound();
  }

  const canonicalPath = getPublicRoutePath(result.canonicalRoute);

  return buildPublicPageMetadata({
    ...result.metadata,
    route: result.canonicalRoute,
    ...(await (canonicalPath === speculativePath ? speculativeIndexing : translatedPageIndexing("article", slug, LOCALE, canonicalPath))),
  });
}

export default async function LocalizedSubstancePage({ params }: LocalizedSubstancePageProps) {
  await renderEditorOnRequest();
  setRequestLocale(LOCALE.code);
  const { slug } = await params;
  const result = await loadSubstanceRoute(slug, LOCALE);

  if (result.kind === "redirect") {
    redirect(result.target);
  }

  if (result.kind === "not-found") {
    notFound();
  }

  const pathname = getPublicRoutePath({ family: "substance", params: { slug } });
  const englishUrl = buildSiteUrl(pathname);
  const jsonLd = serializeJsonLd(buildSubstanceSchema(
    result.pageProps.article,
    localeUrlForCode(LOCALE.code, pathname),
    undefined,
    {
      inLanguage: LOCALE.htmlLang,
      englishUrl,
      status: result.review ? pageTranslationStatus(result.review) : "untranslated",
    },
    t,
  ));

  return (
    <UiLocaleProvider locale={LOCALE.code}>
      <div lang={LOCALE.htmlLang}>
        {result.publicRevision && (
          <meta name="dosewiki-public-revision" content={result.publicRevision} />
        )}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd }}
        />
        <SubstanceArticlePage
          {...result.pageProps}
          warningBannerNotice={<MachineTranslationNotice locale={LOCALE.code} englishUrl={englishUrl} review={result.review} />}
          translatorNotes={translatorNoteNodes(LOCALE.code, result.translatorNotes)}
        />
      </div>
    </UiLocaleProvider>
  );
}
