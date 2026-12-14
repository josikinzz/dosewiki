import { notFound } from "next/navigation";

import { readerParams, type ReaderProps } from "../../../reader";
import { effectIndexViewFromSlug, effectIndexViewPath } from "@/utils/indexViewRoutes";
import { EffectsIndexRoute, getEffectsIndexMetadata } from "@/app/effects/_components/EffectsIndexRoute";

type LocalizedEffectGroupPageProps = ReaderProps<{ groupSlug: string }>;

export async function generateMetadata({ params }: LocalizedEffectGroupPageProps) {
  const { groupSlug, locale } = await readerParams(params);
  const initialView = effectIndexViewFromSlug(groupSlug);
  if (!initialView) {
    notFound();
  }
  const englishPathname = effectIndexViewPath(initialView);
  return getEffectsIndexMetadata(englishPathname, {
    locale,
  });
}

export default async function LocalizedEffectGroupPage({ params }: LocalizedEffectGroupPageProps) {
  const { groupSlug, locale } = await readerParams(params);
  const initialView = effectIndexViewFromSlug(groupSlug);
  if (!initialView) {
    notFound();
  }
  const englishPathname = effectIndexViewPath(initialView);

  return <EffectsIndexRoute initialView={initialView} pathname={englishPathname} locale={locale} />;
}
