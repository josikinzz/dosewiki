import { memo, type ReactNode } from "react";
import { SmartLink } from "@/components/common/SmartLink";

import { DoseWikiLogo } from "../common/DoseWikiLogo";
import { SITE_FLAVOR_CONFIG, isEffectIndex } from "@/config/siteFlavor";
import { Icon } from "../common/Icon";
import { SiteLicenceNotice } from "../common/SiteLicenceNotice";
import { SiteSupporter } from "../common/SiteSupporter";
import { SiteVersionBadge } from "../common/SiteVersionBadge";
import { SiteWordmark } from "../common/SiteWordmark";
import { InteractiveContentCard } from "@/components/ui/surface";
import {
  PublicTableOfContents,
  type PublicTableOfContentsItem,
} from "@/components/common/PublicTableOfContents";
import { PublicTocStrip } from "@/components/common/PublicTocStrip";
import { StickyTocLayout } from "@/components/common/StickyTocLayout";
import {
  ContributorCard,
  IconPillLink,
  PublicSectionHeading,
} from "@/components/layout/PublicPagePrimitives";
import { Button } from "@/components/ui/button";
import type { NormalizedUserProfile } from "../../data/userProfiles";
import {
  CONTRIBUTOR_ROSTER_ORDER_NOTE,
  CURATED_FOUNDERS_SECTION_TITLE,
  EFFECT_INDEX_FOUNDER_ROLE_FALLBACK,
  formatContributorRosterSubtitle,
  type ContributorRoster,
  type ContributorRosterEntry,
} from "../../data/contributorRoster";
import type { AboutPreviewSnapshot } from "./aboutArchiveSnapshot";
import { cn } from "@/lib/utils";
import { t } from "@/i18n/server";
import { msg } from "@/i18n/messages";
import { publicHref } from "@/utils/publicHref";
import { AboutArchivePreview, type AboutDownloads } from "./AboutArchivePreview";
import {
  AboutCommunitySection,
  GROUP_LABEL_CLASSNAME,
} from "./AboutCommunitySection";

const DEFAULT_TAGLINE = SITE_FLAVOR_CONFIG.description;
const ABOUT_CONFIG = SITE_FLAVOR_CONFIG.about;

const DOC_GRID_COLUMNS =
  ABOUT_CONFIG.docLinks.length % 2 === 0 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3";

const FOUNDER_GROUP_LABEL = msg("Founder");

const STAFF_GROUP_LABEL = msg("Staff");

const CONTRIBUTORS_GROUP_LABEL = msg("Contributors");

const FOUNDERS_ONLY_SECTION_TITLE = msg("Founders");

// Leaves the strip-aware offset in utilities-theme.css in charge below 1200px.
const SECTION_SCROLL_CLASS = "scroll-mt-[calc(var(--theme-header-height,4.25rem)_+_1.5rem)]";

export function resolveAboutPeopleTitle({
  contributorsSectionTitle,
  founderCount,
  roster,
  hasTranslationCredits,
}: {
  contributorsSectionTitle: string;
  founderCount: number;
  roster: ContributorRoster | null;
  hasTranslationCredits: boolean;
}): string {
  if (hasTranslationCredits) return contributorsSectionTitle;
  if (roster) {
    const hasOthers = roster.staff.length > 0 || roster.contributors.length > 0;
    return !hasOthers && roster.founder ? FOUNDER_GROUP_LABEL : contributorsSectionTitle;
  }
  return founderCount > 0 ? FOUNDERS_ONLY_SECTION_TITLE : contributorsSectionTitle;
}

function rosterCardHref(entry: ContributorRosterEntry): string {
  return publicHref.contributor(entry.profile.key);
}

