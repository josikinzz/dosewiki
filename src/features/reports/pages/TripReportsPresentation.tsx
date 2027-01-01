"use client";

import { Fragment, type ReactNode } from "react";
import { Icon } from "@/components/common/Icon";
import { IndexCard, IndexCardList, IndexCardListItem } from "@/components/common/IndexCard";
import { SmartLink } from "@/components/common/SmartLink";
import { isolateFact, isolateLatinNames } from "@/components/i18n/bidi";
import { icons } from "@/utils/iconNames";
import { useT, useUiLocale } from "@/i18n/client";
import { substanceNameMessageId } from "@/i18n/uiMessageDefinitions";
import { cn } from "@/lib/utils";
import type { ReportCardModel } from "@/types/tripReport";
import { substanceIconName } from "@/utils/josieIcons";
import { publicHref } from "@/utils/publicHref";
import { formatDoseText } from "@/utils/factFormat";
import { formatTripDateLabel } from "@/utils/tripReportDate";
import { FeaturedStar } from "../components/FeaturedStar";
import { COMPACT_TRIP_REPORT_CARD_CLASS } from "../components/TripReportCard";
import { isReportTitle, reportSubstanceHref, type TripReportGroup } from "../domain/tripReportIndex";

const REPORTS_STICKY_SCROLL_MARGIN =
  "scroll-mt-[calc(var(--site-header-height)+var(--site-header-sticky-gap)+var(--reports-controls-height,3.25rem)+0.75rem)]";

export function SubmitReportTile() {
  const t = useT();
  return (
    <SmartLink
      href={publicHref.reportSubmission()}
      className={cn(COMPACT_TRIP_REPORT_CARD_CLASS, "min-h-[4.25rem]")}
    >
      <span className="theme-icon-accent flex size-8 shrink-0 items-center justify-center">
        <Icon icon="lucide:file-pen-line" size={20} aria-hidden />
      </span>
      <div className="min-w-0">
        <h3 className="theme-accent-heading text-sm font-medium transition group-hover:opacity-90">
          {t("Submit a report")}
        </h3>
        <span className="theme-report-metadata-text mt-1 block text-xs">
          {t("Stays private until an editor approves it.")}
        </span>
      </div>
    </SmartLink>
  );
}

export function ReportShelf({
  group,
  reportHref,
  substanceLinks,
  expanded,
  onExpandedChange,
}: {
  group: TripReportGroup<ReportCardModel>;
  reportHref: (slug: string) => string;
  substanceLinks: Record<string, string>;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
}) {
  const t = useT();
  // An author group is keyed by display name. A namesake or an unattributed
  // report must not inherit the first report's contributor profile.
  const profileKey = group.kind === "author" ? group.reports[0]?.subject.profile_key : undefined;
  const sharedProfile = profileKey && group.reports.every(({ subject }) => subject.profile_key === profileKey);
  const titleHref = group.kind === "substance"
    ? reportSubstanceHref(substanceLinks, group.name)
    : sharedProfile ? publicHref.contributor(profileKey) : undefined;
  const title = group.kind === "substance" ? t(substanceNameMessageId(group.name))
    : group.kind === "mixed" ? t(group.name) : group.name;
  const showIcon = group.kind === "substance" || group.kind === "mixed";
  const icon = (group.kind === "substance" ? substanceIconName(titleHref ?? group.name) : undefined) ?? icons.substanceIndex;
  return (
    <div id={group.anchor} className={REPORTS_STICKY_SCROLL_MARGIN}>
      <IndexCard
        title={title}
        titleHref={titleHref}
        titleLinkLabel={group.kind === "substance" ? t("Read the {{substance}} article", { substance: title }) : undefined}
        icon={icon}
        hideIcon={!showIcon}
        copySections={showIcon ? [{ items: group.reports.map((report) => report.title) }] : undefined}
        count={group.reports.length}
        expanded={expanded}
        onExpandedChange={onExpandedChange}
        contentId={`shelf-${group.anchor}`}
      >
        <IndexCardList>
          {group.reports.map((report) => (
            <ReportIndexRow
              key={report.slug}
              report={report}
              href={reportHref(report.slug)}
              substanceLinks={substanceLinks}
              showSubstances={group.kind !== "substance"}
              showAuthor={group.kind !== "author" || (!sharedProfile && Boolean(report.subject.profile_key))}
            />
          ))}
        </IndexCardList>
      </IndexCard>
    </div>
  );
}

function metadataLink(label: ReactNode, href?: string) {
  return href ? (
    <SmartLink href={href} className="theme-focus-ring rounded-chip underline-offset-2 hover:underline">
      {label}
    </SmartLink>
  ) : label;
}

function ReportIndexRow({
  href,
  report,
  substanceLinks,
  showSubstances,
  showAuthor,
}: {
  href: string;
  report: ReportCardModel;
  substanceLinks: Record<string, string>;
  showSubstances: boolean;
  showAuthor: boolean;
}) {
  const t = useT();
  const locale = useUiLocale();
  const { substances, subject } = report;
  const parts: ReactNode[] = [];
  const dose = substances.length === 1 ? formatDoseText(substances[0].dose) : null;
  const repeatsTitle = substances.length === 1 && isReportTitle(report.title, substances[0].name);
  if (showSubstances && substances.length && !repeatsTitle) {
    parts.push(
      <>
        {substances.map(({ name }, index) => (
          <Fragment key={index}>
            {index > 0 && " + "}
            {metadataLink(isolateLatinNames(locale, t(substanceNameMessageId(name))), reportSubstanceHref(substanceLinks, name))}
          </Fragment>
        ))}
      </>,
    );
  }
  if (dose) parts.push(dose);
  const date = formatTripDateLabel(subject.trip_date, locale, t);
  if (date) parts.push(<span className="whitespace-nowrap">{date}</span>);
  if (showAuthor && subject.name) {
    parts.push(metadataLink(subject.name, subject.profile_key ? publicHref.contributor(subject.profile_key) : undefined));
  }

  return (
    <IndexCardListItem
      reportSlug={report.slug}
      label={report.title}
      href={href}
      labelSuffix={report.featured ? (
        <>
          {"\u2060"}
          <FeaturedStar size={14} className="theme-icon-accent ms-1 inline-block align-[-0.1em]" />
          <span className="sr-only"> {t("Featured report")}</span>
        </>
      ) : null}
      details={parts.length ? parts.map((part, index) => (
        <Fragment key={index}>{index > 0 && " \u00b7\u00a0"}{isolateFact(locale, part)}</Fragment>
      )) : null}
    />
  );
}
