import { buildPublicPageMetadata, PUBLIC_SITE } from "@server/next/publicSite";
import { loadChemicalClassTreeRoute } from "@server/next/routeLoaders.chemicalClasses";
import { LIVE_LOCALES } from "@server/next/localeHostPolicy";
import { ChemicalClassTreePage } from "@/features/chemical-classes/pages/ChemicalClassTreePage";
import { UiLocaleProvider } from "@/i18n/client"
import { msg, setRequestLocale, t } from "@/i18n/server";
import { pageSocialCardImage } from "@/data/mappings/pageSocialCardUrl";

export const revalidate = 21600;

const LOCALE = LIVE_LOCALES["ru.dose.wiki"];

export async function generateMetadata() {
  setRequestLocale(LOCALE.code);
  const result = await loadChemicalClassTreeRoute();

  return buildPublicPageMetadata({
    title: result.metadata.title,
    description: t(result.metadata.description, result.metadata.values),
    route: result.canonicalRoute,
    socialImage: pageSocialCardImage("chemical-classes", `${PUBLIC_SITE.name} ${t(msg("Chemical Class Index"))}`),
  });
}

export default async function LocalizedChemicalClassesPage() {
  setRequestLocale(LOCALE.code);
  const result = await loadChemicalClassTreeRoute();

  return (
    <UiLocaleProvider locale={LOCALE.code}>
      <div lang={LOCALE.htmlLang}>
        <ChemicalClassTreePage payload={result.payload} />
      </div>
    </UiLocaleProvider>
  );
}
