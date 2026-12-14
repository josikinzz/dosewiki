import { ChangesPage } from "@/components/pages/ChangesPage";
import { t } from "@/i18n/server";
import { getPublicContributorDirectory } from "@server/data/publicData";
import {
  getPublicArticleHistory,
  getPublicRecentChanges,
  PUBLIC_CHANGES_PAGE_LIMIT,
} from "@server/data/publicData.changelog";
import { readerParams, type ReaderProps } from "../reader";
import { resolveChangeHistoryTarget, type ChangeHistorySearchParams } from "@server/next/changeHistoryTarget";
import { buildPublicPageMetadata } from "@server/next/publicSite";

type ChangesRouteProps = ReaderProps & {
  searchParams: ChangeHistorySearchParams;
};

export async function generateMetadata({ params, searchParams }: ChangesRouteProps) {
  await readerParams(params);
  const article = await resolveChangeHistoryTarget(searchParams);
  return buildPublicPageMetadata({
    title: article ? t("Changes to {{name}}", { name: article.title }) : t("Recent changes"),
    description: article
      ? t("Every human edit to the {{name}} article, newest first.", { name: article.title })
      : t("Every human edit to a dose.wiki article, newest first."),
    pathname: article ? `/changes?article=${encodeURIComponent(article.slug)}` : "/changes",
  });
}

export default async function ChangesRoute({ params, searchParams }: ChangesRouteProps) {
  await readerParams(params);
  const directory = getPublicContributorDirectory();
  const article = await resolveChangeHistoryTarget(searchParams);
  const changes = await (article
    ? getPublicArticleHistory(article.slug, directory, PUBLIC_CHANGES_PAGE_LIMIT)
    : getPublicRecentChanges(directory));

  return <ChangesPage changes={changes} article={article} />;
}
