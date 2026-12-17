import { memo } from "react";
import { CITE_TOKEN_PATTERN } from "@/lib/citations/citationTokens";
import { getArticleCitationModel } from "@/lib/citations/referenceModel";
import {
  projectSubstanceCitations,
  type CitationProjectionGroup,
} from "@/lib/citationProjection";
import type { SubstanceArticle } from "@/schema";
import { CitationsSectionView } from "./CitationsSectionView.client";

interface CitationsSectionProps {
  article: SubstanceArticle;
}

/** Uses per reference id. The client derives each return link from the count. */
function countArticleReferenceUses(article: SubstanceArticle) {
  const uses: Record<string, number> = {};

  const addUse = (referenceId: string) => {
    if (!referenceId.trim()) return;
    uses[referenceId] = (uses[referenceId] ?? 0) + 1;
  };

  const visit = (value: unknown, seen: WeakSet<object>) => {
    if (typeof value === "string") {
      for (const match of value.matchAll(CITE_TOKEN_PATTERN)) addUse(match[1]);
      return;
    }
    if (!value || typeof value !== "object" || seen.has(value)) return;
    seen.add(value);

    if (Array.isArray(value)) {
      for (const item of value) visit(item, seen);
      return;
    }

    for (const [key, child] of Object.entries(value)) {
      if (
        key === "references" ||
        key === "citations" ||
        key === "source_citations" ||
        key === "editorial_review"
      )
        continue;
      if (key === "reference_ids" && Array.isArray(child)) {
        child.forEach((referenceId) => {
          if (typeof referenceId === "string") addUse(referenceId);
        });
      } else {
        visit(child, seen);
      }
    }
  };

  visit(article, new WeakSet());
  return uses;
}

export const CitationsSection = memo(function CitationsSection({
  article,
}: CitationsSectionProps) {
  const projection = projectSubstanceCitations({
    article,
    numbering: getArticleCitationModel(article),
    references: article.references,
    sourceCitations: article.source_citations,
    citations: article.citations,
  });

  if (projection.isEmpty) return null;

  // Only the item lists cross into the client view.
  const group = ({ role, title, items }: CitationProjectionGroup) => ({
    role,
    title,
    items,
  });
  return (
    <CitationsSectionView
      references={group(projection.references)}
      primarySources={group(projection.primarySources)}
      furtherReading={group(projection.furtherReading)}
      initialUseCounts={countArticleReferenceUses(article)}
    />
  );
});
