import { getPublicSubstanceBySlug } from "@server/data/publicData";
import { buildPublicPageMetadata } from "@server/next/publicSite";
import {
  getPublicFeedbackEntries,
  getPublicFeedbackForSubstance,
} from "@/data/feedback/publicFeedbackLog";
import { PublicFeedbackPage } from "@/features/public-feedback/PublicFeedbackPage";

export const dynamic = "force-dynamic";

type FeedbackRouteProps = {
  searchParams: Promise<{ article?: string | string[] }>;
};

async function resolveArticleFilter(
  searchParams: FeedbackRouteProps["searchParams"],
): Promise<{ slug: string; title: string } | null> {
  const params = await searchParams;
  const raw = Array.isArray(params.article) ? params.article[0] : params.article;
  const slug = raw?.trim().toLowerCase();
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) return null;

  const entries = getPublicFeedbackForSubstance(slug);
  if (entries[0]?.substanceTitle) {
    return { slug, title: entries[0].substanceTitle };
  }

  const record = await getPublicSubstanceBySlug(slug).catch(() => null);
  if (record?.title) {
    return { slug: record.slug ?? slug, title: record.title };
  }

  return null;
}

export async function generateMetadata({ searchParams }: FeedbackRouteProps) {
  const article = await resolveArticleFilter(searchParams);
  return buildPublicPageMetadata({
    title: article
      ? `Reader feedback for ${article.title}`
      : "Reader feedback log",
    description: article
      ? `Anonymized reader feedback on ${article.title} and what editors changed.`
      : "Anonymized summaries of reader feedback on dose.wiki and what editors did about each item.",
    pathname: article
      ? `/feedback?article=${encodeURIComponent(article.slug)}`
      : "/feedback",
    noIndex: article !== null,
  });
}

export default async function FeedbackLogRoute({
  searchParams,
}: FeedbackRouteProps) {
  const article = await resolveArticleFilter(searchParams);
  const entries = article
    ? getPublicFeedbackForSubstance(article.slug)
    : getPublicFeedbackEntries();

  return <PublicFeedbackPage entries={entries} article={article} />;
}
