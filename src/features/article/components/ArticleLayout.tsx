import { type ReactNode } from "react";
import "@/styles/article-hero.css";
import "@/styles/article-infobox.css";
import "@/styles/substance-disclosures.css";
import "@/styles/article-effects.css";
import "@/styles/article-toc.css";
import "@/styles/article-details.css";
import "@/styles/article-flow.css";
import "@/styles/article-safety.css";
import "@/styles/article-pharmacology.css";
import "@/styles/article-reading.css";
import { cn } from "@/lib/utils";
import { ReadingLayoutToggle } from "@/features/reading-layout/ReadingLayoutToggle";
import { StickyTocLayout } from "@/components/common/StickyTocLayout";
import { buildArticleChemistryPresentation } from "@/data/builders/articleChemistryPresentation";
import type { SubstanceArticle } from "@/schema";
import type { MoleculeAsset, SubstanceContent } from "@/types/content";
import type { TripReport } from "@/types/tripReport";
import type { NormalizedReagentData } from "@/lib/reagentTesting";
import { slugify } from "@/utils/slug";
import {
  SAFETY_BANNER_ICON_SIZE_DEFAULT,
  type WarningBannerPreset,
} from "@/data/substanceWarningBanners";
import { BetaDisclaimer } from "@/components/common/BetaDisclaimer";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";
import { enabledJournalAppIds } from "../journal/journalApps";
import { ArticleReadingFlow, ReadingSection } from "./ArticleReadingFlow.client";
import { EditAction } from "../suggestions/ReaderEdit";
import { HeroSection } from "./sections/HeroSection";
import { HeroSummaryContent } from "./sections/HeroSummaryContent";
import { DosageDurationSection } from "./sections/DosageDurationSection";
import { SubjectiveEffectsSection } from "./sections/SubjectiveEffectsSection";
import { PharmacologySection } from "./sections/PharmacologySection";
import { InteractionsSection } from "./sections/InteractionsSection";
import { ToleranceSection } from "./sections/ToleranceSection";
import { HistoryCultureSection } from "./sections/HistoryCultureSection";
import { HarmPotentialSection } from "./sections/HarmPotentialSection";
import { ReagentSection } from "./sections/ReagentSection";
import { LegalitySection } from "./sections/LegalitySection";
import { CitationsSection } from "./sections/CitationsSection";
import {
  ContributorsSection,
  type ContributorAvatarMap,
} from "./sections/ContributorsSection";
import {
  resolveContributorHref,
  type ContributorDirectory,
} from "@server/contributorDirectory";
import type { ArticleRecentChange } from "@/data/changelog/articleRecentChanges";
import { FeedbackSection } from "./sections/FeedbackSection";
import { TripReportsSection } from "./sections/TripReportsSection";
import { reportMatchesSubstance } from "@/features/reports/domain/tripReportIndex";
import { ReviewStatusBanner } from "./sections/ReviewStatusBanner";
import { SubstanceWarningBanners } from "./sections/SubstanceWarningBanners";
import { ArticleTableOfContents } from "./sections/ArticleTableOfContents";
import type { TranslatorNoteSection } from "@server/translation/translatorNoteTypes";
import ArticleSectionEditor from "../editing/ArticleSectionEditor.editor";
import WarningContextualEditor from "../editing/WarningContextualEditor.editor";

export interface ArticleSecondarySections {
  toc: ReactNode;
  tocStrip: ReactNode;
  tocOrder?: ReactNode;
  reviewStatus: ReactNode;
  contributors: ReactNode;
  subjectiveEffectsAttribution: ReactNode;
}

export interface ArticleLayoutProps {
  readerEdits?: boolean;
  article: SubstanceArticle;
  content?: SubstanceContent;
  moleculeOverrideUrl?: string | null;
  fromSubstanceSlug?: string;
  linkableSubstanceSlugs?: readonly string[];
  linkableCategoryKeys?: readonly string[];
  relatedTripReports?: TripReport[];
  tripReportsSection?: ReactNode;
  hasRelatedTripReports?: boolean;
  replicationShowcaseSection?: ReactNode;
  secondarySections?: ArticleSecondarySections;
  contributorAvatars?: ContributorAvatarMap;
  contributorDirectory?: ContributorDirectory;
  externalReagentData?: NormalizedReagentData | null;
  warningBanners?: WarningBannerPreset[];
  warningBannerNotice?: ReactNode;
  showBetaDisclaimer?: boolean;
  warningBannerIconSize?: number;
  dosageDisclaimer?: string;
  toleranceDisclaimer?: string;
  reviewStatusCopy?: string;
  expertReviewCredit?: string;
  recentChanges?: ArticleRecentChange[];
  translatorNotes?: Partial<Record<TranslatorNoteSection, ReactNode>>;
}

