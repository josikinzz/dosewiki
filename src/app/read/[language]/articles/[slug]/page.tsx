import { buildSiteUrl, getPublicRoutePath } from "@server/next/publicSite";
import { loadArticleRoute } from "@server/next/routeLoaders.publications";
import { EffectIndexArticlePage } from "@/features/articles/pages/EffectIndexArticlePage";
import { PageTranslationNotice } from "@/features/article/components/MachineTranslationNotice";
import { t } from "@/i18n/server";
import { readerMetadata, readerParams, readerResult, type ReaderProps } from "../../reader";

type Props = ReaderProps<{ slug: string }>;

async function article(params: Props["params"]) {
  const { slug, locale } = await readerParams(params);
  return { locale, result: readerResult(await loadArticleRoute(slug, locale), locale) };
}

export async function generateMetadata({ params }: Props) {
  return readerMetadata((await article(params)).result);
}

export default async function ReaderArticlePage({ params }: Props) {
  const { locale, result } = await article(params);
  const englishUrl = buildSiteUrl(getPublicRoutePath(result.canonicalRoute));

  return (
    <>
      <PageTranslationNotice locale={locale.code} englishUrl={englishUrl} review={result.review} />
      <EffectIndexArticlePage {...result.pageProps} locale={locale.code} t={t} />
    </>
  );
}
