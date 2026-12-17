import { notFound } from "next/navigation";
import { buildPublicPageMetadata, getPublicRoutePath } from "@server/next/publicSite";
import { englishPageAlternates } from "@server/next/translatedPageIndexing";
import { loadArticleRoute } from "@server/next/routeLoaders.publications";
import { EffectIndexArticlePage } from "@/features/articles/pages/EffectIndexArticlePage";
import { EditorLauncherTarget } from "@/features/editor-launcher/EditorLauncherTarget";
import WritingContextualEditor from "@/features/dev/tools/writing/WritingContextualEditor.editor";
import { t } from "@/i18n/server";
import { getStaticArticleParams, renderEditorOnRequest } from "@server/next/staticParams";
import { articlePageJsonLd } from "@server/next/jsonLd";

export const revalidate = 86400;
export const dynamicParams = true;

export async function generateStaticParams() {
  return await getStaticArticleParams();
}

type ArticlePageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export async function generateMetadata({ params }: ArticlePageProps) {
  await renderEditorOnRequest();
  const { slug } = await params;
  const result = await loadArticleRoute(slug);

  if (result.kind === "not-found") {
    notFound();
  }

  return buildPublicPageMetadata({
    ...result.metadata,
    route: result.canonicalRoute,
    languages: await englishPageAlternates("library", slug, getPublicRoutePath(result.canonicalRoute)),
  });
}


export default async function ArticlePage({ params }: ArticlePageProps) {
  await renderEditorOnRequest();
  const { slug } = await params;
  const result = await loadArticleRoute(slug);

  if (result.kind === "not-found") {
    notFound();
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: articlePageJsonLd(result.pageProps.article) }} />
      <EditorLauncherTarget
        target={{
          kind: "writing",
          slug: result.pageProps.article.slug,
          name: result.pageProps.article.title,
          writingKind: "article",
        }}
      />
      <WritingContextualEditor slug={result.pageProps.article.slug} writingKind="article" bylineAuthors={result.pageProps.bylineAuthors} />
      <EffectIndexArticlePage {...result.pageProps} t={t} />
    </>
  );
}
