import { notFound, redirect } from "next/navigation";
import { buildPublicPageMetadata } from "@server/next/publicSite";
import { buildCategoryItemListSchema } from "@server/next/taxonomyItemListSchema";
import {
  loadCategoryRoute,
  loadCategoryMetadataRoute,
} from "@server/next/routeLoaders.taxonomy";
import { CategoryPage as CategoryDetailPage } from "@/components/pages/CategoryPage";
import { substanceGroupName } from "@/data/config/substanceGroups";
import { serializeJsonLd } from "@/utils/seo/structuredData";
import { getStaticCategoryParams, renderEditorOnRequest } from "@server/next/staticParams";
import { categoryBreadcrumbJsonLd } from "@server/next/jsonLd";

export const revalidate = 86400;
export const dynamicParams = true;

export async function generateStaticParams() {
  return await getStaticCategoryParams();
}

type CategoryPageProps = {
  params: Promise<{
    categoryKey: string;
  }>;
};

export async function generateMetadata({ params }: CategoryPageProps) {
  await renderEditorOnRequest();
  const { categoryKey } = await params;
  const result = await loadCategoryMetadataRoute(categoryKey);

  if (result.kind === "redirect") {
    redirect(result.target);
  }
  if (result.kind === "not-found") {
    notFound();
  }

  return buildPublicPageMetadata({
    ...result.metadata,
    route: result.canonicalRoute,
  });
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  await renderEditorOnRequest();
  const { categoryKey } = await params;
  const result = await loadCategoryRoute(categoryKey);

  if (result.kind === "redirect") {
    redirect(result.target);
  }

  if (result.kind !== "ok") {
    notFound();
  }

  const itemListJsonLd = serializeJsonLd(
    buildCategoryItemListSchema(result.detail, result.canonicalRoute),
  );

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: itemListJsonLd }}
      />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: categoryBreadcrumbJsonLd(substanceGroupName(result.detail.definition.name), result.detail.definition.key) }} />
      <CategoryDetailPage
        detail={result.detail}
        effects={result.effects}
        artistCreditLinks={result.artistCreditLinks}
        drugHrefPrefix="/"
      />
    </>
  );
}
