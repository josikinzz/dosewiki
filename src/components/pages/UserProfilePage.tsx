import { type ReactNode } from "react";
import { t } from "@/i18n/server";
import {
  ContributorAvatar,
  IconPillLink,
  PublicContentShell,
  PublicSectionHeading,
} from "@/components/layout/PublicPagePrimitives";
import { PublicAttributionSection } from "@/components/layout/PublicContentPrimitives";
import { PublicPill } from "@/components/common/PublicTokens";
import { StateCard } from "@/components/common/StateCard";
import { ContributorWorksCarousel } from "@/features/effects/gallery/ContributorWorksCarousel";
import { icons } from "@/utils/iconNames";
import type { NormalizedUserProfile } from "@/data/userProfiles";
import type { PublicProfileHistoryEntry } from "@server/data/publicData.changelog";
import type { ContributorEffectCredit } from "@/types/effectCredits";
import type { GalleryReplication } from "@/types/replications";
import type { ReportCardModel } from "@/types/tripReport";
import type { ContributorReviewedArticle } from "@/types/reviewedArticles";
import { UserProfileEffectCreditsSection } from "./UserProfileEffectCreditsSection";
import { UserProfileReviewedArticlesSection } from "./UserProfileReviewedArticlesSection";
import {
  UserContributionsSection,
  UserTripReportsSection,
} from "./UserProfileExpandableSections";
import {
  PROFILE_SECTION_ANCHOR_CLASS,
  PROFILE_SECTION_IDS,
  ProfileContributionCounts,
} from "./ProfileContributionCounts";

export interface UserProfileEditorNote {
  content: ReactNode;
  attribution: string;
  avatarUrl: string | null;
  avatarHref: string | null;
}
interface UserProfilePageProps {
  profile: NormalizedUserProfile;
  history: PublicProfileHistoryEntry[];
  tripReports?: ReportCardModel[];
  replications?: readonly GalleryReplication[];
  effectArticles?: readonly ContributorEffectCredit[];
  reviewedArticles?: readonly ContributorReviewedArticle[];
  reportHrefPrefix?: string;
  bioContent?: ReactNode;
  editorNote?: UserProfileEditorNote | null;
  verifiedReplicator?: boolean;
  children?: ReactNode;
  sectionsOnly?: boolean;
  hideBio?: boolean;
  /** Replaces the counts computed from this render's props, e.g. a streamed slot. */
  contributionCounts?: ReactNode;
  showEmptyState?: boolean;
}

