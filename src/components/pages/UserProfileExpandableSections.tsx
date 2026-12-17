"use client";

import { useState } from "react";
import { HistoryDiff } from "@/components/changelog/HistoryDiff";
import { ExpandableList } from "@/components/common/ArticleExpandable";
import { ExpandButton } from "@/components/common/ExpandButton";
import { Icon } from "@/components/common/Icon";
import { PublicPill } from "@/components/common/PublicTokens";
import { SmartLink } from "@/components/common/SmartLink";
import { NestedContentCard } from "@/components/ui/surface";
import { PublicSectionHeading } from "@/components/layout/PublicPagePrimitives";
import { ReportCard } from "@/features/reports/components/ReportCard";
import { describeChange, fieldWords } from "@/data/changelog/articleRecentChanges";
import { applyCuratedOrder } from "@server/curatedOrder";
import type { PublicProfileHistoryEntry } from "@server/data/publicData.changelog";
import type { ReportCardModel } from "@/types/tripReport";
import { icons } from "@/utils/iconNames";
import { publicHref } from "@/utils/publicHref";
import { useT, useUiLocale } from "@/i18n/client";
import { formattingLocale } from "@/i18n/messages";
import { cn } from "@/lib/utils";

interface UserTripReportsSectionProps {
  profileKey: string;
  tripReports: ReportCardModel[];
  reportOrder?: readonly string[];
  reportHrefPrefix?: string;
}

interface UserContributionsSectionProps {
  profileKey: string;
  history: PublicProfileHistoryEntry[];
}

const PREVIEW_REPORTS = 3;
const COLLAPSED_CONTRIBUTION_ROWS = 4;
const CONTRIBUTION_ARTICLE_LINK_CAP = 3;

const ARTICLE_LINK_CLASS =
  "theme-accent-heading theme-focus-ring rounded font-semibold underline decoration-[color-mix(in_srgb,currentColor_35%,transparent)] decoration-1 underline-offset-2 hover:decoration-current";

export function UserTripReportsSection({
  profileKey,
  tripReports,
  reportOrder,
  reportHrefPrefix,
}: UserTripReportsSectionProps) {
  const t = useT();

  const sortedTripReports = applyCuratedOrder(
    tripReports.slice().sort((a, b) => {
      if (a.featured && !b.featured) return -1;
      if (!a.featured && b.featured) return 1;
      return a.title.localeCompare(b.title);
    }),
    reportOrder,
    (report) => report.slug,
  );

  if (sortedTripReports.length === 0) {
    return null;
  }

  return (
    <section className="space-y-5">
      <PublicSectionHeading
        icon={icons.fileSignature}
        title={t("Trip Reports")}
        titleElement="h2"
        actions={
          <PublicPill tone="neutral" size="sm">
            {sortedTripReports.length}
          </PublicPill>
        }
      />

      <ExpandableList
        id={`${profileKey}-reports`}
        ariaLabelBase={t("trip reports")}
        items={sortedTripReports}
        collapsedCount={Math.max(sortedTripReports.length - PREVIEW_REPORTS, 0)}
        className="gap-4"
      >
        {({ items, startIndex }) => (
          <div className="space-y-4">
            {items.map((report) => (
              <div key={report.slug} className={startIndex > 0 ? "theme-reveal-enter" : undefined}>
                <ReportCard
                  report={report}
                  href={
                    reportHrefPrefix
                      ? `${reportHrefPrefix}${report.slug}`
                      : publicHref.report(report.slug)
                  }
                />
              </div>
            ))}
          </div>
        )}
      </ExpandableList>
    </section>
  );
}

/** Generated fallback notes repeat the save time; authored notes stay. */
export function contributionSummary(
  message: string,
  t: ReturnType<typeof useT>,
): { text: string; changed: string | null } {
  const description = describeChange(message, "");
  const fields = description.field ? fieldWords(description.field, (label) => t(label)) : null;
  const changed = description.section
    ? [t(description.section.label), fields].filter(Boolean).join(" › ")
    : fields;
  if (description.kind === "source") {
    return {
      text: description.detail ? `${t(description.message)}: ${description.detail}` : t(description.message),
      changed,
    };
  }
  if (description.kind === "prose") {
    return {
      text: changed ? t("Edited {{section}}", { section: changed }) : t("Edited the article"),
      changed,
    };
  }
  return { text: description.detail ?? t(description.message), changed };
}

