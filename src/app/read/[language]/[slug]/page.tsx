import { buildSiteUrl, getPublicRoutePath } from "@server/next/publicSite";
import { loadSubstanceMetadataRoute, loadSubstanceRoute } from "@server/next/routeLoaders.substances";
import { SubstanceArticlePage } from "@/features/article/pages/SubstanceArticlePage";
import { MachineTranslationNotice } from "@/features/article/components/MachineTranslationNotice";
import { translatorNoteNodes } from "@/features/article/components/TranslatorNote";
import { readerMetadata, readerParams, readerResult, type ReaderProps } from "../reader";

type Props = ReaderProps<{ slug: string }>;

export async function generateMetadata({ params }: Props) {
  const { slug, locale } = await readerParams(params);
  return readerMetadata(readerResult(await loadSubstanceMetadataRoute(slug, locale), locale));
}

export default async function ReaderSubstancePage({ params }: Props) {
  const { slug, locale } = await readerParams(params);
  const result = readerResult(await loadSubstanceRoute(slug, locale), locale);
  const englishUrl = buildSiteUrl(getPublicRoutePath(result.canonicalRoute));

  return (
    <>
      {result.publicRevision && <meta name="dosewiki-public-revision" content={result.publicRevision} />}
      <SubstanceArticlePage
        {...result.pageProps}
        warningBannerNotice={
          <MachineTranslationNotice locale={locale.code} englishUrl={englishUrl} review={result.review} />
        }
        translatorNotes={translatorNoteNodes(locale.code, result.translatorNotes)}
      />
    </>
  );
}
