import { notFound } from "next/navigation";

import {
  SUBSTANCE_INDEX_VIEW_PARAMS,
  substanceIndexViewFromSlug,
  substanceIndexViewPath,
} from "@/utils/indexViewRoutes";
import {
  getSubstancesIndexMetadata,
  SubstancesIndexRoute,
} from "../../_components/SubstancesIndexRoute";
import { renderEditorOnRequest, routeStaticParams, EDITOR_DYNAMIC_PROBE } from "@server/next/staticParams";

export const revalidate = 86400;
export const dynamicParams = false;

export function generateStaticParams() {
  return routeStaticParams({ groupSlug: EDITOR_DYNAMIC_PROBE }, () => SUBSTANCE_INDEX_VIEW_PARAMS.map(({ slug }) => ({ groupSlug: slug })));
}

type SubstanceGroupPageProps = {
  params: Promise<{ groupSlug: string }>;
};

export async function generateMetadata({ params }: SubstanceGroupPageProps) {
  await renderEditorOnRequest();
  const { groupSlug } = await params;
  const initialView = substanceIndexViewFromSlug(groupSlug);
  if (!initialView) {
    notFound();
  }
  return getSubstancesIndexMetadata(substanceIndexViewPath(initialView));
}

export default async function SubstanceGroupPage({ params }: SubstanceGroupPageProps) {
  await renderEditorOnRequest();
  const { groupSlug } = await params;
  const initialView = substanceIndexViewFromSlug(groupSlug);
  if (!initialView) {
    notFound();
  }
  const pathname = substanceIndexViewPath(initialView);
  return <SubstancesIndexRoute initialView={initialView} pathname={pathname} />;
}
