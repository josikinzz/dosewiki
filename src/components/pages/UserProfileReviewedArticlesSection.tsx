"use client";

import { ExpandableList } from "@/components/common/ArticleExpandable";
import { PublicNameChip, PublicPill } from "@/components/common/PublicTokens";
import { PublicSectionHeading } from "@/components/layout/PublicPagePrimitives";
import { icons } from "@/utils/iconNames";
import { substanceIconName } from "@/utils/josieIcons";
import { publicHref } from "@/utils/publicHref";
import type { ContributorReviewedArticle } from "@/types/reviewedArticles";
import { useT } from "@/i18n/client";

const PREVIEW_LIMIT = 24;

interface UserProfileReviewedArticlesSectionProps {
  reviewedArticles: readonly ContributorReviewedArticle[];
  contributorName: string;
}

function ReviewedArticleTags({
  reviewedArticles,
  ariaLabel,
}: {
  reviewedArticles: readonly ContributorReviewedArticle[];
  ariaLabel?: string;
}) {
  return (
    <ul aria-label={ariaLabel} className="flex list-none flex-wrap gap-2">
      {reviewedArticles.map((article) => {
        const icon = substanceIconName(article.slug);
        return (
          <li key={article.slug} className="min-w-0">
            <PublicNameChip
              as="a"
              href={publicHref.substance(article.slug)}
              icon={icon ?? undefined}
              interactive
              className="max-w-full"
            >
              <span className="min-w-0 break-words">{article.title}</span>
            </PublicNameChip>
          </li>
        );
      })}
    </ul>
  );
}

export function UserProfileReviewedArticlesSection({
  reviewedArticles,
  contributorName,
}: UserProfileReviewedArticlesSectionProps) {
  const t = useT();
  if (reviewedArticles.length === 0) {
    return null;
  }

  return (
    <section className="space-y-5">
      <PublicSectionHeading
        icon={icons.shieldCheck}
        title={t("Reviewed articles")}
        titleElement="h2"
        actions={
          <PublicPill tone="neutral" size="sm">
            {reviewedArticles.length}
          </PublicPill>
        }
      />

      <ExpandableList
        ariaLabelBase={t("reviewed articles")}
        items={reviewedArticles}
        collapsedCount={Math.max(reviewedArticles.length - PREVIEW_LIMIT, 0)}
      >
        {({ items }) => (
          <ReviewedArticleTags
            reviewedArticles={items}
            ariaLabel={t("Substance articles {{name}} reviewed", { name: contributorName })}
          />
        )}
      </ExpandableList>
    </section>
  );
}