export function UserProfilePage({
  profile,
  history,
  tripReports = [],
  replications = [],
  effectArticles = [],
  reviewedArticles = [],
  reportHrefPrefix,
  bioContent,
  editorNote = null,
  verifiedReplicator = false,
  children,
  sectionsOnly = false,
  hideBio = false,
  contributionCounts,
  showEmptyState = true,
}: UserProfilePageProps) {
  const hasLinks = profile.links.length > 0;
  const hasBio = profile.hasCustomBio && !hideBio;
  const hasTripReports = tripReports.length > 0;
  const hasReplications = replications.length > 0;
  const hasEffectArticles = effectArticles.length > 0;
  const hasReviewedArticles = reviewedArticles.length > 0;
  const hasHistory = history.length > 0;
  const hasPublishedWork =
    hasReplications ||
    hasEffectArticles ||
    hasReviewedArticles ||
    hasTripReports ||
    hasHistory;
  const hasProfileSections = hasBio || editorNote !== null || hasPublishedWork;
  const profileHandle = `@${profile.key.toLowerCase()}`;
  const role = t(profile.role?.trim() ?? "");

  const content = (
    <>
      {!sectionsOnly ? (
      <header className="relative flex min-w-0 flex-col items-center gap-5 py-6 text-center sm:gap-6 sm:py-8">
        <ContributorAvatar
          imageUrl={profile.avatarUrl}
          name={profile.displayName || profile.key}
          size="lg"
          lifted
          className="group"
        />

        <div className="flex min-w-0 max-w-full flex-col items-center gap-4">
          <div className="min-w-0 max-w-full">
            <h1 className="theme-accent-heading font-display break-words text-4xl font-bold tracking-tight sm:text-5xl">
              {profile.displayName}
            </h1>
            <p className="theme-text-muted mt-2 min-w-0 max-w-full break-words text-base font-medium [overflow-wrap:anywhere]">
              {role ? (
                <>
                  <span data-testid="contributor-role">{role}</span>
                  <span aria-hidden="true" className="opacity-60">{" · "}</span>
                </>
              ) : null}
              <span data-testid="profile-handle">{profileHandle}</span>
            </p>
            {contributionCounts ?? (
              <ProfileContributionCounts
                name={profile.displayName}
                align="center"
                className="mt-2"
                totals={{
                  tripReports: tripReports.length,
                  effectArticles: effectArticles.length,
                  replications: replications.length,
                  reviewedArticles: reviewedArticles.length,
                  history: history.length,
                }}
              />
            )}
          </div>

          {profile.archival === true ? (
            <PublicPill
              tone="accent"
              icon="lucide:archive"
              data-testid="archival-notice"
              className="max-w-full flex-wrap justify-center gap-x-1.5 rounded-2xl px-4 py-2 text-start"
            >
              <span className="text-[0.8125rem] font-semibold normal-case tracking-normal">
                {t("Archival profile")}
              </span>
              <span className="theme-text-secondary text-[0.8125rem] font-normal normal-case tracking-normal">
                {t("maintained by staff, not created by this person.")}
              </span>
            </PublicPill>
          ) : null}

          {verifiedReplicator ? (
            <PublicPill
              tone="accent"
              icon="lucide:badge-check"
              data-testid="verified-replicator-badge"
            >
              {t("Verified replicator")}
            </PublicPill>
          ) : null}

          {hasLinks && (
            <nav
              aria-label={`${profile.displayName} profile links`}
              className="flex flex-wrap justify-center gap-3"
            >
              {profile.links.map((link) => (
                <IconPillLink
                  key={link.url}
                  href={link.url}
                  label={link.label}
                  icon="lucide:link-2"
                  external
                  className="min-h-11 px-4"
                />
              ))}
            </nav>
          )}
        </div>
      </header>
      ) : null}

      {children ?? (
        <>
          {hasProfileSections ? (
            <div className="mt-6 space-y-10 sm:mt-8 sm:space-y-12">
              {hasBio ? <UserProfileBio>{bioContent}</UserProfileBio> : null}

              {editorNote ? (
                <section className="space-y-5" data-testid="editor-note">
                  <PublicSectionHeading icon="lucide:message-circle" title={t("Editor's note")} />

                  <div className="max-w-[72ch] px-1 sm:px-4">
                    <div className="theme-profile-markdown-quote relative rounded-2xl px-5 py-4 italic sm:px-6">
                      {editorNote.content}
                      <span
                        aria-hidden
                        className="theme-profile-markdown-quote-tail absolute -bottom-[7px] right-24 h-3.5 w-3.5 rotate-45 rounded-br-[2px] border-b border-r"
                      />
                    </div>

                    <PublicAttributionSection
                      className="mt-4 pr-4"
                      avatarSrc={editorNote.avatarUrl}
                      avatarAlt={editorNote.attribution}
                      avatarHref={editorNote.avatarHref ?? undefined}
                    >
                      <span className="theme-accent-heading font-semibold">
                        {editorNote.attribution}
                      </span>
                    </PublicAttributionSection>
                  </div>
                </section>
              ) : null}

              {hasReplications ? (
                <div id={PROFILE_SECTION_IDS.replications} className={PROFILE_SECTION_ANCHOR_CLASS}>
                  <ContributorWorksCarousel
                    works={replications}
                    contributorName={profile.displayName}
                  />
                </div>
              ) : null}

              {hasEffectArticles ? (
                <div id={PROFILE_SECTION_IDS.effectArticles} className={PROFILE_SECTION_ANCHOR_CLASS}>
                  <UserProfileEffectCreditsSection
                    credits={effectArticles}
                    contributorName={profile.displayName}
                  />
                </div>
              ) : null}

              {hasReviewedArticles ? (
                <div id={PROFILE_SECTION_IDS.reviewedArticles} className={PROFILE_SECTION_ANCHOR_CLASS}>
                  <UserProfileReviewedArticlesSection
                    reviewedArticles={reviewedArticles}
                    contributorName={profile.displayName}
                  />
                </div>
              ) : null}

              {hasTripReports ? (
                <div id={PROFILE_SECTION_IDS.tripReports} className={PROFILE_SECTION_ANCHOR_CLASS}>
                  <UserTripReportsSection
                    profileKey={profile.key}
                    tripReports={tripReports}
                    reportOrder={profile.reportOrder}
                    reportHrefPrefix={reportHrefPrefix}
                  />
                </div>
              ) : null}

              {hasHistory ? (
                <div id={PROFILE_SECTION_IDS.history} className={PROFILE_SECTION_ANCHOR_CLASS}>
                  <UserContributionsSection profileKey={profile.key} history={history} />
                </div>
              ) : null}
            </div>
          ) : null}
          {showEmptyState && !hasPublishedWork ? (
            <div className="mt-8 sm:mt-10" data-testid="profile-empty-state">
              <StateCard
                tone="neutral"
                icon={icons.fileSignature}
                title={t("No public contributions are listed for this profile.")}
              />
            </div>
          ) : null}
        </>
      )}
    </>
  );
  return sectionsOnly ? content : (
    <PublicContentShell focusTarget className="pb-24 pt-10 md:pt-14">{content}</PublicContentShell>
  );
}

export function UserProfileBio({ children }: { children: ReactNode }) {
  return (
    <section className="space-y-5">
      <PublicSectionHeading icon="lucide:user" title={t("About")} />
      <div className="relative max-w-[72ch] px-1 sm:px-4 sm:py-1">{children}</div>
    </section>
  );
}
