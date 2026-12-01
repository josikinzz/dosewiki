import { notFound } from "next/navigation";
import { buildPublicPageMetadata, buildSiteUrl, getPublicRoutePath } from "@server/next/publicSite";
import { loadArticleRoute } from "@server/next/routeLoaders.publications";
import { EffectIndexArticlePage } from "@/features/articles/pages/EffectIndexArticlePage";
import { UiLocaleProvider } from "@/i18n/client"
import { setRequestLocale, t } from "@/i18n/server";
import { LIVE_LOCALES } from "@server/next/localeHostPolicy";
import { translatedPageIndexing } from "@server/next/translatedPageIndexing";
import { PageTranslationNotice } from "@/features/article/components/MachineTranslationNotice";

export const revalidate = 3600;
export const dynamicParams = true;

export function generateStaticParams() {
  return [];
}

const LOCALE = LIVE_LOCALES["ru.dose.wiki"];

type LocalizedArticlePageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export async function generateMetadata({ params }: LocalizedArticlePageProps) {
  setRequestLocale(LOCALE.code);
  const { slug } = await params;
  const result = await loadArticleRoute(slug, LOCALE);

  if (result.kind === "not-found") {
    notFound();
  }

  const { noIndex: _englishDraftNoIndex, ...metadata } = result.metadata;
  return buildPublicPageMetadata({
    ...metadata,
    route: result.canonicalRoute,
    ...(await translatedPageIndexing("library", slug, LOCALE, getPublicRoutePath(result.canonicalRoute))),
  });
}

export default async function LocalizedArticlePage({ params }: LocalizedArticlePageProps) {
  setRequestLocale(LOCALE.code);
  const { slug } = await params;
  const result = await loadArticleRoute(slug, LOCALE);

  if (result.kind === "not-found") {
    notFound();
  }

  return (
    <UiLocaleProvider locale={LOCALE.code}>
      <div lang={LOCALE.htmlLang}>
        <PageTranslationNotice locale={LOCALE.code} englishUrl={buildSiteUrl(getPublicRoutePath(result.canonicalRoute))} review={result.review} />
        <EffectIndexArticlePage {...result.pageProps} locale={LOCALE.code} t={t} />
      </div>
    </UiLocaleProvider>
  );
}
