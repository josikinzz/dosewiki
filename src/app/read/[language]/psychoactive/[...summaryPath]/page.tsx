import { notFound } from "next/navigation";

import { buildPublicPageMetadata } from "@server/next/publicSite";
import {
  loadPsychoactiveSummaryMetadataRoute,
  loadPsychoactiveSummaryRoute,
} from "@server/next/routeLoaders.substances";
import { PsychoactiveSummaryPage } from "@/features/psychoactive-summaries/PsychoactiveSummaryPage";
import { t } from "@/i18n/server";
import { readerParams, type ReaderProps } from "../../reader";

type LocalizedPsychoactiveSummaryPageProps = ReaderProps<{ summaryPath: string[] }>;

export async function generateMetadata({ params }: LocalizedPsychoactiveSummaryPageProps) {
  const { summaryPath } = await readerParams(params);
  const result = loadPsychoactiveSummaryMetadataRoute(summaryPath);

  if (result.kind === "not-found") {
    notFound();
  }

  return buildPublicPageMetadata({
    title: result.metadata.title,
    description: t(result.metadata.description),
    route: result.canonicalRoute,
  });
}

export default async function LocalizedPsychoactiveSummaryPage({
  params,
}: LocalizedPsychoactiveSummaryPageProps) {
  const { summaryPath, locale } = await readerParams(params);
  const result = await loadPsychoactiveSummaryRoute(summaryPath, locale);

  if (result.kind === "not-found") {
    notFound();
  }

  return <PsychoactiveSummaryPage {...result.pageProps} />;
}
