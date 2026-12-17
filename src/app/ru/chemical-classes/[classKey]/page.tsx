import { notFound } from "next/navigation";
import { getStaticChemicalClassParams, renderEditorOnRequest } from "@server/next/staticParams";
import { buildPublicPageMetadata } from "@server/next/publicSite";
import {
  formatChemicalClassMetadataDescription,
  loadChemicalClassDetailRoute,
} from "@server/next/routeLoaders.chemicalClasses";
import { LIVE_LOCALES } from "@server/next/localeHostPolicy";
import { ChemicalClassDetailPage } from "@/features/chemical-classes/pages/ChemicalClassDetailPage";
import { UiLocaleProvider } from "@/i18n/client"
import { setRequestLocale, t } from "@/i18n/server";

export const revalidate = 21600;
export const dynamicParams = true;

const LOCALE = LIVE_LOCALES["ru.dose.wiki"];

type LocalizedChemicalClassPageProps = {
  params: Promise<{
    classKey: string;
  }>;
};

export async function generateStaticParams() {
  return await getStaticChemicalClassParams(LOCALE.code);
}

export async function generateMetadata({ params }: LocalizedChemicalClassPageProps) {
  await renderEditorOnRequest();
  setRequestLocale(LOCALE.code);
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

export default async function LocalizedChemicalClassPage({
  params,
}: LocalizedChemicalClassPageProps) {
  await renderEditorOnRequest();
  setRequestLocale(LOCALE.code);
  const { classKey } = await params;
  const result = await loadChemicalClassDetailRoute(classKey);

  if (result.kind === "not-found") {
    notFound();
  }

  return (
    <UiLocaleProvider locale={LOCALE.code}>
      <div lang={LOCALE.htmlLang}>
        <ChemicalClassDetailPage detail={result.detail} />
      </div>
    </UiLocaleProvider>
  );
}
