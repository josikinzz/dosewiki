import { SmartLink } from "@/components/common/SmartLink";
import { Fragment, memo, type ReactNode } from "react";
import { useT, useUiLocale } from "@/i18n/client";
import { Icon } from "@/components/common/Icon";
import { isolateFact } from "@/components/i18n/bidi";
import { PublicPill } from "@/components/common/PublicTokens";
import {
  interactiveSurfaceVariants,
  surfaceVariants,
} from "@/components/ui/surface";
import type {
  ReportCardModel,
  TripReport,
  TripReportSubstance,
} from "@/types/tripReport";
import { cn } from "@/lib/utils";
import { substanceNameMessageId } from "@/i18n/uiMessageDefinitions";
import { formatDoseText, formatRouteText } from "@/utils/factFormat";
import { substanceIconName } from "@/utils/josieIcons";
import { formatTripDateLabel } from "@/utils/tripReportDate";
import { AuthorAvatar } from "./AuthorAvatar";
import { AuthorLink } from "./AuthorLink";
import { FeaturedStar } from "./FeaturedStar";
import { isReportTitle } from "../domain/tripReportIndex";

export type TripReportCardDensity = "full" | "compact";
export type TripReportCardSurfaceTone = "default" | "dense";

export type TripReportCardProjection = {
  authorAvatarUrl?: string;
  authorName: string;
  authorProfileKey?: string;
  featured: boolean;
  slug: string;
  substances: TripReportSubstance[];
  title: string;
  tripDate?: string;
};

type TripReportCardSource = ReportCardModel | TripReport | TripReportCardProjection;

export function projectTripReportCard(
  report: TripReportCardSource,
): TripReportCardProjection {
  if ("authorName" in report) {
    return report;
  }

  return {
    authorAvatarUrl: report.subject.avatar_url,
    authorName: report.subject.name,
    authorProfileKey: report.subject.profile_key,
    featured: report.featured === true,
    slug: report.slug,
    substances: report.substances,
    title: report.title,
    tripDate: report.subject.trip_date,
  };
}

export interface TripReportCardProps {
  className?: string;
  density?: TripReportCardDensity;
  href?: string;
  onClick?: () => void;
  report: TripReportCardSource;
  /** False where every card is by the same person, such as a profile. */
  showAuthor?: boolean;
  showFeatured?: boolean;
  showSubstances?: boolean;
  surfaceTone?: TripReportCardSurfaceTone;
}

export const TripReportCard = memo(function TripReportCard({
  className,
  density = "full",
  href,
  onClick,
  report,
  showAuthor = true,
  showFeatured = true,
  showSubstances = true,
  surfaceTone = "default",
}: TripReportCardProps) {
  const projected = projectTripReportCard(report);
  const disableNestedLinks = Boolean(href || onClick);
  const content =
    density === "compact" ? (
      <CompactTripReportCardContent
        report={projected}
        disableNestedLinks={disableNestedLinks}
        showFeatured={showFeatured}
      />
    ) : (
      <FullTripReportCardContent
        report={projected}
        disableNestedLinks={disableNestedLinks}
        showFeatured={showFeatured}
        showSubstances={showSubstances}
        showAuthor={showAuthor}
        surfaceTone={surfaceTone}
      />
    );
  const cardClassName = cn(
    getTripReportCardClassName(density, surfaceTone),
    disableNestedLinks && "transition-[scale,border-color,background-color,box-shadow,color] duration-fast active:scale-[0.995] motion-reduce:transition-none motion-reduce:active:scale-100",
    className,
  );

  if (href) {
    return (
      <SmartLink href={href} className={cardClassName}>
        {content}
      </SmartLink>
    );
  }

  if (!onClick) {
    return <article className={cardClassName}>{content}</article>;
  }

  return (
    <button type="button" onClick={onClick} className={cardClassName}>
      {content}
    </button>
  );
});

export const COMPACT_TRIP_REPORT_CARD_CLASS = cn(
  surfaceVariants({ variant: "subtle", padding: "xs", radius: "lg" }),
  interactiveSurfaceVariants({ variant: "quiet" }),
  "group flex w-full items-center gap-3 text-start",
);

function getTripReportCardClassName(
  density: TripReportCardDensity,
  surfaceTone: TripReportCardSurfaceTone,
) {
  if (density === "compact") {
    return COMPACT_TRIP_REPORT_CARD_CLASS;
  }

  if (surfaceTone === "dense") {
    return cn(
      surfaceVariants({ variant: "subtle", padding: "md", radius: "lg" }),
      interactiveSurfaceVariants({ variant: "public" }),
      "group relative flex w-full flex-col gap-3 text-start sm:flex-row sm:items-start sm:gap-4",
    );
  }

  return cn(
    surfaceVariants({ variant: "public", padding: "md", radius: "xl" }),
    interactiveSurfaceVariants({ variant: "public" }),
    "group relative flex w-full flex-col gap-4 text-start sm:flex-row sm:items-start sm:gap-5",
  );
}

