import { memo } from "react";
import {
  buildArticleChemistryPresentation,
  type ArticleChemistryPresentation,
} from "@/data/builders/articleChemistryPresentation";
import {
  reagentDataToDisplayEntries,
  staticReagentRecordsToDisplayEntries,
  type NormalizedReagentData,
} from "@/lib/reagentTesting";
import type { SubstanceArticle } from "@/schema";
import { slugify } from "@/utils/slug";
import {
  ReagentSectionFallback,
  ReagentSectionView,
} from "./ReagentSectionView.client";

interface ReagentSectionProps {
  article: SubstanceArticle;
  chemistryPresentation?: ArticleChemistryPresentation;
  substanceSlug?: string;
  externalReagentData?: NormalizedReagentData | null;
}

export const ReagentSection = memo(function ReagentSection({
  article,
  chemistryPresentation: providedChemistryPresentation,
  substanceSlug,
  externalReagentData,
}: ReagentSectionProps) {
  const chemistryPresentation =
    providedChemistryPresentation ?? buildArticleChemistryPresentation(article);
  const reagentTesting = chemistryPresentation.reagentTesting;
  const staticEntries = reagentTesting.hasStaticData
    ? staticReagentRecordsToDisplayEntries(reagentTesting.staticEntries)
    : [];

  if (externalReagentData === undefined) {
    const lookupIdentifier = reagentTesting.shouldFetchApiData
      ? (substanceSlug ?? slugify(article.title))
      : "";
    return (
      <ReagentSectionFallback
        lookupIdentifier={lookupIdentifier}
        staticEntries={staticEntries}
      />
    );
  }

  const entries = reagentTesting.hasStaticData
    ? staticEntries
    : reagentDataToDisplayEntries(externalReagentData);
  return <ReagentSectionView entries={entries} />;
});
