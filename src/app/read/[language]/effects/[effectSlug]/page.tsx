import { buildSiteUrl, getPublicRoutePath } from "@server/next/publicSite";
import { loadEffectMetadataRoute, loadEffectRoute } from "@server/next/routeLoaders.substances";
import { EffectArticleServer } from "@/app/_components/public-routes/EffectArticleServer";
import { PageTranslationNotice } from "@/features/article/components/MachineTranslationNotice";
import { readerMetadata, readerParams, readerResult, type ReaderProps } from "../../reader";

type Props = ReaderProps<{ effectSlug: string }>;

export async function generateMetadata({ params }: Props) {
  const { effectSlug, locale } = await readerParams(params);
  return readerMetadata(readerResult(await loadEffectMetadataRoute(effectSlug, locale), locale));
}

export default async function ReaderEffectPage({ params }: Props) {
  const { effectSlug, locale } = await readerParams(params);
  const result = readerResult(await loadEffectRoute(effectSlug, locale), locale);
  const { sourceEffect: _source, ...pageProps } = result.pageProps;
  const englishUrl = buildSiteUrl(getPublicRoutePath(result.canonicalRoute));

  return (
    <>
      <PageTranslationNotice locale={locale.code} englishUrl={englishUrl} review={result.review} />
      <EffectArticleServer {...pageProps} effectSlug={effectSlug} />
    </>
  );
}