function FullTripReportCardContent({
  disableNestedLinks,
  report,
  showFeatured,
  showSubstances,
  showAuthor,
  surfaceTone,
}: {
  disableNestedLinks: boolean;
  report: TripReportCardProjection;
  showFeatured: boolean;
  showSubstances: boolean;
  showAuthor: boolean;
  surfaceTone: TripReportCardSurfaceTone;
}) {
  return (
    <>
      {showAuthor ? (
        <div className="hidden shrink-0 overflow-hidden rounded-full ring-1 ring-[color:color-mix(in_srgb,var(--theme-accent)_15%,transparent)] sm:block">
          <AuthorAvatar
            authorName={report.authorName}
            avatarUrl={report.authorAvatarUrl}
            size={40}
          />
        </div>
      ) : null}

      <TripReportCardTitleBlock
        report={report}
        disableNestedLinks={disableNestedLinks}
        featuredBadge={showFeatured && report.featured ? <FeaturedReportBadge /> : null}
        showAuthor={showAuthor}
      />

      {showSubstances ? (
        <TripReportSubstanceList
          substances={report.substances}
          surfaceTone={surfaceTone}
        />
      ) : null}
    </>
  );
}

function CompactTripReportCardContent({
  disableNestedLinks,
  report,
  showFeatured,
}: {
  disableNestedLinks: boolean;
  report: TripReportCardProjection;
  showFeatured: boolean;
}) {
  return (
    <>
      <div className="shrink-0 self-center">
        <AuthorAvatar
          authorName={report.authorName}
          avatarUrl={report.authorAvatarUrl}
          size={32}
        />
      </div>

      <TripReportCardTitleBlock
        report={report}
        disableNestedLinks={disableNestedLinks}
        compact
      />

      {showFeatured && report.featured ? (
        <FeaturedStar size={20} className="theme-icon-accent shrink-0 self-center" />
      ) : null}
    </>
  );
}

function TripReportCardTitleBlock({
  compact = false,
  disableNestedLinks,
  featuredBadge = null,
  report,
  showAuthor = true,
}: {
  compact?: boolean;
  disableNestedLinks: boolean;
  featuredBadge?: ReactNode;
  showAuthor?: boolean;
  report: TripReportCardProjection;
}) {
  const t = useT();
  const locale = useUiLocale();
  const dateLabel = formatTripDateLabel(report.tripDate, locale, t);
  const author = (
    <AuthorLink
      authorName={report.authorName}
      profileKey={report.authorProfileKey}
      className="theme-report-author-link"
      disableLink={disableNestedLinks}
    />
  );
  const compactParts = [
    report.substances
      .filter(({ name }) => !isReportTitle(report.title, name))
      .map(({ name }) => t(substanceNameMessageId(name)))
      .join(" + "),
    dateLabel ? <span className="whitespace-nowrap">{dateLabel}</span> : null,
    author,
  ].filter(Boolean);

  return (
    <div className="min-w-0 flex-1">
      <div data-report-card-title-row className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <h3
          className={cn(
            "min-w-0 [overflow-wrap:anywhere]",
            compact
              ? "theme-accent-heading text-sm font-medium transition group-hover:opacity-90"
              : "theme-text-primary text-base font-semibold tracking-tight transition group-hover:opacity-90 sm:text-lg",
          )}
        >
          {report.title}
        </h3>
        {featuredBadge}
      </div>
      {compact ? (
        <p className="theme-report-metadata-text mt-1 text-xs">
          {compactParts.map((part, index) => (
            <Fragment key={index}>{index > 0 && " \u00b7\u00a0"}{isolateFact(locale, part)}</Fragment>
          ))}
        </p>
      ) : (
        <div className="theme-report-metadata-text mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {dateLabel ? <span>{isolateFact(locale, dateLabel)}</span> : null}
          {showAuthor ? (
            <span className="flex items-center gap-1 italic">
              <span>{t("by")}</span>
              {author}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}

function TripReportSubstanceList({
  surfaceTone,
  substances,
}: {
  surfaceTone: TripReportCardSurfaceTone;
  substances: TripReportSubstance[];
}) {
  const isDense = surfaceTone === "dense";
  const locale = useUiLocale();

  return (
    <div
      className={cn(
        "relative grid pt-4 before:absolute before:left-0 before:right-0 before:top-0 before:h-px before:bg-[image:var(--theme-horizontal-divider-image)] sm:min-w-[220px] sm:pl-5 sm:pt-0 sm:before:bottom-0 sm:before:left-0 sm:before:right-auto sm:before:top-0 sm:before:h-auto sm:before:w-px",
        isDense
          ? "gap-1.5 sm:before:bg-dose-divider"
          : "gap-2 sm:before:bg-gradient-to-b sm:before:from-transparent sm:before:via-[color:color-mix(in_srgb,var(--theme-accent)_20%,transparent)] sm:before:to-transparent",
      )}
    >
      {substances.map((substance, index) => {
        const intake = [formatDoseText(substance.dose), formatRouteText(substance.roa)].filter(Boolean).join(", ");
        return (
          <div
            key={`${substance.name}-${index}`}
            className={
              isDense
                ? "px-0 py-0.5"
                : "theme-name-chip rounded-card p-3 ring-1"
            }
          >
            <span className="flex min-w-0 items-start gap-1.5">
              <Icon
                icon={substanceIconName(substance.name) ?? "lucide:beaker"}
                size={16}
                className="theme-icon-accent mt-[0.15em] shrink-0"
                aria-hidden
              />
              <span className="theme-report-substance-text min-w-0 text-sm font-medium tracking-wide [overflow-wrap:anywhere]">
                {substance.name}
              </span>
            </span>
            {intake ? (
              <span className="theme-text-faint mt-1 block ps-[calc(15px+0.375rem)] text-xs">
                {isolateFact(locale, intake)}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function FeaturedReportBadge(): ReactNode {
  const t = useT();
  return (
    <PublicPill
      icon="lucide:star"
      tone="warning"
      size="sm"
      className="theme-report-featured-text shrink-0"
    >
      {t("Featured")}
    </PublicPill>
  );
}
