import { notFound } from "next/navigation";

import { UiLocaleProvider } from "@/i18n/client"
import { setRequestLocale } from "@/i18n/server";
import { LIVE_LOCALES } from "@server/next/localeHostPolicy";
import {
  SUBSTANCE_INDEX_VIEW_PARAMS,
  substanceIndexViewFromSlug,
  substanceIndexViewPath,
} from "@/utils/indexViewRoutes";
import {
  getSubstancesIndexMetadata,
  SubstancesIndexRoute,
} from "../../../../substances/_components/SubstancesIndexRoute";
import { renderEditorOnRequest, routeStaticParams, EDITOR_DYNAMIC_PROBE } from "@server/next/staticParams";

export const revalidate = 86400;
export const dynamicParams = false;

const LOCALE = LIVE_LOCALES["zh.dose.wiki"];

export function generateStaticParams() {
  return routeStaticParams({ groupSlug: EDITOR_DYNAMIC_PROBE }, () => SUBSTANCE_INDEX_VIEW_PARAMS.map(({ slug }) => ({ groupSlug: slug })));
}

type LocalizedSubstanceGroupPageProps = {
  params: Promise<{ groupSlug: string }>;
};

export async function generateMetadata({ params }: LocalizedSubstanceGroupPageProps) {
  await renderEditorOnRequest();
  setRequestLocale(LOCALE.code);
  const { groupSlug } = await params;
  const initialView = substanceIndexViewFromSlug(groupSlug);
  if (!initialView) {
    notFound();
  }
  const englishPathname = substanceIndexViewPath(initialView);
  return getSubstancesIndexMetadata(englishPathname, {
    canonicalPathname: englishPathname,
  });
}

export default async function LocalizedSubstanceGroupPage({
  params,
}: LocalizedSubstanceGroupPageProps) {
  await renderEditorOnRequest();
  setRequestLocale(LOCALE.code);
  const { groupSlug } = await params;
  const initialView = substanceIndexViewFromSlug(groupSlug);
  if (!initialView) {
    notFound();
  }
  const englishPathname = substanceIndexViewPath(initialView);

  return (
    <UiLocaleProvider locale={LOCALE.code}>
      <div lang={LOCALE.htmlLang}>
        <SubstancesIndexRoute
          initialView={initialView}
          pathname={englishPathname}
        />
      </div>
    </UiLocaleProvider>
  );
}
