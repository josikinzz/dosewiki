import { memo, type ReactNode } from "react";
import { msg, type Translate } from "@/i18n/messages";
import type { IconName } from "@/components/common/Icon";
import {
  PublicTableOfContents,
  type PublicTableOfContentsItem,
} from "@/components/common/PublicTableOfContents";
import { PublicTocStrip } from "@/components/common/PublicTocStrip";
import { StickyTocLayout } from "@/components/common/StickyTocLayout";
import { ReportDossier } from "../components/ReportDossier";
import { TimelineSection } from "../components/TimelineSection";
import { TextSection } from "../components/TextSection";
import { ReportHeroSection } from "../components/ReportHeroSection";
import type { TripReport } from "@/types/tripReport";
import { ReportBackLink, ReportFooterActions } from "../components/ReportBackLink";
import { type SubstanceLookupRecord } from "../domain/tripReportIndex";

const SECTION_SCROLL_CLASS = "scroll-mt-[calc(var(--theme-header-height,4.25rem)+0.75rem)]";

const INTRODUCTION_SECTION = {
  title: "Introduction",
  icon: "lucide:book-open-text" as const,
} satisfies { title: string; icon: IconName };

const CONCLUSION_SECTION = {
  title: msg("Conclusion / Aftermath"),
  icon: "lucide:moon" as const,
} satisfies { title: string; icon: IconName };

export interface TripReportDetailPageProps {
  report: TripReport;
  substanceBySlug: Record<string, SubstanceLookupRecord>;
  substanceLinks?: Record<string, string>;
  preview?: boolean;
  t: Translate;
  editor?: ReactNode;
}

export const TripReportDetailPresentation = memo(function TripReportDetailPresentation({
  report,
  substanceBySlug,
  substanceLinks,
  preview,
  t,
  editor,
}: TripReportDetailPageProps) {
  const hasTimeline =
    report.onset.length > 0 || report.peak.length > 0 || report.offset.length > 0;

  const tocItems = [
    { id: "report-context", label: t("Report Details"), icon: "lucide:clipboard-list" as const },
    report.introduction
      ? { id: "report-introduction", label: t(INTRODUCTION_SECTION.title), icon: INTRODUCTION_SECTION.icon }
      : null,
    report.onset.length > 0
      ? { id: "report-onset", label: t("Onset"), icon: "lucide:sunrise" as const }
      : null,
    report.peak.length > 0
      ? { id: "report-peak", label: t("Peak"), icon: "lucide:sun" as const }
      : null,
    report.offset.length > 0
      ? { id: "report-offset", label: t("Offset"), icon: "lucide:sunset" as const }
      : null,
    report.conclusion
      ? { id: "report-conclusion", label: t(CONCLUSION_SECTION.title), icon: CONCLUSION_SECTION.icon }
      : null,
  ].filter(Boolean) as PublicTableOfContentsItem[];

  const tocNode =
    !preview && tocItems.length > 1 ? <PublicTableOfContents items={tocItems} variant="bare" /> : null;

  return (
    <main id={preview ? undefined : "main-content"} tabIndex={-1} className="theme-page-shell min-h-screen focus:outline-none">
      <StickyTocLayout toc={tocNode} contentClassName="gap-6" className="theme-toc-strip-scope">
        {tocNode ? <PublicTocStrip items={tocItems} /> : null}

        {!preview ? <ReportBackLink substanceBySlug={substanceBySlug} /> : null}
        {editor}

        <ReportHeroSection
          title={report.title}
          featured={report.featured}
          tags={report.tags}
          license={report.license}
          substances={report.substances}
          subject={{
            name: report.subject.name,
            avatar_url: report.subject.avatar_url,
            profile_key: report.subject.profile_key,
            trip_date: report.subject.trip_date,
          }}
        />

        <div id={preview ? undefined : "report-context"} className={SECTION_SCROLL_CLASS}>
          <ReportDossier
            subject={report.subject}
            substances={report.substances}
            substanceLinks={substanceLinks}
            t={t}
          />
        </div>

        <article data-report-body className="flex max-w-[32em] flex-col gap-10 pt-2 text-[length:var(--type-size-body)]">
          {report.introduction ? (
            <div id={preview ? undefined : "report-introduction"} className={SECTION_SCROLL_CLASS}>
              <TextSection
                title={t(INTRODUCTION_SECTION.title)}
                icon={INTRODUCTION_SECTION.icon}
                content={report.introduction}
              />
            </div>
          ) : null}

          {hasTimeline ? (
            <div className="theme-report-rail relative flex flex-col gap-10 pl-8">
              {report.onset.length > 0 ? (
                <TimelineSection id={preview ? undefined : "report-onset"} phase="onset" entries={report.onset} t={t} />
              ) : null}
              {report.peak.length > 0 ? (
                <TimelineSection id={preview ? undefined : "report-peak"} phase="peak" entries={report.peak} t={t} />
              ) : null}
              {report.offset.length > 0 ? (
                <TimelineSection id={preview ? undefined : "report-offset"} phase="offset" entries={report.offset} t={t} />
              ) : null}
            </div>
          ) : null}

          {report.conclusion ? (
            <div id={preview ? undefined : "report-conclusion"} className={SECTION_SCROLL_CLASS}>
              <TextSection
                title={t(CONCLUSION_SECTION.title)}
                icon={CONCLUSION_SECTION.icon}
                content={report.conclusion}
              />
            </div>
          ) : null}
        </article>

        {!preview ? <ReportFooterActions substanceBySlug={substanceBySlug} /> : null}
      </StickyTocLayout>
    </main>
  );
});