function minuteKey(createdAt: string): number {
  return Math.floor(Date.parse(createdAt) / 60_000);
}

function ContributionRow({
  entry,
  showSeconds,
  dayLabel,
}: {
  entry: PublicProfileHistoryEntry;
  showSeconds: boolean;
  dayLabel: string;
}) {
  const [isDetailsExpanded, setIsDetailsExpanded] = useState(false);
  const [isDiffExpanded, setIsDiffExpanded] = useState(false);
  const [hasOpenedDiff, setHasOpenedDiff] = useState(false);
  const t = useT();
  const locale = useUiLocale();
  const time = new Intl.DateTimeFormat(formattingLocale(locale), {
    hour: "numeric",
    minute: "2-digit",
    ...(showSeconds ? { second: "2-digit" } : {}),
  }).format(new Date(entry.createdAt));
  const detailsId = `contribution-details-${entry.id}`;
  const diffId = `contribution-diff-${entry.id}`;
  const articles = entry.articles.slice(0, CONTRIBUTION_ARTICLE_LINK_CAP);
  const overflowCount = entry.articles.length - articles.length;
  const subject = entry.articles.map((article) => article.title).join(", ");
  const summary = contributionSummary(entry.commit.message, t);
  const labelVars = { subject: subject || t("article"), date: dayLabel, time };

  return (
    <div data-testid="contribution-row">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3">
        <div className="min-w-0 flex-1 basis-56 space-y-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
            {articles.map((article, index) => (
              <span key={article.slug} className="min-w-0 break-words">
                <SmartLink href={publicHref.substance(article.slug)} className={ARTICLE_LINK_CLASS}>
                  {article.title}
                </SmartLink>
                {index < articles.length - 1 ? <span aria-hidden="true">,</span> : null}
              </span>
            ))}
            {overflowCount > 0 ? (
              <span className="theme-text-muted text-xs">
                {t("+{{count}} more", { count: overflowCount })}
              </span>
            ) : null}
            <time dateTime={entry.createdAt} className="theme-text-faint font-mono text-xs tabular-nums">
              {time}
            </time>
          </div>
          <p className="theme-text-secondary text-sm">
            {entry.commit.url ? (
              <a
                href={entry.commit.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("{{message}} (opens commit on GitHub in a new tab)", { message: summary.text })}
                className="group/commit theme-focus-ring inline-flex items-start gap-1.5 rounded transition hover:underline hover:underline-offset-2"
              >
                <span className="line-clamp-2">{summary.text}</span>
                <Icon
                  icon="lucide:external-link"
                  size={13}
                  className="theme-text-faint mt-0.5 shrink-0 transition-opacity group-hover/commit:opacity-80"
                />
              </a>
            ) : (
              <span className="line-clamp-2">{summary.text}</span>
            )}
          </p>
        </div>
        {entry.hasDiff ? (
          <ExpandButton
            isExpanded={isDetailsExpanded}
            onToggle={() => setIsDetailsExpanded((expanded) => !expanded)}
            variant="faint"
            ariaControls={detailsId}
            ariaLabel={
              isDetailsExpanded
                ? t("Hide details of the {{subject}} edit on {{date}} at {{time}}", labelVars)
                : t("Show details of the {{subject}} edit on {{date}} at {{time}}", labelVars)
            }
          />
        ) : null}
      </div>
      {entry.hasDiff && isDetailsExpanded ? (
        <div
          id={detailsId}
          data-testid="contribution-details"
          className="theme-reveal-enter space-y-3 border-t border-dose-border px-4 py-3 text-sm"
        >
          <p className="theme-text-primary flex items-center gap-1.5 font-semibold">
            <Icon icon="lucide:history" size={14} className="shrink-0" />
            {t("Historical snapshot")}
          </p>
          <p className="theme-text-secondary">
            {t("This records an edit made on {{date}} at {{time}}. The current article may differ.", { date: dayLabel, time })}
          </p>
          {summary.changed ? (
            <p className="theme-text-secondary">
              <span className="theme-text-muted">{t("Changed section:")}</span> {summary.changed}
            </p>
          ) : null}
          {entry.articles.length > 0 ? (
            <ul className="list-none space-y-1">
              {entry.articles.map((article) => (
                <li key={article.slug}>
                  <SmartLink href={publicHref.substance(article.slug)} className={ARTICLE_LINK_CLASS}>
                    {t("Read the current {{title}} article", { title: article.title })}
                  </SmartLink>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="space-y-2">
            <ExpandButton
              isExpanded={isDiffExpanded}
              onToggle={() => {
                setHasOpenedDiff(true);
                setIsDiffExpanded((expanded) => !expanded);
              }}
              variant="chip"
              ariaControls={diffId}
              ariaLabel={
                isDiffExpanded
                  ? t("Hide technical field changes for the {{subject}} edit on {{date}} at {{time}}", labelVars)
                  : t("Show technical field changes for the {{subject}} edit on {{date}} at {{time}}", labelVars)
              }
            >
              {isDiffExpanded ? t("Hide technical field changes") : t("Show technical field changes")}
            </ExpandButton>
            {hasOpenedDiff ? (
              <div hidden={!isDiffExpanded} className={isDiffExpanded ? "theme-reveal-enter" : undefined}>
                <HistoryDiff entryId={entry.id} id={diffId} wholeEntry />
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

type ContributionDayGroup = {
  label: string;
  entries: PublicProfileHistoryEntry[];
};

function groupContributionsByDay(
  entries: readonly PublicProfileHistoryEntry[],
  dayFormat: Intl.DateTimeFormat,
): ContributionDayGroup[] {
  const groups: ContributionDayGroup[] = [];
  for (const entry of entries) {
    const label = dayFormat.format(new Date(entry.createdAt));
    const current = groups[groups.length - 1];
    if (current && current.label === label) {
      current.entries.push(entry);
    } else {
      groups.push({ label, entries: [entry] });
    }
  }
  return groups;
}

export function UserContributionsSection({
  profileKey,
  history,
}: UserContributionsSectionProps) {
  const t = useT();
  const locale = useUiLocale();
  const dayFormat = new Intl.DateTimeFormat(formattingLocale(locale), {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  if (history.length === 0) {
    return null;
  }

  const editsPerMinute = new Map<number, number>();
  for (const entry of history) {
    const key = minuteKey(entry.createdAt);
    editsPerMinute.set(key, (editsPerMinute.get(key) ?? 0) + 1);
  }

  return (
    <section className="space-y-5">
      <PublicSectionHeading
        icon="lucide:git-commit-horizontal"
        title={t("Latest contributions")}
        titleElement="h2"
        actions={
          <PublicPill tone="neutral" size="sm">
            {history.length}
          </PublicPill>
        }
      />

      <ExpandableList
        id={`${profileKey}-contributions`}
        ariaLabelBase={t("contributions")}
        items={history}
        collapsedCount={Math.max(history.length - COLLAPSED_CONTRIBUTION_ROWS, 0)}
        className="gap-4"
      >
        {({ items, startIndex }) => (
          <div className={cn("space-y-4", startIndex > 0 && "theme-reveal-enter")}>
            {groupContributionsByDay(items, dayFormat).map((group) => (
              <div key={group.label} className="space-y-2">
                <div className="theme-text-faint text-[10.5px] font-semibold uppercase tracking-[0.12em]">
                  {group.label}
                </div>
                <NestedContentCard radius="xl" padding="none" className="overflow-hidden">
                  <div className="divide-y divide-dose-border">
                    {group.entries.map((entry) => (
                      <ContributionRow
                        key={entry.id}
                        entry={entry}
                        dayLabel={group.label}
                        showSeconds={(editsPerMinute.get(minuteKey(entry.createdAt)) ?? 0) > 1}
                      />
                    ))}
                  </div>
                </NestedContentCard>
              </div>
            ))}
          </div>
        )}
      </ExpandableList>
    </section>
  );
}