const articleMovementsClassName = "theme-article-groups flex flex-col";
const articleMovementClassName = "theme-article-group flex flex-col";

export function ArticleLayout({
  readerEdits,
  article,
  content,
  moleculeOverrideUrl,
  fromSubstanceSlug,
  linkableSubstanceSlugs,
  linkableCategoryKeys,
  relatedTripReports,
  tripReportsSection,
  hasRelatedTripReports,
  replicationShowcaseSection,
  secondarySections,
  contributorAvatars,
  contributorDirectory,
  externalReagentData,
  warningBanners = [],
  warningBannerNotice,
  showBetaDisclaimer = false,
  warningBannerIconSize = SAFETY_BANNER_ICON_SIZE_DEFAULT,
  dosageDisclaimer,
  toleranceDisclaimer,
  reviewStatusCopy,
  expertReviewCredit,
  recentChanges,
  translatorNotes,
}: ArticleLayoutProps) {
  const directory = contributorDirectory ?? [];
  const creditHrefs = {
    josie: resolveContributorHref("Josie Kins", directory),
    lyrea: resolveContributorHref("Lyrea", directory),
  };
  const subjectiveEffectsAttributionAuthor =
    article.subjective_effects?.attribution?.author;
  const subjectiveEffectsAttributionHref = subjectiveEffectsAttributionAuthor
    ? resolveContributorHref(subjectiveEffectsAttributionAuthor, directory)
    : null;

  const tocHasTripReports =
    hasRelatedTripReports ??
    relatedTripReports?.some((report) =>
      reportMatchesSubstance(report, article),
    ) ??
    false;

  const chemistryPresentation =
    content?.chemistryPresentation ??
    buildArticleChemistryPresentation(article);
  const moleculeAssets: MoleculeAsset[] = moleculeOverrideUrl
    ? [
        {
          filename: `${article.id}.svg`,
          url: moleculeOverrideUrl,
          matchedField: "data-molecule",
          matchedValue: String(article.id),
          resolution: "data-canonical",
        },
      ]
    : (content?.moleculeAssets ?? []);

  const journalAppIds = enabledJournalAppIds(SITE_FLAVOR_CONFIG);

  return (
      <StickyTocLayout
        toc={
          <>
            {secondarySections?.toc ?? (
              <ArticleTableOfContents
                article={article}
                variant="bare"
                substanceSlug={fromSubstanceSlug}
                hasTripReports={tocHasTripReports}
                externalReagentData={externalReagentData}
              />
            )}
            <ReadingLayoutToggle placement="sidebar" />
          </>
        }
        contentClassName="theme-article-content"
        className="theme-toc-strip-scope theme-article-density"
      >
        {secondarySections?.tocStrip ?? (
          <ArticleTableOfContents
            article={article}
            variant="strip"
            substanceSlug={fromSubstanceSlug}
            hasTripReports={tocHasTripReports}
            externalReagentData={externalReagentData}
          />
        )}

        {(showBetaDisclaimer || readerEdits) && (
          <div className="flex items-center justify-end gap-3">
            {showBetaDisclaimer && (
              <div className="min-w-0 flex-1 text-center text-sm italic text-balance">
                <BetaDisclaimer />
              </div>
            )}
            {readerEdits && <div className="hidden md:block"><EditAction /></div>}
          </div>
        )}

        {secondarySections?.reviewStatus ?? (
          <ReviewStatusBanner
            article={article}
            avatarSrc={contributorAvatars?.lyrea}
            profileHref={creditHrefs.lyrea}
            copy={reviewStatusCopy}
          />
        )}

        {warningBannerNotice}
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          {fromSubstanceSlug && (
            <WarningContextualEditor
              slug={fromSubstanceSlug}
              iconSize={warningBannerIconSize}
            />
          )}
          <ArticleSectionEditor
            section="summary"
            missing={!article.summary}
            labeled
          />
          <ArticleSectionEditor section="identification" labeled />
          <ArticleSectionEditor section="classification" labeled />
        </div>

        <div className={articleMovementsClassName}>
          <ArticleReadingFlow
            warnings={
              warningBanners.length > 0 ? (
                <SubstanceWarningBanners
                  banners={warningBanners}
                  iconSize={warningBannerIconSize}
                />
              ) : null
            }
            className={cn(articleMovementClassName, "theme-article-reorder")}
            opening={
              <HeroSection
                article={article}
                chemistryPresentation={chemistryPresentation}
                moleculeAsset={moleculeAssets[0]}
                moleculeAssets={moleculeAssets}
                summaryContent={
                  <HeroSummaryContent
                    article={article}
                    hasMolecule={Boolean(moleculeAssets[0]?.url)}
                  />
                }
                linkableCategoryKeys={linkableCategoryKeys}
                showPreviewBadge={false}
                dosageSection={
                  <ReadingSection section="dosage-duration">
                    <ArticleSectionEditor
                      section="dosage"
                      missing={
                        !article.dosage.routes.length &&
                        !article.duration.routes.length
                      }
                    />
                    <DosageDurationSection
                      article={article}
                      dosageDisclaimer={dosageDisclaimer}
                      journalSlug={fromSubstanceSlug}
                      journalAppIds={journalAppIds}
                    />
                    {translatorNotes?.["dosage-duration"]}
                  </ReadingSection>
                }
              />
            }
          >
            <ReadingSection section="subjective-effects">
              <div className="flex flex-wrap items-center gap-2 empty:hidden">
                <ArticleSectionEditor
                  section="subjective_effects"
                  missing={!article.subjective_effects}
                />
                <ArticleSectionEditor
                  section="comparisons"
                  missing={!article.comparisons?.length}
                  labeled
                />
              </div>
              <SubjectiveEffectsSection
                article={article}
                attributionHref={subjectiveEffectsAttributionHref}
                attributionSection={
                  secondarySections?.subjectiveEffectsAttribution
                }
                replicationShowcaseSection={replicationShowcaseSection}
              />
              {translatorNotes?.["subjective-effects"]}
            </ReadingSection>
            <ReadingSection section="reagent-testing">
              <ArticleSectionEditor
                section="reagent_testing"
                missing={!Object.keys(article.reagent_testing ?? {}).length}
              />
              <ReagentSection
                article={article}
                chemistryPresentation={chemistryPresentation}
                substanceSlug={fromSubstanceSlug}
                externalReagentData={externalReagentData}
              />
              {translatorNotes?.["reagent-testing"]}
            </ReadingSection>
            <ReadingSection section="pharmacology">
              <ArticleSectionEditor section="pharmacology" />
              <PharmacologySection article={article} />
              {translatorNotes?.pharmacology}
            </ReadingSection>
            <ReadingSection section="interactions">
              <ArticleSectionEditor section="interactions" />
              <InteractionsSection
                article={article}
                linkableSubstanceSlugs={linkableSubstanceSlugs}
              />
              {translatorNotes?.interactions}
            </ReadingSection>
            <ReadingSection section="tolerance">
              <ArticleSectionEditor section="tolerance" />
              <ToleranceSection
                article={article}
                disclaimer={toleranceDisclaimer}
              />
              {translatorNotes?.tolerance}
            </ReadingSection>
            <ReadingSection section="harm-potential">
              <ArticleSectionEditor section="harm_potential" />
              <HarmPotentialSection article={article} />
              {translatorNotes?.["harm-potential"]}
            </ReadingSection>
            <ReadingSection section="history-culture">
              <ArticleSectionEditor
                section="history_culture"
                missing={!article.history_culture}
              />
              <HistoryCultureSection article={article} />
              {translatorNotes?.["history-culture"]}
            </ReadingSection>
            <ReadingSection section="trip-reports">
              {tripReportsSection ?? (
                <TripReportsSection
                  reports={relatedTripReports}
                  fromSubstanceSlug={fromSubstanceSlug}
                />
              )}
            </ReadingSection>
            <ReadingSection section="legality">
              <ArticleSectionEditor
                section="legality"
                missing={!Object.keys(article.legality.countries ?? {}).length}
              />
              <LegalitySection article={article} />
              {translatorNotes?.legality}
            </ReadingSection>
          </ArticleReadingFlow>

          <div className={articleMovementClassName}>
            <ReadingSection section="sources">
              <ArticleSectionEditor
                section="references"
                missing={!article.references?.length}
              />
              <CitationsSection article={article} />
            </ReadingSection>
          </div>

          <div className={articleMovementClassName}>
            <ReadingSection>
              {secondarySections?.contributors ?? (
                <ContributorsSection
                  article={article}
                  avatars={contributorAvatars}
                  profileHrefs={creditHrefs}
                  expertReviewCredit={expertReviewCredit}
                  reviewStatusCopy={reviewStatusCopy}
                  recentChanges={recentChanges}
                />
              )}
            </ReadingSection>
            <ReadingSection>
              <FeedbackSection
                substanceTitle={
                  article.title ||
                  article.identification?.common_name ||
                  "this substance"
                }
                substanceSlug={
                  fromSubstanceSlug ??
                  slugify(
                    article.identification?.common_name || article.title || "",
                  )
                }
              />
            </ReadingSection>
          </div>

          <div className="theme-section-order-slot">
            {secondarySections?.tocOrder ?? (
              <ArticleTableOfContents
                article={article}
                variant="order"
                substanceSlug={fromSubstanceSlug}
                hasTripReports={tocHasTripReports}
                externalReagentData={externalReagentData}
              />
            )}
          </div>
        </div>
      </StickyTocLayout>
  );
}
