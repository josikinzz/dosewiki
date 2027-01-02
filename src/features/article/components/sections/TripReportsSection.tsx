"use client";

import { SmartLink } from "@/components/common/SmartLink";
import { memo, useMemo } from "react";
import { ExpandableList } from "@/components/common/ArticleExpandable";
import { ArticleSection } from "@/components/common/ArticleSection";
import { Icon } from "@/components/common/Icon";
import { AuthorAvatar } from "@/features/reports/components/AuthorAvatar";
import {
  prepareSubstanceTripReports,
  type PreparedSubstanceTripReports,
} from "@/features/reports/domain/tripReportIndex";
import { useT, useUiLocale } from "@/i18n/client";
import { toReportCardModel, type ReportCardModel, type TripReport } from "@/types/tripReport";
import { SUBSTANCE_SECTION_ICONS } from "@/schema/substance/sectionManifest";
import { isPlainLeftClick } from "@/utils/navigation";
import { publicHref } from "@/utils/publicHref";
import { formatTripDateLabel } from "@/utils/tripReportDate";

const COLLAPSED_LIMIT = 3;
const MIN_HIDDEN_REPORTS_FOR_COLLAPSE = 3;

interface TripReportsSectionProps {
  reports?: TripReport[];
  preparedReports?: PreparedSubstanceTripReports<ReportCardModel>;
  fromSubstanceSlug?: string;
  onSelectReport?: (slug: string) => void;
}

export const TripReportsSection = memo(function TripReportsSection({
  reports = [],
  preparedReports,
  fromSubstanceSlug,
  onSelectReport,
}: TripReportsSectionProps) {
  const t = useT();
  const prepared = useMemo(
    () =>
      preparedReports ??
      prepareSubstanceTripReports(reports.map(toReportCardModel), {
        collapsedLimit: COLLAPSED_LIMIT,
        minHiddenForCollapse: MIN_HIDDEN_REPORTS_FOR_COLLAPSE,
      }),
    [preparedReports, reports],
  );

  if (prepared.allReports.length === 0) {
    return null;
  }

  // Keep the same leading edge across both slices, including the first reveal.
  const showAvatars = prepared.allReports.some((report) => report.subject.avatar_url);

  return (
    <ArticleSection
      id="trip-reports"
      icon={SUBSTANCE_SECTION_ICONS["trip-reports"]}
      heading={t("Experience Reports")}
    >
      <ExpandableList
        ariaLabelBase={t("experience reports")}
        collapsedCount={prepared.totalHidden}
        items={[...prepared.singleSubstanceReports, ...prepared.combinationReports]}
      >
        {({ items, startIndex }) => {
          // A reveal can split either group. The heading belongs only to
          // the slice containing the first combination report.
          const boundary = prepared.singleSubstanceReports.length - startIndex;
          const singleSubstanceVisible = items.slice(0, Math.max(0, boundary));
          const combinationVisible = items.slice(Math.max(0, boundary));

          return (
            <div>
              {singleSubstanceVisible.length > 0 && (
                <ul>
                  {singleSubstanceVisible.map((report) => (
                    <CompactReportRow
                      key={report.slug}
                      report={report}
                      showAvatars={showAvatars}
                      fromSubstanceSlug={fromSubstanceSlug}
                      onSelectReport={onSelectReport}
                    />
                  ))}
                </ul>
              )}

              {boundary >= 0 && combinationVisible.length > 0 && (
                <div className="theme-accent-icon-scope mt-5 mb-3 flex items-center gap-3">
                  <div className="theme-horizontal-divider flex-1" />
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider theme-text-faint">
                    <Icon
                      icon="lucide:blend"
                      size={14}
                      className="theme-accent-icon theme-accent-emphasis"
                    />
                    {t("Combinations")}
                  </h3>
                  <div className="theme-horizontal-divider flex-1" />
                </div>
              )}

              {combinationVisible.length > 0 && (
                <ul>
                  {combinationVisible.map((report) => (
                    <CompactReportRow
                      key={report.slug}
                      report={report}
                      showAvatars={showAvatars}
                      fromSubstanceSlug={fromSubstanceSlug}
                      onSelectReport={onSelectReport}
                    />
                  ))}
                </ul>
              )}
            </div>
          );
        }}
      </ExpandableList>
    </ArticleSection>
  );
});

const CompactReportRow = memo(function CompactReportRow({
  report,
  showAvatars,
  fromSubstanceSlug,
  onSelectReport,
}: {
  report: ReportCardModel;
  showAvatars: boolean;
  fromSubstanceSlug?: string;
  onSelectReport?: (slug: string) => void;
}) {
  const t = useT();
  const { title, subject, featured, slug } = report;
  const date = formatTripDateLabel(subject.trip_date, useUiLocale(), t);
  const href = publicHref.report(slug, { fromSubstanceSlug });

  return (
    <li className="theme-report-index-row">
      <SmartLink
        href={href}
        onClick={(event) => {
          if (!onSelectReport || !isPlainLeftClick(event)) {
            return;
          }

          event.preventDefault();
          onSelectReport(slug);
        }}
        className="theme-report-index-link group flex items-center gap-3 rounded-control px-3 py-2.5"
      >
        {showAvatars && (
          <span aria-hidden className="hidden w-8 shrink-0 sm:block">
            {subject.avatar_url ? (
              <AuthorAvatar
                authorName={subject.name}
                avatarUrl={subject.avatar_url}
                size={32}
              />
            ) : (
              <span className="theme-author-avatar-placeholder theme-public-card-subtle theme-text-muted flex size-8 items-center justify-center rounded-full border text-xs font-semibold">
                {Array.from(subject.name.trim())[0]?.toUpperCase()}
              </span>
            )}
          </span>
        )}
        <span className="min-w-0 flex-1 wrap-anywhere">
          <span className="theme-accent-heading block text-sm font-medium text-pretty transition group-hover:opacity-90">
            {title}
            {featured && (
              <>
                {"\u2060"}
                <Icon
                  icon="lucide:star"
                  size={14}
                  className="theme-icon-accent ms-1.5 inline-block fill-current align-[-0.1em]"
                />
                <span className="sr-only"> {t("Featured report")}</span>
              </>
            )}
          </span>{" "}
          <span className="theme-report-metadata-text mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
            <span>
              {date ? `${date} · ` : null}
              {subject.name}
            </span>
          </span>
        </span>
      </SmartLink>
    </li>
  );
});
