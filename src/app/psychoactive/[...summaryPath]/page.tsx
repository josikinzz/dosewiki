import { notFound } from "next/navigation";

import { buildPublicPageMetadata } from "@server/next/publicSite";
import {
  loadPsychoactiveSummaryMetadataRoute,
  loadPsychoactiveSummaryRoute,
} from "@server/next/routeLoaders.substances";
import { PsychoactiveSummaryPage } from "@/features/psychoactive-summaries/PsychoactiveSummaryPage";
import { getStaticPsychoactiveSummaryParams, renderEditorOnRequest } from "@server/next/staticParams";
import { collectionPageJsonLd } from "@server/next/jsonLd";
import { getPublicRoutePath } from "@server/next/publicSite";

export const revalidate = 86400;
export const dynamicParams = true;

export async function generateStaticParams() {
  return await getStaticPsychoactiveSummaryParams();
}

type PsychoactiveSummaryRoutePageProps = {
  params: Promise<{
    summaryPath: string[];
  }>;
};

export async function generateMetadata({
  params,
}: PsychoactiveSummaryRoutePageProps) {
  await renderEditorOnRequest();
  const { summaryPath } = await params;
  const result = loadPsychoactiveSummaryMetadataRoute(summaryPath);

  if (result.kind === "not-found") {
    notFound();
  }

  return buildPublicPageMetadata({
    ...result.metadata,
    route: result.canonicalRoute,
  });
}

export default async function PsychoactiveSummaryRoutePage({
  params,
}: PsychoactiveSummaryRoutePageProps) {
  await renderEditorOnRequest();
  const { summaryPath } = await params;
  const result = await loadPsychoactiveSummaryRoute(summaryPath);

  if (result.kind === "not-found") {
    notFound();
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: collectionPageJsonLd({ path: getPublicRoutePath(result.canonicalRoute), name: result.metadata.title, description: result.metadata.description, trail: [["Effects", "/effects"]] }) }} />
      <PsychoactiveSummaryPage {...result.pageProps} />
    </>
  );
}
