import { CategoryPage as CategoryDetailPage } from "@/components/pages/CategoryPage";
import { readerParams, readerResult, readerMetadata, type ReaderProps } from "../../reader";
import { loadCategoryRoute, loadCategoryMetadataRoute } from "@server/next/routeLoaders.taxonomy";

type Props = ReaderProps<{ categoryKey: string }>;

export async function generateMetadata({ params }: Props) {
  const { categoryKey, locale } = await readerParams(params);
  return readerMetadata(readerResult(await loadCategoryMetadataRoute(categoryKey), locale));
}

export default async function ReaderCategoryPage({ params }: Props) {
  const { categoryKey, locale } = await readerParams(params);
  const result = readerResult(await loadCategoryRoute(categoryKey, locale), locale);

  return (
    <CategoryDetailPage
      detail={result.detail}
      effects={result.effects}
      artistCreditLinks={result.artistCreditLinks}
      drugHrefPrefix={locale.pathPrefix + "/"}
    />
  );
}
