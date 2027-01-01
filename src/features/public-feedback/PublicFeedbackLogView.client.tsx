"use client";

import { useMemo, useState } from "react";

import { Icon, type IconName } from "@/components/common/Icon";
import { proseLinkClassName } from "@/components/common/ProseLink";
import { SmartLink } from "@/components/common/SmartLink";
import { StateCard } from "@/components/common/StateCard";
import {
  PublicSegmentedTabs,
  type PublicSegmentedTabItem,
} from "@/components/layout/PublicSegmentedTabs";
import { Badge } from "@/components/ui/badge";
import { ContentCard, NestedContentCard, Surface } from "@/components/ui/surface";
import {
  getPublicFeedbackSummaryCounts,
  type PublicFeedbackCategory,
  type PublicFeedbackEntry,
  type PublicFeedbackOutcome,
} from "@/data/feedback/publicFeedbackLog";
import { useT } from "@/i18n/client";
import { publicHref } from "@/utils/publicHref";

type FilterBucket = "all" | "fixed" | "planned" | "other";

const CATEGORY_LABELS: Record<PublicFeedbackCategory, string> = {
  safety: "Safety",
  accuracy: "Accuracy",
  legality: "Legality",
  missing: "Missing info",
  sources: "Sources",
  taxonomy: "Taxonomy",
  feature: "Feature",
  scope: "Scope",
  ui: "Interface",
};

const OUTCOME_META: Record<
  PublicFeedbackOutcome,
  {
    label: string;
    variant: "success" | "default" | "secondary";
    icon: IconName;
  }
> = {
  fixed: {
    label: "Fixed",
    variant: "success",
    icon: "lucide:check-circle-2",
  },
  "partially-fixed": {
    label: "Updated",
    variant: "success",
    icon: "lucide:check-circle-2",
  },
  verified: {
    label: "Already accurate",
    variant: "secondary",
    icon: "lucide:shield-check",
  },
  planned: {
    label: "Planned",
    variant: "default",
    icon: "lucide:clock-3",
  },
  "out-of-scope": {
    label: "Out of scope",
    variant: "secondary",
    icon: "lucide:ban",
  },
};

function matchesBucket(entry: PublicFeedbackEntry, bucket: FilterBucket): boolean {
  if (bucket === "all") return true;
  if (bucket === "fixed") {
    return entry.outcome === "fixed" || entry.outcome === "partially-fixed";
  }
  if (bucket === "planned") return entry.outcome === "planned";
  return entry.outcome === "verified" || entry.outcome === "out-of-scope";
}

function formatDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

interface PublicFeedbackLogViewProps {
  entries: readonly PublicFeedbackEntry[];
  articleSlug: string | null;
}

