import { notFound } from "next/navigation";
import { buildPublicPageMetadata } from "@server/next/publicSite";
import {
  formatChemicalClassMetadataDescription,
  loadChemicalClassDetailRoute,
} from "@server/next/routeLoaders.chemicalClasses";
import { readerParams, type ReaderProps } from "../../reader";
import { ChemicalClassDetailPage } from "@/features/chemical-classes/pages/ChemicalClassDetailPage";
import { t } from "@/i18n/server";

type LocalizedChemicalClassPageProps = ReaderProps<{ classKey: string }>;

export async function generateMetadata({ params }: LocalizedChemicalClassPageProps) {
  const { classKey } = await readerParams(params);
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

export default async function LocalizedChemicalClassPage({ params }: LocalizedChemicalClassPageProps) {
  const { classKey } = await readerParams(params);
  const result = await loadChemicalClassDetailRoute(classKey);

  if (result.kind === "not-found") {
    notFound();
  }

  return <ChemicalClassDetailPage detail={result.detail} />;
}