function ContributorRosterPanel({ roster }: { roster: ContributorRoster }) {
  const { founder, staff, contributors } = roster;

  return (
    <div className="space-y-8">
      <p className="theme-text-faint text-sm leading-6">{t(CONTRIBUTOR_ROSTER_ORDER_NOTE)}</p>

      {founder ? (
        <div className="space-y-3">
          <p className={GROUP_LABEL_CLASSNAME}>{t(FOUNDER_GROUP_LABEL)}</p>
          <ContributorCard
            contributor={{
              ...founder.profile,
              subtitle: formatContributorRosterSubtitle(founder, {
                roleFallback: t(EFFECT_INDEX_FOUNDER_ROLE_FALLBACK),
              }),
            }}
            href={rosterCardHref(founder)}
            className="sm:max-w-lg"
          />
        </div>
      ) : null}

      {staff.length > 0 ? (
        <div className="space-y-3">
          <p className={GROUP_LABEL_CLASSNAME}>{t(STAFF_GROUP_LABEL)}</p>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {staff.map((entry) => (
              <li key={entry.profile.key}>
                <ContributorCard
                  contributor={{
                    ...entry.profile,
                    subtitle: formatContributorRosterSubtitle(entry),
                  }}
                  href={rosterCardHref(entry)}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {contributors.length > 0 ? (
        <div className="space-y-3">
          <p className={GROUP_LABEL_CLASSNAME}>
            {t(CONTRIBUTORS_GROUP_LABEL)} · {contributors.length}
          </p>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {contributors.map((entry) => (
              <li key={entry.profile.key}>
                <ContributorCard
                  contributor={{
                    ...entry.profile,
                    subtitle: formatContributorRosterSubtitle(entry),
                  }}
                  href={rosterCardHref(entry)}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

interface AboutPageProps {
  founderProfiles: NormalizedUserProfile[];
  contributorRoster?: ContributorRoster | null;
  contributorsSectionTitle?: string;
  previewSnapshots: AboutPreviewSnapshot[];
  missionContent?: ReactNode;
  sourcesContent?: ReactNode;
  historyContent?: ReactNode;
  translationCreditsContent?: ReactNode;
  reuseContent?: ReactNode;
  communityIntro?: ReactNode;
  collaborationsContent?: ReactNode;
  docBlurbs?: string[];
  docCopyControl?: ReactNode;
  subtitle?: string;
  subtitleControl?: ReactNode;
  downloads: AboutDownloads;
}

export const AboutPage = memo(function AboutPage({
  founderProfiles,
  contributorRoster = null,
  contributorsSectionTitle = CURATED_FOUNDERS_SECTION_TITLE,
  previewSnapshots,
  missionContent,
  sourcesContent,
  historyContent,
  translationCreditsContent,
  reuseContent,
  communityIntro,
  collaborationsContent,
  docBlurbs,
  docCopyControl,
  subtitle,
  subtitleControl,
  downloads,
}: AboutPageProps) {
  const founders = founderProfiles;
  const effectIndex = isEffectIndex();
  const introductionTitle = effectIndex ? t("Mission") : t("Introduction");
  const downloadsTitle = effectIndex ? t("Downloads") : t("Downloads & reuse");
  const showSources = !effectIndex && Boolean(sourcesContent);
  const showCollaborations = ABOUT_CONFIG.showCollaborations && Boolean(collaborationsContent);
  const hasRosterEntries =
    contributorRoster !== null &&
    (contributorRoster.founder !== null ||
      contributorRoster.staff.length > 0 ||
      contributorRoster.contributors.length > 0);

  const peopleTitle = t(resolveAboutPeopleTitle({
    contributorsSectionTitle,
    founderCount: founders.length,
    roster: hasRosterEntries ? contributorRoster : null,
    hasTranslationCredits: Boolean(translationCreditsContent),
  }));

  const contributorsSection = (
    <section id="contributors" className={`${SECTION_SCROLL_CLASS} space-y-6`}>
      <PublicSectionHeading icon="lucide:users" title={peopleTitle} />

      {!effectIndex && historyContent ? (
        <div className="space-y-4">
          <h3 className="theme-text-primary text-lg font-semibold">{t("Project history")}</h3>
          {historyContent}
        </div>
      ) : null}

      {hasRosterEntries && contributorRoster ? (
        <ContributorRosterPanel roster={contributorRoster} />
      ) : founders.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2">
          {founders.map((profile) => (
            <li key={profile.key}>
              <ContributorCard
                contributor={{ ...profile, subtitle: profile.role ? t(profile.role) : undefined }}
                href={publicHref.contributor(profile.key)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <div className="p-8 text-center">
          <p className="theme-text-faint text-sm">
            {t("Contributor profiles are on their way. Check back soon.")}
          </p>
        </div>
      )}

      {translationCreditsContent}

      <div className="flex justify-center pt-2">
        <SiteSupporter align="center" markHeightRem={2.25} />
      </div>
    </section>
  );
  const contributorsTocItem: PublicTableOfContentsItem = {
    id: "contributors",
    label: peopleTitle,
    icon: "lucide:users",
  };

  const tocItems: PublicTableOfContentsItem[] = [
    { id: "mission", label: introductionTitle, icon: "lucide:compass" },
    ...(showSources
      ? [{
          id: "sources",
          label: t("Sources and review"),
          icon: "lucide:book-open",
        } satisfies PublicTableOfContentsItem]
      : []),
    ...(!effectIndex ? [contributorsTocItem] : []),
    { id: "docs", label: t(ABOUT_CONFIG.docsTitle), icon: "lucide:book-open" },
    ...(ABOUT_CONFIG.showOpenData
      ? [{ id: "data", label: downloadsTitle, icon: "lucide:download" } satisfies PublicTableOfContentsItem]
      : []),
    ...(effectIndex ? [contributorsTocItem] : []),
    ...(showCollaborations
      ? [
          {
            id: "collaborations",
            label: t("Official collaborations"),
            icon: "lucide:badge-check",
          } satisfies PublicTableOfContentsItem,
        ]
      : []),
    ...(ABOUT_CONFIG.showCommunity
      ? [
          {
            id: "community",
            label: t("Partners & Community"),
            icon: "lucide:handshake",
          } satisfies PublicTableOfContentsItem,
        ]
      : []),
    ...(ABOUT_CONFIG.contact
      ? [
          {
            id: "contact",
            label: t("Contact & Feedback"),
            icon: "lucide:mail",
          } satisfies PublicTableOfContentsItem,
        ]
      : []),
  ];

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="theme-page-shell min-h-screen pb-24 focus:outline-none"
    >
      <StickyTocLayout
        toc={<PublicTableOfContents items={tocItems} variant="bare" />}
        maxWidthClass="max-w-4xl"
        className="theme-toc-strip-scope"
        contentClassName="gap-12"
      >
        <PublicTocStrip items={tocItems} />

        <div className="relative flex flex-col gap-6 pt-6 sm:pt-8">
          <div className="relative flex flex-col gap-6">
            <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:flex-wrap sm:justify-start sm:gap-6 sm:text-start">
              <span className="theme-home-logo-frame inline-flex shrink-0 items-center justify-center">
                <DoseWikiLogo
                  alt={SITE_FLAVOR_CONFIG.logo.heroAlt}
                  width={96}
                  height={96}
                  className="theme-home-logo h-28 w-28 sm:h-24 sm:w-24"
                  draggable={false}
                />
              </span>
              <div className="min-w-0 max-w-full">
                <h1 className="theme-text-primary font-display flex flex-wrap items-start justify-center gap-x-[0.3em] gap-y-1 text-[2.5rem] font-bold leading-tight tracking-tight sm:justify-start sm:text-[3.2rem]">
                  <span className="min-w-0 break-words">
                    {t("About")} <SiteWordmark />
                  </span>
                  <span data-about-version-badge className="mt-[0.35em] inline-flex shrink-0 whitespace-nowrap">
                    <SiteVersionBadge variant="hero" />
                  </span>
                </h1>
                <p className="theme-text-faint mt-2 text-lg font-medium">
                  {subtitle?.trim() || DEFAULT_TAGLINE}
                </p>
                {subtitleControl}
              </div>
            </div>
          </div>
        </div>

        <section id="mission" className={SECTION_SCROLL_CLASS}>
          <h2 className="sr-only">{introductionTitle}</h2>

          <div>{missionContent}</div>

        </section>

        {showSources ? (
          <section id="sources" className={`${SECTION_SCROLL_CLASS} space-y-6`}>
            <PublicSectionHeading icon="lucide:book-open" title={t("Sources and review")} />
            {sourcesContent}
          </section>
        ) : null}

        {!effectIndex ? contributorsSection : null}

        <section id="docs" className={`${SECTION_SCROLL_CLASS} space-y-6`}>
          <PublicSectionHeading icon="lucide:book-open" title={t(ABOUT_CONFIG.docsTitle)} />

          {ABOUT_CONFIG.showOpenData ? null : (reuseContent ?? (
            <SiteLicenceNotice className="theme-text-faint text-sm leading-6" notice={ABOUT_CONFIG.reuseNotice} />
          ))}

          <ul className={cn("grid gap-4", DOC_GRID_COLUMNS)}>
            {ABOUT_CONFIG.docLinks.map((doc, index) => (
              <li key={doc.href}>
                <InteractiveContentCard
                  asChild
                  padding="md"
                  className="group flex h-full flex-col gap-2"
                >
                  <SmartLink href={doc.href} scroll={false}>
                    <span className="theme-accent-heading flex items-center gap-2 font-medium">
                      <Icon icon={doc.icon} size={20} />
                      {t(doc.title)}
                    </span>
                    <span className="theme-text-faint text-sm leading-6">{t(docBlurbs?.[index] ?? doc.description)}</span>
                  </SmartLink>
                </InteractiveContentCard>
              </li>
            ))}
          </ul>
          {docCopyControl}
        </section>

        {ABOUT_CONFIG.showOpenData ? (
          <section id="data" className={`${SECTION_SCROLL_CLASS} space-y-6`}>
            <PublicSectionHeading icon="lucide:download" title={downloadsTitle} />

            <p data-about-reuse-summary className="theme-text-secondary max-w-[65ch] text-sm leading-6">
              {t("Downloads include third-party material with separate terms.")}{" "}
              <SmartLink href={ABOUT_CONFIG.reuseNotice.linkHref} className="theme-accent-heading font-semibold underline underline-offset-2">
                {t("License & reuse")}
              </SmartLink>
            </p>

            <AboutArchivePreview
              previewSnapshots={previewSnapshots}
              downloads={downloads}
            />

            <div className="max-w-[65ch]">
              {reuseContent ?? <SiteLicenceNotice className="theme-text-faint text-sm leading-6" notice={ABOUT_CONFIG.reuseNotice} />}
            </div>
          </section>
        ) : null}

        {effectIndex ? contributorsSection : null}

        {showCollaborations ? (
          <section id="collaborations" className={`${SECTION_SCROLL_CLASS} space-y-4`}>
            <PublicSectionHeading icon="lucide:badge-check" title={t("Official collaborations")} />
            {collaborationsContent}
          </section>
        ) : null}

        {ABOUT_CONFIG.showCommunity ? (
          <section id="community" className={`${SECTION_SCROLL_CLASS} space-y-6`}>
            <PublicSectionHeading icon="lucide:handshake" title={t("Partners & Community")} />
            {communityIntro}
            <AboutCommunitySection />
          </section>
        ) : null}

        {ABOUT_CONFIG.contact ? (
          <section id="contact" className={`${SECTION_SCROLL_CLASS} space-y-6`}>
            <PublicSectionHeading icon="lucide:mail" title={t("Contact & Feedback")} />

            <p className="theme-text-secondary max-w-[65ch] text-sm leading-6">
              {t(
                "Found an issue with one of our articles? You can suggest changes using the box on any article, or with our feedback form. We review these regularly, and will incorporate suggestions into articles and future dataset releases.",
              )}
            </p>

            <p className="theme-text-secondary max-w-[65ch] text-sm leading-6">
              {t(
                "To reach dose.wiki with questions, legal, media, takedown requests, collaboration, or any other needs, please use the form or write to {{email}}.",
                { email: "contact@dose.wiki" },
              )}
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <IconPillLink
                icon="lucide:mail"
                label={ABOUT_CONFIG.contact.email}
                href={`mailto:${ABOUT_CONFIG.contact.email}`}
              />
              <Button asChild variant="secondary" shape="pill" size="pill">
                <SmartLink href={ABOUT_CONFIG.contact.feedbackHref}>
                  <Icon icon="lucide:message-circle" size={16} />
                  {t("Open the feedback form")}
                </SmartLink>
              </Button>
            </div>
          </section>
        ) : null}
      </StickyTocLayout>
    </main>
  );
});
