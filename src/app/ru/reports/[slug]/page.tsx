import { notFound } from "next/navigation";
import { buildPublicPageMetadata, buildSiteUrl, getPublicRoutePath } from "@server/next/publicSite";
import { loadReportRoute } from "@server/next/routeLoaders.reports";
import { getStaticReportParams, renderEditorOnRequest } from "@server/next/staticParams";
import { TripReportDetailPage } from "@/features/reports/pages/TripReportDetailPage";
import { UiLocaleProvider } from "@/i18n/client"
import { setRequestLocale } from "@/i18n/server";
import { LIVE_LOCALES } from "@server/next/localeHostPolicy";
import { translatedPageIndexing } from "@server/next/translatedPageIndexing";
import { PageTranslationNotice } from "@/features/article/components/MachineTranslationNotice";

export const revalidate = 21600;
export const dynamicParams = true;

export async function generateStaticParams() {
  return await getStaticReportParams(LOCALE.code);
}

const LOCALE = LIVE_LOCALES["ru.dose.wiki"];

type LocalizedReportPageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export async function generateMetadata({ params }: LocalizedReportPageProps) {
  await renderEditorOnRequest();
  setRequestLocale(LOCALE.code);
  const { slug } = await params;
  const result = await loadReportRoute(slug, LOCALE);

  if (result.kind === "not-found") {
    notFound();
  }

  return buildPublicPageMetadata({
    ...result.metadata,
    route: result.canonicalRoute,
    ...(await translatedPageIndexing("report", slug, LOCALE, getPublicRoutePath(result.canonicalRoute))),
  });
}

export default async function LocalizedReportPage({ params }: LocalizedReportPageProps) {
  await renderEditorOnRequest();
  setRequestLocale(LOCALE.code);
  const { slug } = await params;
  const result = await loadReportRoute(slug, LOCALE);

  if (result.kind === "not-found") {
    notFound();
  }

  return (
    <UiLocaleProvider locale={LOCALE.code}>
      <div lang={LOCALE.htmlLang}>
        <PageTranslationNotice locale={LOCALE.code} englishUrl={buildSiteUrl(getPublicRoutePath(result.canonicalRoute))} review={result.review} />
        <TripReportDetailPage {...result.pageProps} />
      </div>
    </UiLocaleProvider>
  );
}