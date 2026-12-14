import { buildPublicPageMetadata, PUBLIC_SITE } from "@server/next/publicSite";
import { loadChemicalClassTreeRoute } from "@server/next/routeLoaders.chemicalClasses";
import { readerParams, type ReaderProps } from "../reader";
import { ChemicalClassTreePage } from "@/features/chemical-classes/pages/ChemicalClassTreePage";
import { msg, t } from "@/i18n/server";
import { pageSocialCardImage } from "@/data/mappings/pageSocialCardUrl";

export async function generateMetadata({ params }: ReaderProps) {
  await readerParams(params);
  const result = await loadChemicalClassTreeRoute();

  return buildPublicPageMetadata({
    title: result.metadata.title,
    description: t(result.metadata.description, result.metadata.values),
    route: result.canonicalRoute,
    socialImage: pageSocialCardImage(
      "chemical-classes",
      `${PUBLIC_SITE.name} ${t(msg("Chemical Class Index"))}`,
    ),
  });
}

export default async function LocalizedChemicalClassesPage({ params }: ReaderProps) {
  await readerParams(params);
  const result = await loadChemicalClassTreeRoute();

  return <ChemicalClassTreePage payload={result.payload} />;
}
