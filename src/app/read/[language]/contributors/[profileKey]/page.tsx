import { ContributorRoutePage } from "@/components/pages/ContributorRoutePage";
import { loadContributorIdentityRoute } from "@server/next/routeLoaders.contributors";
import { readerMetadata, readerParams, readerResult, type ReaderProps } from "../../reader";

type Props = ReaderProps<{ profileKey: string }>;

async function contributor(params: Props["params"]) {
  const { profileKey, locale } = await readerParams(params);
  const result = readerResult(await loadContributorIdentityRoute(profileKey, locale), locale, true);
  return { profileKey, locale, result };
}

export async function generateMetadata({ params }: Props) {
  return readerMetadata((await contributor(params)).result);
}

export default async function ReaderContributorPage({ params }: Props) {
  const { profileKey, locale } = await contributor(params);
  return <ContributorRoutePage profileKey={profileKey} locale={locale} />;
}
