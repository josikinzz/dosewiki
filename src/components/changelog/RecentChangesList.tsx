"use client";

import { useState } from "react";

import { formatChangeDay, formatChangeTime } from "@/components/changelog/changeDates";
import { HistoryDiff } from "@/components/changelog/HistoryDiff";
import type { CitationContext } from "@/components/changelog/ProseDiff";
import { ExpandButton } from "@/components/common/ExpandButton";
import { SmartLink } from "@/components/common/SmartLink";
import { cn } from "@/lib/utils";
import { useT, useUiLocale } from "@/i18n/client";
import type {
  ArticleRecentChange,
  ChangeFieldSegment,
} from "@/data/changelog/articleRecentChanges";
import {
  fieldWords,
  NAMED_SIBLINGS,
} from "@/data/changelog/articleRecentChanges";
import type { Translate } from "@/i18n/messages";
import { publicHref } from "@/utils/publicHref";

interface RecentChangesListProps {
  changes: ArticleRecentChange[];
  article?: { citations: CitationContext } | null;
  hideArticleNames?: boolean;
}

const linkClassName = cn(
  "rounded underline decoration-[color-mix(in_srgb,currentColor_35%,transparent)] decoration-1 underline-offset-2",
  "transition-[text-decoration-color,opacity] hover:decoration-current",
  "theme-focus-ring",
);
const nameClassName = cn("theme-accent-heading font-semibold", linkClassName);

const targetClassName = cn("theme-text-primary", linkClassName);

function fieldLabel(segments: ChangeFieldSegment[], t: Translate): string {
  return fieldWords(segments, t);
}

function ChangeTime({ createdAt }: { createdAt: string }) {
  const locale = useUiLocale();
  return (
    <time
      dateTime={createdAt}
      className="theme-text-faint text-xs leading-[1.25rem] tabular-nums"
    >
      {formatChangeTime(createdAt, locale)}
    </time>
  );
}

function ChangeAuthor({
  contributor,
}: {
  contributor: ArticleRecentChange["contributor"];
}) {
  const t = useT();
  return (
    <>
      {contributor?.href ? (
        <SmartLink href={contributor.href} className={nameClassName}>
          {contributor.name}
        </SmartLink>
      ) : (
        <span>{t("Unnamed editor")}</span>
      )}
      <span className="theme-text-faint"> · </span>
    </>
  );
}

function ArticleLinks({
  articles,
}: {
  articles: ArticleRecentChange["articles"];
}) {
  return articles.map((touched, index) => (
    <span key={touched.slug}>
      {index > 0 ? <span className="theme-text-faint">, </span> : null}
      <SmartLink
        href={publicHref.substance(touched.slug)}
        className={targetClassName}
      >
        {touched.title}
      </SmartLink>
    </span>
  ));
}

/** Joins a run of edits that share an author and a note, such as one correction made to many articles. */
function foldRepeatedChanges(changes: ArticleRecentChange[]): ArticleRecentChange[] {
  const rows: ArticleRecentChange[] = [];
  for (let start = 0; start < changes.length; ) {
    const first = changes[start];
    let end = start + 1;
    while (
      first.kind === "bulk" &&
      first.detail &&
      changes[end]?.detail === first.detail &&
      changes[end].contributor?.href === first.contributor?.href
    ) {
      end += 1;
    }
    const run = changes.slice(start, end);
    const articles = [
      ...new Map(
        run.flatMap((change) => change.articles).map((touched) => [touched.slug, touched]),
      ).values(),
    ];
    if (run.length > 1 && articles.length > NAMED_SIBLINGS) {
      rows.push({ ...first, articles, hasDiff: false });
    } else {
      rows.push(...run);
    }
    start = end;
  }
  return rows;
}

