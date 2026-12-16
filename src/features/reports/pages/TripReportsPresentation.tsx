"use client";

import { Fragment, type ReactNode } from "react";
import { Icon } from "@/components/common/Icon";
import { IndexCard, IndexCardList, IndexCardListItem } from "@/components/common/IndexCard";
import { SmartLink } from "@/components/common/SmartLink";
import { icons } from "@/utils/iconNames";
import { useT, useUiLocale } from "@/i18n/client";
import { substanceNameMessageId } from "@/i18n/uiMessageDefinitions";
import { cn } from "@/lib/utils";
import type { ReportCardModel } from "@/types/tripReport";
import { substanceIconName } from "@/utils/josieIcons";
import { publicHref } from "@/utils/publicHref";
import { formatTripDateLabel } from "@/utils/tripReportDate";
import { COMPACT_TRIP_REPORT_CARD_CLASS } from "../components/TripReportCard";
import { reportSubstanceHref, type TripReportGroup } from "../domain/tripReportIndex";

const REPORTS_STICKY_SCROLL_MARGIN =
  "scroll-mt-[calc(var(--site-header-height)+var(--site-header-sticky-gap)+var(--reports-controls-height,3.25rem)+0.75rem)]";

export function SubmitReportTile() {
  const t = useT();
  return (
    <SmartLink
      href={publicHref.reportSubmission()}
      className={cn(COMPACT_TRIP_REPORT_CARD_CLASS, "min-h-[4.25rem] flex-col items-start justify-center gap-1")}
    >
      <span className="theme-accent-heading flex items-center gap-1.5 text-sm font-medium transition group-hover:opacity-90">
        <Icon icon="lucide:file-pen-line" size={14} aria-hidden />
        {t("Submit a report")}
      </span>
      <span className="theme-text-faint text-xs leading-snug">
        {t("Stays private until an editor approves it.")}
      </span>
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

function metadataLink(label: string, href?: string) {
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
  const dose = substances.length === 1 ? substances[0].dose?.trim() : undefined;
  if (showSubstances && substances.length) {
    parts.push(
      <>
        {substances.map(({ name }, index) => (
          <Fragment key={index}>
            {index > 0 && " + "}
            {metadataLink(t(substanceNameMessageId(name)), reportSubstanceHref(substanceLinks, name))}
          </Fragment>
        ))}
        {dose && ` ${dose}`}
      </>,
    );
  } else if (dose) {
    parts.push(dose);
  }
  const date = formatTripDateLabel(subject.trip_date, locale, t);
  if (date) parts.push(date);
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
          <Icon icon="lucide:star" size={13} className="theme-icon-accent ms-1 inline-block fill-current align-[-0.1em]" />
          <span className="sr-only"> {t("Featured report")}</span>
        </>
      ) : null}
      details={parts.length ? parts.map((part, index) => (
        <Fragment key={index}>{index > 0 && " · "}{part}</Fragment>
      )) : null}
    />
  );
}
