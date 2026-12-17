import { buildSiteUrl, getPublicRoutePath } from "@server/next/publicSite";
import { loadReplicationRoute } from "@server/next/routeLoaders.replications";
import { ReplicationDetailPage } from "@/features/effects/pages/ReplicationDetailPage";
import { PageTranslationNotice } from "@/features/article/components/MachineTranslationNotice";
import { readerMetadata, readerParams, readerResult, type ReaderProps } from "../../reader";

type Props = ReaderProps<{ slug: string }>;

async function replication(params: Props["params"]) {
  const { slug, locale } = await readerParams(params);
  return { locale, result: readerResult(await loadReplicationRoute(slug, locale), locale, true) };
}

export async function generateMetadata({ params }: Props) {
  return readerMetadata((await replication(params)).result);
}

export default async function ReaderReplicationPage({ params }: Props) {
  const { locale, result } = await replication(params);
  const englishUrl = buildSiteUrl(getPublicRoutePath(result.canonicalRoute));

  return (
    <>
      <PageTranslationNotice locale={locale.code} englishUrl={englishUrl} review={result.review} />
      <ReplicationDetailPage {...result.pageProps} />
    </>
  );
}
