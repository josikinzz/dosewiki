import { notFound } from "next/navigation";

import {
  EFFECT_INDEX_VIEW_PARAMS,
  effectIndexViewFromSlug,
  effectIndexViewPath,
} from "@/utils/indexViewRoutes";
import {
  EffectsIndexRoute,
  getEffectsIndexMetadata,
} from "../../_components/EffectsIndexRoute";
import { renderEditorOnRequest, routeStaticParams, EDITOR_DYNAMIC_PROBE } from "@server/next/staticParams";

export const revalidate = 86400;
export const dynamicParams = false;

export function generateStaticParams() {
  return routeStaticParams({ groupSlug: EDITOR_DYNAMIC_PROBE }, () => EFFECT_INDEX_VIEW_PARAMS.map(({ slug }) => ({ groupSlug: slug })));
}

type EffectGroupPageProps = {
  params: Promise<{ groupSlug: string }>;
};

export async function generateMetadata({ params }: EffectGroupPageProps) {
  await renderEditorOnRequest();
  const { groupSlug } = await params;
  const initialView = effectIndexViewFromSlug(groupSlug);
  if (!initialView) {
    notFound();
  }
  return getEffectsIndexMetadata(effectIndexViewPath(initialView));
}

export default async function EffectGroupPage({ params }: EffectGroupPageProps) {
  await renderEditorOnRequest();
  const { groupSlug } = await params;
  const initialView = effectIndexViewFromSlug(groupSlug);
  if (!initialView) {
    notFound();
  }
  const pathname = effectIndexViewPath(initialView);
  return <EffectsIndexRoute initialView={initialView} pathname={pathname} />;
}