export function PublicFeedbackLogView({
  entries,
  articleSlug,
}: PublicFeedbackLogViewProps) {
  const t = useT();
  const [bucket, setBucket] = useState<FilterBucket>("all");
  const [query, setQuery] = useState("");

  const counts = useMemo(() => getPublicFeedbackSummaryCounts(entries), [entries]);
  const otherCount = counts.verified + counts.outOfScope;

  const tabs: PublicSegmentedTabItem<FilterBucket>[] = useMemo(
    () => [
      { id: "all", label: t("All"), suffix: counts.total },
      { id: "fixed", icon: "lucide:check-circle-2", label: t("Fixed"), suffix: counts.fixed },
      { id: "planned", icon: "lucide:clock-3", label: t("Planned"), suffix: counts.planned },
      { id: "other", icon: "lucide:shield-check", label: t("Verified / Scope"), suffix: otherCount },
    ],
    [counts.fixed, counts.planned, counts.total, otherCount, t],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (!matchesBucket(entry, bucket)) return false;
      if (!q) return true;
      return (
        entry.readerNote.toLowerCase().includes(q) ||
        entry.whatWeDid.toLowerCase().includes(q) ||
        (entry.substanceTitle?.toLowerCase().includes(q) ?? false) ||
        (entry.substanceSlug?.toLowerCase().includes(q) ?? false) ||
        CATEGORY_LABELS[entry.category].toLowerCase().includes(q)
      );
    });
  }, [entries, bucket, query]);

  const showControls = !articleSlug && entries.length > 1;

  return (
    <div className="space-y-6">
      {!articleSlug && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => setBucket("fixed")}
            className="theme-focus-ring group rounded-[var(--radius-card)] text-start transition-transform active:translate-y-px"
          >
            <Surface
              variant="card"
              padding="md"
              radius="lg"
              className="h-full transition-colors group-hover:border-[var(--theme-accent-strong)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-2xl font-bold tabular-nums text-[color:var(--theme-success-text)]">
                  {counts.fixed}
                </span>
                <Icon
                  icon="lucide:check-circle-2"
                  size={16}
                  className="text-[color:var(--theme-success-text)] opacity-80"
                />
              </div>
              <p className="theme-text-secondary mt-1 text-xs font-medium">
                {t("Fixed or updated")}
              </p>
            </Surface>
          </button>

          <button
            type="button"
            onClick={() => setBucket("planned")}
            className="theme-focus-ring group rounded-[var(--radius-card)] text-start transition-transform active:translate-y-px"
          >
            <Surface
              variant="card"
              padding="md"
              radius="lg"
              className="h-full transition-colors group-hover:border-[var(--theme-accent-strong)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-2xl font-bold tabular-nums text-[var(--theme-accent-strong)]">
                  {counts.planned}
                </span>
                <Icon
                  icon="lucide:clock-3"
                  size={16}
                  className="text-[var(--theme-accent-strong)] opacity-80"
                />
              </div>
              <p className="theme-text-secondary mt-1 text-xs font-medium">
                {t("Planned / queued")}
              </p>
            </Surface>
          </button>

          <button
            type="button"
            onClick={() => setBucket("other")}
            className="theme-focus-ring group rounded-[var(--radius-card)] text-start transition-transform active:translate-y-px"
          >
            <Surface
              variant="card"
              padding="md"
              radius="lg"
              className="h-full transition-colors group-hover:border-[var(--theme-accent-strong)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="theme-text-primary font-display text-2xl font-bold tabular-nums">
                  {counts.verified}
                </span>
                <Icon
                  icon="lucide:shield-check"
                  size={16}
                  className="theme-text-muted opacity-80"
                />
              </div>
              <p className="theme-text-secondary mt-1 text-xs font-medium">
                {t("Verified accurate")}
              </p>
            </Surface>
          </button>

          <button
            type="button"
            onClick={() => setBucket("all")}
            className="theme-focus-ring group rounded-[var(--radius-card)] text-start transition-transform active:translate-y-px"
          >
            <Surface
              variant="card"
              padding="md"
              radius="lg"
              className="h-full transition-colors group-hover:border-[var(--theme-accent-strong)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="theme-text-primary font-display text-2xl font-bold tabular-nums">
                  {counts.total}
                </span>
                <Icon
                  icon="lucide:message-square-text"
                  size={16}
                  className="theme-text-muted opacity-80"
                />
              </div>
              <p className="theme-text-secondary mt-1 text-xs font-medium">
                {t("Total logged")}
              </p>
            </Surface>
          </button>
        </div>
      )}

      {showControls && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <PublicSegmentedTabs<FilterBucket>
            ariaLabel={t("Filter feedback by status")}
            items={tabs}
            value={bucket}
            onValueChange={(next) => setBucket(next)}
          />

          <div className="relative w-full sm:w-64">
            <Icon
              icon="lucide:search"
              size={15}
              className="theme-text-faint pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("Filter by substance or topic…")}
              aria-label={t("Filter feedback entries")}
              className="theme-focus-ring theme-text-primary placeholder:theme-text-faint h-9 w-full rounded-[var(--radius-control)] border border-[var(--theme-border-subtle)] [background:var(--theme-field-surface)] pl-9 pr-8 text-sm"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={t("Clear filter")}
                className="theme-focus-ring theme-text-faint hover:theme-text-primary absolute right-2 top-1/2 -translate-y-1/2 rounded p-1"
              >
                <Icon icon="lucide:x" size={14} />
              </button>
            )}
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <StateCard
          icon="lucide:message-square-text"
          tone="neutral"
          align="center"
          compact
          title={t("No matching feedback entries")}
          description={
            articleSlug
              ? t("No anonymized feedback resolutions are logged for this substance yet.")
              : t("Try clearing your search or switching status filters.")
          }
        />
      ) : (
        <ol className="space-y-4">
          {filtered.map((entry) => {
            const outcome = OUTCOME_META[entry.outcome];
            return (
              <li key={entry.id}>
                <ContentCard padding="md" className="space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {entry.substanceSlug && entry.substanceTitle ? (
                        <SmartLink
                          href={publicHref.substance(entry.substanceSlug)}
                          className="theme-focus-ring inline-flex items-center gap-1 rounded-full border border-[var(--theme-frosted-panel-border)] [background:var(--theme-frosted-control-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--theme-accent-strong)] transition-colors hover:[background:var(--theme-frosted-control-hover-bg)]"
                        >
                          {entry.substanceTitle}
                          <Icon icon="lucide:arrow-up-right" size={12} />
                        </SmartLink>
                      ) : (
                        <Badge variant="outline">{t("Site-wide")}</Badge>
                      )}

                      <Badge variant="ghostPill">
                        {t(CATEGORY_LABELS[entry.category])}
                      </Badge>

                      <Badge variant={outcome.variant} className="gap-1">
                        <Icon icon={outcome.icon} size={12} />
                        {t(outcome.label)}
                      </Badge>
                    </div>

                    <time
                      dateTime={entry.updatedDate}
                      className="theme-text-faint font-mono text-xs tabular-nums"
                    >
                      {formatDate(entry.updatedDate)}
                    </time>
                  </div>

                  <div className="space-y-1">
                    <p className="theme-text-faint flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider">
                      <Icon icon="lucide:message-square-quote" size={13} />
                      {t("What a reader flagged")}
                    </p>
                    <p className="theme-text-secondary text-sm leading-relaxed text-pretty">
                      {entry.readerNote}
                    </p>
                  </div>

                  <NestedContentCard
                    padding="sm"
                    className="border-l-2 border-l-[var(--theme-accent-strong)] space-y-1"
                  >
                    <p className="theme-text-primary flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider">
                      <Icon
                        icon={outcome.icon}
                        size={13}
                        className={
                          entry.outcome === "fixed" || entry.outcome === "partially-fixed"
                            ? "text-[color:var(--theme-success-text)]"
                            : "text-[var(--theme-accent-strong)]"
                        }
                      />
                      {t("What we did")}
                    </p>
                    <p className="theme-text-primary text-sm leading-relaxed text-pretty">
                      {entry.whatWeDid}
                    </p>
                  </NestedContentCard>
                </ContentCard>
              </li>
            );
          })}
        </ol>
      )}

      <Surface
        variant="subtle"
        padding="md"
        radius="lg"
        className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-2.5">
          <Icon
            icon="lucide:shield-check"
            size={18}
            className="theme-text-muted mt-0.5 shrink-0"
          />
          <p className="theme-text-secondary text-xs leading-relaxed text-pretty">
            {t(
              "Reader submissions stay private. We only publish short, anonymized summaries with no names, emails, or personal details—plus a note on what we checked or changed.",
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 shrink-0 text-xs font-semibold">
          <SmartLink href="/about/feedback" className={proseLinkClassName}>
            {t("Send feedback")}
          </SmartLink>
          <SmartLink href={publicHref.changes()} className={proseLinkClassName}>
            {t("Recent changes")}
          </SmartLink>
        </div>
      </Surface>
    </div>
  );
}
