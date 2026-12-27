import { memo } from "react";
import type { SubstanceArticle } from "@/schema";
import {
  NAMED_SIBLINGS,
  type ArticleRecentChange,
} from "@/data/changelog/articleRecentChanges";
import { getArticleCitationModel } from "@/lib/citations/referenceModel";
import { publicHref } from "@/utils/publicHref";
import {
  EXPERT_REVIEW_CREDIT_FALLBACK,
  REVIEW_STATUS_BANNER_FALLBACK,
} from "./articleReviewCopy";
import { ContributorsSectionView } from "./articleSectionViews.editor";
import type { RecentChangesProjection } from "./ContributorsSectionView";

export interface ContributorAvatarMap {
  josie?: string | null;
  lyrea?: string | null;
}

interface ContributorsSectionProps {
  article: SubstanceArticle;
  avatars?: ContributorAvatarMap;
  profileHrefs?: { josie?: string | null; lyrea?: string | null };
  expertReviewCredit?: string;
  reviewStatusCopy?: string;
  recentChanges?: ArticleRecentChange[];
}

const DOCS_HOW_HREF = "/docs/how";
const JOSIE_FALLBACK_AVATAR_SRC = "/profile-avatars/josie/avatar.webp";

const summaryDayFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const summaryDateWithYearFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function trimRecentChangeSiblings(
  changes: ArticleRecentChange[],
): ArticleRecentChange[] {
  return changes.map(({ citedReferenceIds: _citedReferenceIds, ...change }) => {
    const siblings = change.articles.filter(
      (touched) => touched.slug !== change.subjectSlug,
    );
    if (siblings.length <= NAMED_SIBLINGS) return change;
    const subject = change.articles.filter(
      (touched) => touched.slug === change.subjectSlug,
    );
    return {
      ...change,
      articles: [...subject, ...siblings.slice(0, NAMED_SIBLINGS)],
      siblingTotal: siblings.length,
    };
  });
}

export function filterRecentChangeCitationNumbers(
  numbersById: ReadonlyMap<string, number>,
  changes: readonly ArticleRecentChange[],
): Record<string, number> {
  const proseDiffChanges = changes.filter(
    (change) => change.kind === "prose" && change.hasDiff,
  );
  if (proseDiffChanges.length === 0) return {};

  // Only narrow when every prose diff summary carries its extracted citation IDs.
  if (proseDiffChanges.some((change) => !Array.isArray(change.citedReferenceIds))) {
    return Object.fromEntries(numbersById);
  }

  const neededIds = new Set<string>();
  for (const change of proseDiffChanges) {
    for (const id of change.citedReferenceIds ?? []) {
      neededIds.add(id);
    }
  }
  if (neededIds.size === 0) return {};

  const filtered: Record<string, number> = {};
  for (const id of neededIds) {
    const number = numbersById.get(id);
    if (number !== undefined) filtered[id] = number;
  }
  return filtered;
}

export function projectRecentChanges(
  article: SubstanceArticle,
  changes: ArticleRecentChange[],
): RecentChangesProjection | undefined {
  const latest = changes[0];
  if (!latest) return undefined;

  const latestDate = new Date(latest.createdAt);
  const dateFormat =
    latestDate.getUTCFullYear() === new Date().getUTCFullYear()
      ? summaryDayFormat
      : summaryDateWithYearFormat;
  const numbers = filterRecentChangeCitationNumbers(
    getArticleCitationModel(article).numbersById,
    changes,
  );
  const slug = latest.subjectSlug;

  return {
    changes: trimRecentChangeSiblings(changes),
    citations: { numbers, hrefBase: "" },
    latestCreatedAt: latest.createdAt,
    latestDateLabel: dateFormat.format(latestDate),
    articleChangesHref: publicHref.changes(slug ?? undefined),
    allChangesHref: publicHref.changes(),
    hasArticleSlug: Boolean(slug),
  };
}

export const ContributorsSection = memo(function ContributorsSection({
  article,
  avatars,
  profileHrefs,
  expertReviewCredit,
  reviewStatusCopy,
  recentChanges = [],
}: ContributorsSectionProps) {
  const expertReviewed =
    ("expert_reviewed" in article && article.expert_reviewed === true) ||
    article.editorial_review?.status === "completed";

  return (
    <ContributorsSectionView
      expertReviewed={expertReviewed}
      josieAvatarSrc={avatars?.josie ?? JOSIE_FALLBACK_AVATAR_SRC}
      lyreaAvatarSrc={avatars?.lyrea}
      josieProfileHref={profileHrefs?.josie}
      lyreaProfileHref={profileHrefs?.lyrea}
      expertReviewCredit={expertReviewCredit ?? EXPERT_REVIEW_CREDIT_FALLBACK}
      reviewStatusCopy={reviewStatusCopy ?? REVIEW_STATUS_BANNER_FALLBACK}
      docsHowHref={DOCS_HOW_HREF}
      recentChanges={projectRecentChanges(article, recentChanges)}
    />
  );
});
