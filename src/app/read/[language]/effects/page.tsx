import { readerParams, type ReaderProps } from "../reader";
import { EFFECT_INDEX_DEFAULT_VIEW, effectIndexViewPath } from "@/utils/indexViewRoutes";
import { EffectsIndexRoute, getEffectsIndexMetadata } from "@/app/effects/_components/EffectsIndexRoute";

const ENGLISH_PATHNAME = effectIndexViewPath(EFFECT_INDEX_DEFAULT_VIEW);

export async function generateMetadata({ params }: ReaderProps) {
  const { locale } = await readerParams(params);
  return getEffectsIndexMetadata(ENGLISH_PATHNAME, {
    locale,
  });
}

export default async function LocalizedEffectsPage({ params }: ReaderProps) {
  const { locale } = await readerParams(params);

  return (
    <EffectsIndexRoute initialView={EFFECT_INDEX_DEFAULT_VIEW} pathname={ENGLISH_PATHNAME} locale={locale} />
  );
}
