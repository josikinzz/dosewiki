"use client";

import { useT } from "@/i18n/client";
import { memo } from "react";
import { SmartLink } from "@/components/common/SmartLink";
import { Icon } from "@/components/common/Icon";
import { PublicPill } from "@/components/common/PublicTokens";
import { TOUCH_HALO_Y } from "@/components/ui/touchTargets";
import { cn } from "@/lib/utils";
import { resolveTripReportLicense, type TripReportSubstance } from "@/types/tripReport";
import { publicHref } from "@/utils/publicHref";
import { AuthorAvatar } from "./AuthorAvatar";
import { AuthorLink } from "./AuthorLink";
import { distinctiveReportTags } from "../domain/tripReportIndex";

export interface ReportHeroProps {
  title: string;
  featured?: boolean;
  tags: string[];
  license?: string;
  substances?: Pick<TripReportSubstance, "name" | "roa">[];
  subject: {
    name: string;
    avatar_url?: string;
    profile_key?: string;
    trip_date?: string;
  };
}

export const ReportHeroSection = memo(function ReportHeroSection(
  report: ReportHeroProps,
) {
  const visibleTags = distinctiveReportTags(report.tags, {
    authorName: report.subject.name,
    substances: report.substances,
  });
  const hasTripDate = report.subject.trip_date && report.subject.trip_date.trim().length > 0;
  const hasAvatar = !!report.subject.avatar_url;
  const t = useT();
  const profileUrl = report.subject.profile_key ? publicHref.contributor(report.subject.profile_key) : null;
  const license = resolveTripReportLicense(report.license);
  const isPublicDomain = license === "public-domain";
  const licenseLabel = isPublicDomain ? t("Public domain (CC0)") : t("© Author");
  const licenseIcon = isPublicDomain ? "lucide:globe" : "lucide:copyright";
  const licenseTitle = isPublicDomain
    ? t("Dedicated to the public domain (CC0) by its submitter. See the license page for reuse terms.")
    : t("Rights to this report are retained by its author, and reuse is up to them. See the license page.");

  return (
    <header data-report-header className="flex flex-col gap-4 pt-2">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
        <h1 className="theme-accent-heading min-w-0 text-3xl font-bold tracking-tight [overflow-wrap:anywhere] md:text-4xl">
          {report.title}
        </h1>
        {report.featured ? (
          <PublicPill
            icon="lucide:star"
            tone="warning"
            size="sm"
            className="theme-report-featured-text"
          >
            {t("Featured")}
          </PublicPill>
        ) : null}
      </div>

      <div className="theme-text-muted flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        {hasAvatar ? (
          profileUrl ? (
            <SmartLink
              href={profileUrl}
              aria-hidden="true"
              tabIndex={-1}
              className="inline-flex rounded-full theme-focus-ring"
            >
              <AuthorAvatar
                authorName={report.subject.name}
                avatarUrl={report.subject.avatar_url}
                size={32}
              />
            </SmartLink>
          ) : (
            <AuthorAvatar
              authorName={report.subject.name}
              avatarUrl={report.subject.avatar_url}
              size={32}
            />
          )
        ) : null}
        <span className="flex items-center gap-1.5">
          <Icon icon="lucide:user" size={16} className="theme-icon-muted" />
          {t("by")}{" "}
          <AuthorLink
            authorName={report.subject.name}
            profileKey={report.subject.profile_key}
            className="font-medium"
          />
        </span>
        {hasTripDate ? (
          <span className="flex items-center gap-1.5">
            <Icon icon="lucide:calendar" size={16} className="theme-icon-muted" />
            {report.subject.trip_date}
          </span>
        ) : null}
        <SmartLink
          href="/docs/license"
          scroll={false}
          title={licenseTitle}
          className={cn(
            "theme-link-muted theme-focus-ring inline-flex min-h-6 items-center gap-1.5 rounded-chip underline decoration-1 underline-offset-4",
            TOUCH_HALO_Y,
          )}
        >
          <Icon icon={licenseIcon} size={16} className="shrink-0" aria-hidden />
          {licenseLabel}
        </SmartLink>
      </div>

      {visibleTags.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {visibleTags.map((tag) => (
            <PublicPill key={tag} icon="lucide:tag" tone="neutral" size="sm">
              {tag}
            </PublicPill>
          ))}
        </div>
      ) : null}
    </header>
  );
});
