import { notFound } from "next/navigation";

import { UiLocaleProvider } from "@/i18n/client"
import { setRequestLocale } from "@/i18n/server";
import { LIVE_LOCALES } from "@server/next/localeHostPolicy";
import {
  EFFECT_INDEX_VIEW_PARAMS,
  effectIndexViewFromSlug,
  effectIndexViewPath,
} from "@/utils/indexViewRoutes";
import {
  EffectsIndexRoute,
  getEffectsIndexMetadata,
} from "../../../../effects/_components/EffectsIndexRoute";
import { renderEditorOnRequest, routeStaticParams, EDITOR_DYNAMIC_PROBE } from "@server/next/staticParams";

export const revalidate = 21600;
export const dynamicParams = false;

const LOCALE = LIVE_LOCALES["ru.dose.wiki"];

export function generateStaticParams() {
  return routeStaticParams({ groupSlug: EDITOR_DYNAMIC_PROBE }, () => EFFECT_INDEX_VIEW_PARAMS.map(({ slug }) => ({ groupSlug: slug })));
}

type LocalizedEffectGroupPageProps = {
  params: Promise<{ groupSlug: string }>;
};

export async function generateMetadata({ params }: LocalizedEffectGroupPageProps) {
  await renderEditorOnRequest();
  setRequestLocale(LOCALE.code);
  const { groupSlug } = await params;
  const initialView = effectIndexViewFromSlug(groupSlug);
  if (!initialView) {
    notFound();
  }
  const englishPathname = effectIndexViewPath(initialView);
  return getEffectsIndexMetadata(englishPathname, {
    canonicalPathname: englishPathname,
    locale: LOCALE,
  });
}

export default async function LocalizedEffectGroupPage({ params }: LocalizedEffectGroupPageProps) {
  await renderEditorOnRequest();
  setRequestLocale(LOCALE.code);
  const { groupSlug } = await params;
  const initialView = effectIndexViewFromSlug(groupSlug);
  if (!initialView) {
    notFound();
  }
  const englishPathname = effectIndexViewPath(initialView);

  return (
    <UiLocaleProvider locale={LOCALE.code}>
      <div lang={LOCALE.htmlLang}>
        <EffectsIndexRoute
          initialView={initialView}
          pathname={englishPathname}
          locale={LOCALE}
        />
      </div>
    </UiLocaleProvider>
  );
}
