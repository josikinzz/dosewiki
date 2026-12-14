import { buildPublicPageMetadata } from "@server/next/publicSite";
import { loadArticlesIndexRoute } from "@server/next/routeLoaders.publications";
import { ArticlesIndexPage } from "@/features/articles/pages/ArticlesIndexPage";
import { getCopyByKeys, getCopyKeysByPrefix } from "@server/next/copyBlocks";
import { resolveEmptyStateCopy } from "@server/next/emptyStateCopy";
import { readerParams, type ReaderProps } from "../reader";

const ARTICLE_EMPTY_COPY_KEYS = getCopyKeysByPrefix("empty-articles-");

export async function generateMetadata({ params }: ReaderProps) {
  const { locale } = await readerParams(params);
  const result = await loadArticlesIndexRoute(locale);

  return buildPublicPageMetadata({
    ...result.metadata,
    route: result.canonicalRoute,
  });
}

export default async function LocalizedArticlesPage({ params }: ReaderProps) {
  const { locale } = await readerParams(params);
  const result = await loadArticlesIndexRoute(locale);
  const emptyState = result.pageProps.emptyState
    ? resolveEmptyStateCopy(
        await getCopyByKeys(ARTICLE_EMPTY_COPY_KEYS),
        "articles",
        result.pageProps.emptyState,
      )
    : undefined;
  return <ArticlesIndexPage {...result.pageProps} emptyState={emptyState} />;
}
