import { notFound } from "next/navigation";

import {
  REPORTS_INDEX_VIEW_PARAMS,
  reportsIndexViewFromSlug,
  reportsIndexViewPath,
} from "@/utils/indexViewRoutes";
import {
  getReportsIndexMetadata,
  ReportsIndexRoute,
} from "../../_components/ReportsIndexRoute";
import { renderEditorOnRequest, routeStaticParams, EDITOR_DYNAMIC_PROBE } from "@server/next/staticParams";

export const revalidate = 86400;
export const dynamicParams = false;

export function generateStaticParams() {
  return routeStaticParams({ groupSlug: EDITOR_DYNAMIC_PROBE }, () => REPORTS_INDEX_VIEW_PARAMS.map(({ slug }) => ({ groupSlug: slug })));
}

type ReportsGroupPageProps = {
  params: Promise<{ groupSlug: string }>;
};

export async function generateMetadata({ params }: ReportsGroupPageProps) {
  await renderEditorOnRequest();
  const { groupSlug } = await params;
  const initialView = reportsIndexViewFromSlug(groupSlug);
  if (!initialView) {
    notFound();
  }
  return getReportsIndexMetadata(reportsIndexViewPath(initialView));
}

export default async function ReportsGroupPage({ params }: ReportsGroupPageProps) {
  await renderEditorOnRequest();
  const { groupSlug } = await params;
  const initialView = reportsIndexViewFromSlug(groupSlug);
  if (!initialView) {
    notFound();
  }
  const pathname = reportsIndexViewPath(initialView);
  return <ReportsIndexRoute initialView={initialView} pathname={pathname} />;
}
