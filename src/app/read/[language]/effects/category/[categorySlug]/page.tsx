import { t } from "@/i18n/server";
import { getEffectCategoryDefinition } from "@/data/effectCategoryDefinitions";
import { EffectCategoryPage as EffectCategoryDetailPage } from "@/features/effects/pages/EffectCategoryPage";
import { readerParams, readerResult, type ReaderProps } from "../../../reader";
import { buildPublicPageMetadata } from "@server/next/publicSite";
import { loadEffectCategoryRoute } from "@server/next/routeLoaders.taxonomy";
import { getCopyByKeys, getCopyKeysByPrefix } from "@server/next/copyBlocks";
import { getEffectCategoryDescriptions } from "@server/next/effectCategoryCopy";

const EFFECT_CATEGORY_COPY_KEYS = getCopyKeysByPrefix("effects-category-");

type EffectCategoryPageProps = ReaderProps<{ categorySlug: string }>;

export async function generateMetadata({ params }: EffectCategoryPageProps) {
  const { categorySlug, locale } = await readerParams(params);
  const result = readerResult(await loadEffectCategoryRoute(categorySlug, locale), locale);
  return buildPublicPageMetadata({
    ...result.metadata,
    title: t(result.metadata.title),
    description: t(result.metadata.description),
    route: result.canonicalRoute,
  });
}

export default async function EffectCategoryPage({ params }: EffectCategoryPageProps) {
  const { categorySlug, locale } = await readerParams(params);
  const [route, copy] = await Promise.all([
    loadEffectCategoryRoute(categorySlug, locale),
    getCopyByKeys(EFFECT_CATEGORY_COPY_KEYS),
  ]);

  const result = readerResult(route, locale);

  const categoryDefinition = getEffectCategoryDefinition(categorySlug);
  const descriptions = Object.fromEntries(
    Object.entries(getEffectCategoryDescriptions(copy)).map(([slug, description]) => [slug, t(description)]),
  );

  return (
    <EffectCategoryDetailPage
      categorySlug={categorySlug}
      effects={result.detail}
      effectHrefPrefix={locale.pathPrefix + "/effects/"}
      backHref={locale.pathPrefix + "/effects"}
      descriptions={{
        ...descriptions,
        [categorySlug]: descriptions[categorySlug] ?? t(categoryDefinition?.description ?? ""),
      }}
    />
  );
}
