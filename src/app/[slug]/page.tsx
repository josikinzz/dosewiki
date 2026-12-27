import { notFound, redirect } from "next/navigation";
import { buildPublicPageMetadata } from "@server/next/publicSite";
import { loadSubstanceMetadataRoute, loadSubstanceRoute } from "@server/next/routeLoaders.substances";
import { settleBeforeMetadata, settleBeforeRender } from "@server/next/settleBeforeRender";
import { getStaticSubstanceParams, renderEditorOnRequest } from "@server/next/staticParams";
import { englishPageAlternates } from "@server/next/translatedPageIndexing";
import { getSubstanceShowcaseWorks } from "@server/replications/showcaseCollections";
import { SubstanceArticlePage } from "@/features/article/pages/SubstanceArticlePage";
import { buildSiteUrl, getPublicRoutePath } from "@server/next/publicSite";
import { buildSubstanceSchema } from "@/utils/seo/structuredData";
import { serializeJsonLdNode, substanceBreadcrumbJsonLd } from "@server/next/jsonLd";
import { isEffectIndex } from "@/config/siteFlavor";
import {
  SUBSTANCE_SOCIAL_CARD_SIZE,
  substanceSocialCardUrl,
} from "@/data/mappings/substanceSocialCardUrl";

export const revalidate = 86400;
export const dynamicParams = true;

export async function generateStaticParams() {
  return await getStaticSubstanceParams("en");
}

type SubstancePageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export async function generateMetadata({ params }: SubstancePageProps) {
  await renderEditorOnRequest();
  const { slug } = await params;
  const speculativePath = getPublicRoutePath({ family: "substance", params: { slug } });
  const speculativeLanguages = englishPageAlternates("article", slug, speculativePath);
  const result = await loadSubstanceMetadataRoute(slug);

  if (result.kind === "not-found") {
    notFound();
  }

  const socialCardPath =
    result.kind === "ok" && !isEffectIndex() ? substanceSocialCardUrl(slug) : null;

  const canonicalPath = getPublicRoutePath(result.canonicalRoute);
  const languages = result.kind === "ok"
    ? await (canonicalPath === speculativePath ? speculativeLanguages : englishPageAlternates("article", slug, canonicalPath))
    : undefined;

  await settleBeforeMetadata();
  return buildPublicPageMetadata({
    ...result.metadata,
    route: result.canonicalRoute,
    languages,
    socialImage: socialCardPath
      ? {
          path: socialCardPath,
          width: SUBSTANCE_SOCIAL_CARD_SIZE,
          height: SUBSTANCE_SOCIAL_CARD_SIZE,
          alt: `${result.metadata.title} substance guide`,
        }
      : undefined,
  });
}

export default async function SubstancePage({ params }: SubstancePageProps) {
  await renderEditorOnRequest();
  const { slug } = await params;
  const result = await loadSubstanceRoute(slug);

  if (result.kind === "redirect") {
    redirect(result.target);
  }

  if (result.kind === "not-found") {
    notFound();
  }

  const canonicalUrl = buildSiteUrl(getPublicRoutePath(result.canonicalRoute));
  const article = buildSubstanceSchema(result.pageProps.article, canonicalUrl);
  const jsonLd = serializeJsonLdNode([article, substanceBreadcrumbJsonLd(article.name, slug)]);

  await settleBeforeRender([
    ...result.sectionReads,
    getSubstanceShowcaseWorks(slug, "en"),
    englishPageAlternates("article", slug, getPublicRoutePath(result.canonicalRoute)),
  ]);

  return (
    <>
      {result.publicRevision && (
        <meta name="dosewiki-public-revision" content={result.publicRevision} />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd }}
      />
      <SubstanceArticlePage {...result.pageProps} />
    </>
  );
}
