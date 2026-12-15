import { notFound } from "next/navigation";
import { buildPublicPageMetadata, getPublicRoutePath } from "@server/next/publicSite";
import { englishPageAlternates } from "@server/next/translatedPageIndexing";
import { loadReportRoute, REPORT_FALLBACK_METADATA } from "@server/next/routeLoaders.reports";
import { getStaticReportParams } from "@server/next/staticParams";
import { buildReportSubstanceLinks } from "@server/next/reportSubstanceLinks";
import { TripReportDetailPage } from "@/features/reports/pages/TripReportDetailPage";
import { entitySocialCardImage } from "@/data/mappings/entitySocialCardUrl";
import { reportPageJsonLd } from "@server/next/jsonLd";

export const revalidate = 86400;

export async function generateStaticParams() {
  return await getStaticReportParams("en");
}

type ReportPageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export async function generateMetadata({ params }: ReportPageProps) {
  const { slug } = await params;
  const result = await loadReportRoute(slug);

  if (result.kind === "not-found") {
    return buildPublicPageMetadata({
      ...REPORT_FALLBACK_METADATA,
      route: { family: "report", params: { slug } },
    });
  }

  return buildPublicPageMetadata({
    ...result.metadata,
    route: result.canonicalRoute,
    socialImage: entitySocialCardImage(
      "reports",
      result.pageProps.report.slug,
      `${result.pageProps.report.title} experience report card`,
    ),
    languages: await englishPageAlternates("report", slug, getPublicRoutePath(result.canonicalRoute)),
  });
}

export default async function ReportPage({ params }: ReportPageProps) {
  const { slug } = await params;
  const result = await loadReportRoute(slug);

  if (result.kind === "not-found") {
    notFound();
  }

  const substanceLinks = buildReportSubstanceLinks(
    result.pageProps.report.substances,
    result.substanceBySlug,
  );

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: reportPageJsonLd(result.pageProps.report) }} />
      <TripReportDetailPage
        {...result.pageProps}
        substanceBySlug={result.substanceBySlug}
        substanceLinks={substanceLinks}
      />
    </>
  );
}
