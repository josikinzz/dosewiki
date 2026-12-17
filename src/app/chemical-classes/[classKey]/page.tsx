import { notFound } from "next/navigation";
import { getStaticChemicalClassParams, renderEditorOnRequest } from "@server/next/staticParams";
import { buildPublicPageMetadata } from "@server/next/publicSite";
import {
  formatChemicalClassMetadataDescription,
  loadChemicalClassDetailRoute,
} from "@server/next/routeLoaders.chemicalClasses";
import { ChemicalClassDetailPage } from "@/features/chemical-classes/pages/ChemicalClassDetailPage";
import { t } from "@/i18n/server";

export const revalidate = 86400;
export const dynamicParams = true;

type ChemicalClassPageProps = {
  params: Promise<{
    classKey: string;
  }>;
};

export async function generateStaticParams() {
  return await getStaticChemicalClassParams("en");
}

export async function generateMetadata({ params }: ChemicalClassPageProps) {
  await renderEditorOnRequest();
  const { classKey } = await params;
  const result = await loadChemicalClassDetailRoute(classKey);

  if (result.kind === "not-found") {
    notFound();
  }

  return buildPublicPageMetadata({
    title: result.metadata.title,
    description: formatChemicalClassMetadataDescription(
      t(result.metadata.description, result.metadata.values),
    ),
    route: result.canonicalRoute,
  });
}

export default async function ChemicalClassPage({ params }: ChemicalClassPageProps) {
  await renderEditorOnRequest();
  const { classKey } = await params;
  const result = await loadChemicalClassDetailRoute(classKey);

  if (result.kind === "not-found") {
    notFound();
  }

  return <ChemicalClassDetailPage detail={result.detail} />;
}
