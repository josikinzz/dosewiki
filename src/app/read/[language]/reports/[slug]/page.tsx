import { buildSiteUrl, getPublicRoutePath } from "@server/next/publicSite";
import { loadReportRoute } from "@server/next/routeLoaders.reports";
import { buildReportSubstanceLinks } from "@server/next/reportSubstanceLinks";
import { TripReportDetailPage } from "@/features/reports/pages/TripReportDetailPage";
import { PageTranslationNotice } from "@/features/article/components/MachineTranslationNotice";
import { readerMetadata, readerParams, readerResult, type ReaderProps } from "../../reader";

type Props = ReaderProps<{ slug: string }>;

async function report(params: Props["params"]) {
  const { slug, locale } = await readerParams(params);
  return { locale, result: readerResult(await loadReportRoute(slug, locale), locale) };
}

export async function generateMetadata({ params }: Props) {
  return readerMetadata((await report(params)).result);
}

export default async function ReaderReportPage({ params }: Props) {
  const { locale, result } = await report(params);
  const englishUrl = buildSiteUrl(getPublicRoutePath(result.canonicalRoute));
  const substanceLinks = buildReportSubstanceLinks(
    result.pageProps.report.substances,
    result.substanceBySlug,
  );

  return (
    <>
      <PageTranslationNotice locale={locale.code} englishUrl={englishUrl} review={result.review} />
      <TripReportDetailPage
        {...result.pageProps}
        substanceBySlug={result.substanceBySlug}
        substanceLinks={substanceLinks}
      />
    </>
  );
}
