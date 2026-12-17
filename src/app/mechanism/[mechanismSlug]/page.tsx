import { notFound, redirect } from "next/navigation";
import { buildPublicPageMetadata } from "@server/next/publicSite";
import { buildMechanismItemListSchema } from "@server/next/taxonomyItemListSchema";
import {
  loadMechanismRoute,
} from "@server/next/routeLoaders.taxonomy";
import { MechanismDetailPage } from "@/components/pages/MechanismDetailPage";
import { serializeJsonLd } from "@/utils/seo/structuredData";
import { getStaticMechanismParams, renderEditorOnRequest } from "@server/next/staticParams";

export const revalidate = 86400;
export const dynamicParams = true;

export async function generateStaticParams() {
  return await getStaticMechanismParams();
}

type MechanismPageProps = {
  params: Promise<{
    mechanismSlug: string;
  }>;
};

export async function generateMetadata({ params }: MechanismPageProps) {
  await renderEditorOnRequest();
  const { mechanismSlug } = await params;
  const result = await loadMechanismRoute(mechanismSlug);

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

export default async function MechanismPage({ params }: MechanismPageProps) {
  await renderEditorOnRequest();
  const { mechanismSlug } = await params;
  const result = await loadMechanismRoute(mechanismSlug);

  if (result.kind === "redirect") {
    redirect(result.target);
  }

  if (result.kind !== "ok") {
    notFound();
  }

  const itemListJsonLd = serializeJsonLd(
    buildMechanismItemListSchema(result.detail, result.canonicalRoute),
  );

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: itemListJsonLd }}
      />
      <MechanismDetailPage detail={result.detail} drugHrefPrefix="/" categoryHrefPrefix="/category/" />
    </>
  );
}
