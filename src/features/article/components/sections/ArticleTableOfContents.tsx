"use client";

import { memo } from "react";
import { useReagentData } from "@/hooks/useReagentData";
import { useT } from "@/i18n/client";
import {
  hasDisplayableReagentData,
  type NormalizedReagentData,
} from "@/lib/reagentTesting";
import type { SubstanceArticle } from "@/schema";
import { slugify } from "@/utils/slug";
import { TableOfContentsSection } from "./TableOfContentsSection";
import { buildArticleTableOfContentsItems } from "./tableOfContentsModel";

interface ArticleTableOfContentsProps {
  article: SubstanceArticle;
  variant?: "panel" | "bare" | "strip" | "order";
  className?: string;
  substanceSlug?: string;
  externalReagentData?: NormalizedReagentData | null;
  hasTripReports?: boolean;
}

export const ArticleTableOfContents = memo(function ArticleTableOfContents({
  article,
  variant,
  className,
  substanceSlug,
  externalReagentData,
  hasTripReports,
}: ArticleTableOfContentsProps) {
  const t = useT();
  const hasStaticReagentEntries = Boolean(
    article.reagent_testing &&
    Object.values(article.reagent_testing).some(
      (value) => value?.trim().length > 0,
    ),
  );
  const hasServerResolvedData = externalReagentData !== undefined;
  const lookupSlug = substanceSlug ?? slugify(article.title);
  const {
    data: clientReagentData,
    isLoading: isLoadingClientData,
    isError: isClientReagentDataUnavailable,
  } = useReagentData(
    hasStaticReagentEntries || hasServerResolvedData ? "" : lookupSlug,
  );
  const reagentData = hasServerResolvedData
    ? externalReagentData
    : clientReagentData;
  const items = buildArticleTableOfContentsItems(article, t, {
    hasExternalReagentData: hasDisplayableReagentData(reagentData),
    isLoadingExternalReagentData: hasServerResolvedData
      ? false
      : isLoadingClientData,
    isExternalReagentDataUnavailable: hasServerResolvedData
      ? false
      : isClientReagentDataUnavailable,
    hasTripReports,
  });

  return (
    <TableOfContentsSection
      items={items}
      variant={variant}
      className={className}
    />
  );
});