function RecentChangeRow({
  change,
  article,
  hideArticleNames,
}: {
  change: ArticleRecentChange;
  article: RecentChangesListProps["article"];
  hideArticleNames: boolean;
}) {
  const t = useT();
  const [isDiffExpanded, setIsDiffExpanded] = useState(false);
  const hasDiff = change.kind !== "source" && change.hasDiff;
  const isBulk = change.kind === "bulk";
  const showsArticles = !article && !hideArticleNames && change.articles.length > 0;
  const hasLongList = isBulk && showsArticles && change.articles.length > NAMED_SIBLINGS;
  const diffId = `recent-change-diff-${change.id}`;
  const siblings = article
    ? change.articles.filter((touched) => touched.slug !== change.subjectSlug)
    : [];
  const named = siblings.slice(0, NAMED_SIBLINGS);
  const siblingTotal = change.siblingTotal ?? siblings.length;
  const primary = article
    ? null
    : ((change.subjectSlug
        ? change.articles.find((touched) => touched.slug === change.subjectSlug)
        : change.articles[0]) ?? null);
  const hrefBase = article
    ? ""
    : primary
      ? publicHref.substance(primary.slug)
      : "";
  const citations: CitationContext = article
    ? article.citations
    : { numbers: {}, hrefBase };

  return (
    <li>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 py-2.5 sm:grid-cols-[max(3.25rem,5ch)_minmax(0,1fr)_auto]">
        <ChangeTime createdAt={change.createdAt} />
        <p className="theme-text-secondary col-span-full min-w-0 text-sm leading-snug wrap-anywhere sm:col-span-1">
          <ChangeAuthor contributor={change.contributor} />
          {isBulk ? (
            <>
              {showsArticles && !hasLongList ? (
                <>
                  <ArticleLinks articles={change.articles} />
                  <span className="theme-text-faint">: </span>
                </>
              ) : null}
              {hasLongList
                ? (change.detail ?? t(change.message)).replace(/\.$/, "")
                : (change.detail ?? t(change.message))}
              {hasLongList ? (
                <span className="theme-text-faint">
                  {" · "}
                  {t("{{count}} articles", { count: change.articles.length })}
                </span>
              ) : null}
            </>
          ) : (
            <span>{t(change.message)}</span>
          )}
          {isBulk ? null : !article && change.articles.length > 1 ? (
            <>
              <span className="theme-text-faint"> {t("across")} </span>
              <ArticleLinks articles={change.articles} />
            </>
          ) : (
            <>
              {!article && primary && !hideArticleNames ? (
                <>
                  <span className="theme-text-faint"> {t("to")} </span>
                  <SmartLink
                    href={
                      change.section
                        ? `${hrefBase}#${change.section.id}`
                        : hrefBase
                    }
                    className={targetClassName}
                  >
                    {primary.title}
                  </SmartLink>
                </>
              ) : null}
              {change.section && change.kind !== "source" ? (
                <>
                  <span className="theme-text-faint">
                    {" "}
                    {article || hideArticleNames ? t("in") : "›"}{" "}
                  </span>
                  {article || hideArticleNames ? (
                    <a
                      href={`${hrefBase}#${change.section.id}`}
                      className={targetClassName}
                    >
                      {t(change.section.label)}
                    </a>
                  ) : (
                    <span className="theme-text-faint">
                      {t(change.section.label)}
                    </span>
                  )}
                  {change.field ? (
                    <span className="theme-text-faint">
                      {" "}
                      › {fieldLabel(change.field, t)}
                    </span>
                  ) : null}
                </>
              ) : change.field ? (
                <span className="theme-text-faint">
                  {" "}
                  {t("in")} {fieldLabel(change.field, t)}
                </span>
              ) : null}
            </>
          )}
          {change.detail && !isBulk ? (
            <span className="theme-text-faint">
              {": "}
              <span className="theme-text-muted">{change.detail}</span>
            </span>
          ) : null}
          {article && siblings.length > 0 ? (
            <span className="theme-text-faint">
              {" · "}
              {t("also")}{" "}
              <ArticleLinks articles={named} />
              {siblingTotal > named.length
                ? ` ${t("and {{count}} more", { count: siblingTotal - named.length })}`
                : ""}
            </span>
          ) : null}
        </p>
        {hasDiff || hasLongList ? (
          <ExpandButton
            isExpanded={isDiffExpanded}
            onToggle={() => setIsDiffExpanded(!isDiffExpanded)}
            variant="faint"
            ariaControls={isDiffExpanded ? diffId : undefined}
            ariaLabel={
              isDiffExpanded ? t("Hide what changed") : t("Show what changed")
            }
            className="col-start-2 row-start-1 justify-self-end sm:col-start-3"
          />
        ) : null}
      </div>
      {(hasDiff || hasLongList) && isDiffExpanded ? (
        <div
          id={diffId}
          className="theme-public-card-subtle mb-3 space-y-3 rounded-card border px-4 py-3 text-sm wrap-anywhere sm:ml-[4rem]"
        >
          {hasLongList ? (
            <p className="leading-relaxed">
              <ArticleLinks articles={change.articles} />
            </p>
          ) : null}
          {hasDiff ? (
            <HistoryDiff
              entryId={change.id}
              subjectSlug={change.subjectSlug}
              id={`${diffId}-changes`}
              prose={!isBulk}
              citations={citations}
            />
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function RecentChangesList({
  changes,
  article = null,
  hideArticleNames = false,
}: RecentChangesListProps) {
  const t = useT();
  const locale = useUiLocale();
  const days: { label: string; changes: ArticleRecentChange[] }[] = [];
  for (const change of changes) {
    const label = formatChangeDay(change.createdAt, locale);
    const last = days[days.length - 1];
    if (last && last.label === label) {
      last.changes.push(change);
    } else {
      days.push({ label, changes: [change] });
    }
  }

  return (
    <div>
      <p className="theme-text-faint pt-2 text-xs">{t("Times are UTC")}</p>
      {days.map((day) => (
        <section key={day.label} aria-label={day.label}>
          <h3 className="theme-text-faint mt-4 border-b border-dose-border pb-1.5 text-xs tabular-nums">
            {day.label}
          </h3>
          <ol className="divide-y divide-dose-border">
            {(article || hideArticleNames
              ? day.changes
              : foldRepeatedChanges(day.changes)
            ).map((change) => (
              <RecentChangeRow
                key={change.id}
                change={change}
                article={article}
                hideArticleNames={hideArticleNames}
              />
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
