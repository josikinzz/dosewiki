"use client";

import { useEffect, useRef } from "react";

import { Icon, type IconName } from "@/components/common/Icon";
import {
  INDEX_PANEL_STACK_CLASS_NAME,
  IndexPanelGrid,
} from "@/components/common/IndexPanelLayout";
import { SearchEmptyState } from "@/components/common/SearchEmptyState";
import { StateCard } from "@/components/common/StateCard";
import { icons } from "@/utils/iconNames";
import {
  CONTROL_MENU_ITEM_CLASS,
  CONTROL_TRIGGER_CHEVRON_CLASS,
  CONTROL_SEARCH_CLASS,
  CONTROL_TRIGGER_CLASS,
  CONTROL_TRIGGER_LABEL_CLASS,
} from "@/components/ui/controlBarTrigger";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { msg, useT } from "@/i18n/client";
import { cn } from "@/lib/utils";
import type { ReportViewMode } from "@/types/tripReport";
import type { PublicRouteEmptyState } from "@server/next/publicRouteOutcomes";
import { REPORTS_INDEX_DEFAULT_VIEW, type ReportsIndexView } from "@/utils/indexViewRoutes";
import {
  REPORTS_TOOLBAR_CLASS,
  REPORTS_TOOLBAR_SEARCH_CLASS,
  ReportLetterJump,
  SortMenu,
  SubstanceFilterControl,
} from "./TripReportsControls";
import { ReportShelf, SubmitReportLink } from "./TripReportsPresentation";
import { useTripReportsExplorer } from "./useTripReportsExplorer";
import type { ReportBrowsePage } from "../domain/reportBrowsePage";

interface TripReportsExplorerProps {
  browsingPage: ReportBrowsePage;
  substanceLinks: Record<string, string>;
  locale?: string;
  reportHrefPrefix?: string;
  emptyState?: PublicRouteEmptyState;
  initialView?: ReportsIndexView;
}

const MODE_LABEL: Record<ReportViewMode, string> = {
  substance: msg("By substance"),
  title: msg("By title"),
  author: msg("By author"),
};

const MODE_ICON: Record<ReportViewMode, IconName> = {
  substance: icons.substanceIndex,
  title: "lucide:layout-list",
  author: "lucide:user",
};

export function TripReportsExplorer({
  browsingPage,
  substanceLinks,
  locale,
  reportHrefPrefix,
  emptyState,
  initialView = REPORTS_INDEX_DEFAULT_VIEW,
}: TripReportsExplorerProps) {
  const t = useT();
  const resultsRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const summaryRef = useRef<HTMLParagraphElement>(null);
  const {
    authorCount,
    clearNarrowing,
    columnGate,
    handleQueryChange,
    handleSortChange,
    handleSubstanceChange,
    handleViewModeChange,
    isNarrowed,
    panelRef,
    query,
    reportHref,
    searchInputRef,
    setShelfOverrides,
    shelfColumns,
    isShelfExpanded,
    groupFacets,
    loadSerial,
    revealGroup,
    setRevealGroup,
    jumpToGroup,
    sort,
    substanceFilter,
    substanceOptions,
    viewMode,
    visibleReports,
    total, filteredTotal, loading, failed, retry,
  } = useTripReportsExplorer(browsingPage, initialView, reportHrefPrefix, locale);
  const previousReports = useRef(visibleReports);
  const renderedGroupCount = shelfColumns.reduce((sum, column) => sum + column.length, 0);

  useEffect(() => {
    const root = rootRef.current;
    const controls = controlsRef.current;
    if (!root || !controls || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      root.style.setProperty("--reports-controls-height", `${controls.offsetHeight}px`);
    });
    observer.observe(controls);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!loadSerial) return;
    const summary = summaryRef.current;
    const controls = controlsRef.current;
    if (!summary || !controls) return;
    const controlsBottom = controls.getBoundingClientRect().bottom;
    const offset = summary.getBoundingClientRect().top - controlsBottom - 8;
    if (offset < 0) {
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollBy({ top: offset, behavior: reducedMotion ? "auto" : "smooth" });
    }
  }, [loadSerial]);

  useEffect(() => {
    if (!revealGroup || loading) return;
    const target = document.getElementById(revealGroup);
    if (!target) return;
    setRevealGroup(null);
    target.scrollIntoView({ block: "start" });
    const focusTarget = target.querySelector<HTMLElement>("[data-index-card-disclosure]") ?? target.querySelector("h2");
    focusTarget?.focus({ preventScroll: true });
  }, [revealGroup, loading, visibleReports, setRevealGroup]);

  useEffect(() => {
    const results = resultsRef.current;
    if (!results) return;
    results.style.minHeight = loading ? `${results.offsetHeight}px` : "";
  }, [loading]);

  useEffect(() => {
    const previous = previousReports.current;
    previousReports.current = visibleReports;
    const results = resultsRef.current;
    if (!results || previous === visibleReports || typeof results.animate !== "function") return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotion.matches) return;

    const animation = results.animate(
      [{ opacity: 0, transform: "translateY(2px)" }, { opacity: 1, transform: "translateY(0)" }],
      { duration: 180, easing: "cubic-bezier(0.25, 1, 0.5, 1)" },
    );
    const cancel = () => animation.cancel();
    reducedMotion.addEventListener("change", cancel);
    return () => {
      cancel();
      reducedMotion.removeEventListener("change", cancel);
    };
  }, [visibleReports]);

  if (total === 0) {
    return (
      <div className="mx-auto w-full max-w-4xl">
        <StateCard
          badge={emptyState?.badge ?? t("No reports yet")}
          badgeVariant="secondary"
          title={emptyState?.title ?? t("No experience reports found")}
          description={
            emptyState?.description ??
            t(
              "There aren’t any public reports yet. Once reports are available, they’ll appear here grouped by substance, title, or author.",
            )
          }
          icon={emptyState?.icon ?? "lucide:file-search"}
          tone="neutral"
        />
      </div>
    );
  }

  return (
    <div ref={rootRef}>
      <div
        ref={controlsRef}
        className="@container sticky top-[calc(var(--site-header-height)+var(--site-header-sticky-gap))] z-20 mx-auto mb-3 w-full max-w-4xl"
        data-nosnippet
      >
        <div
          data-testid="reports-control-bar"
          className={REPORTS_TOOLBAR_CLASS}
        >
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost" shape="pill"
                size="auto"
                className={cn(CONTROL_TRIGGER_CLASS, "group/report-control transition-colors duration-fast data-[state=open]:bg-dose-surface-muted motion-reduce:transition-none md:min-w-[9.75rem] md:w-auto md:[@media(pointer:coarse)]:min-w-[10rem]")}
                aria-label={t("Group by: {{mode}}", { mode: t(MODE_LABEL[viewMode]) })}
                title={t("Group by: {{mode}}", { mode: t(MODE_LABEL[viewMode]) })}
              >
                <Icon icon={MODE_ICON[viewMode]} className="h-4 w-4 shrink-0" aria-hidden />
                <span className={cn(CONTROL_TRIGGER_LABEL_CLASS, "min-w-0 flex-1 truncate text-start")}>{t(MODE_LABEL[viewMode])}</span>
                <Icon
                  icon="lucide:chevron-down"
                  className={cn(CONTROL_TRIGGER_CHEVRON_CLASS, "transition-transform duration-fast group-data-[state=open]/report-control:rotate-180 motion-reduce:transition-none")}
                  aria-hidden
                />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>{t("Group reports")}</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={viewMode}
                onValueChange={(value) => handleViewModeChange(value as ReportViewMode)}
              >
                {(["substance", "title", "author"] as const).map((mode) => (
                  <DropdownMenuRadioItem
                    key={mode}
                    value={mode}
                    className={cn(CONTROL_MENU_ITEM_CLASS, "data-[state=checked]:text-dose-accent-strong")}
                  >
                    {t(MODE_LABEL[mode])}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          <div className={REPORTS_TOOLBAR_SEARCH_CLASS}>
            <Icon
              icon="lucide:search"
              className="theme-text-faint pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
              aria-hidden
            />
            <Input
              ref={searchInputRef}
              type="search"
              inputSize="default"
              defaultValue=""
              onChange={(event) => handleQueryChange(event.target.value)}
              placeholder={t("Search reports…")}
              aria-label={t("Search these reports")}
              className={cn(CONTROL_SEARCH_CLASS, "h-10 pl-9 pr-11 [@media(pointer:coarse)]:h-11 md:h-9")}
            />
            {query ? (
              <Button
                type="button"
                variant="ghost"
                size="auto"
                aria-label={t("Clear search")}
                className="theme-feedback-enter absolute right-0 top-1/2 h-9 w-9 -translate-y-1/2 p-0 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
                onClick={() => {
                  if (searchInputRef.current) {
                    searchInputRef.current.value = "";
                  }
                  handleQueryChange("");
                  searchInputRef.current?.focus();
                }}
              >
                <Icon icon="lucide:x" className="h-4 w-4" aria-hidden />
              </Button>
            ) : null}
          </div>

          {substanceOptions.length > 0 ? (
            <SubstanceFilterControl
              options={substanceOptions}
              active={substanceFilter}
              onSelect={handleSubstanceChange}
              onClear={() => handleSubstanceChange(null)}
            />
          ) : null}

          <SortMenu activeId={sort.id} activeLabel={sort.label} onChange={handleSortChange} />
        </div>
      </div>

      <div className="mx-auto mb-6 flex w-full max-w-4xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2">
        <p
          ref={summaryRef}
          role="status"
          className="theme-text-faint min-h-4 text-xs tabular-nums"
        >
          {isNarrowed
            ? t("{{visible}} of {{total}} reports", {
                visible: filteredTotal,
                total,
              })
            : t("{{reports}} reports · {{substances}} substances · {{authors}} authors", {
                reports: total,
                substances: substanceOptions.length,
                authors: authorCount,
              })}
        </p>
        <SubmitReportLink />
      </div>

      <div ref={resultsRef} aria-busy={loading}>
      {visibleReports.length === 0 ? (
        <div className="mx-auto flex w-full max-w-4xl flex-col items-center">
          <SearchEmptyState
            headingLevel="h2"
            icon="lucide:list-filter"
            title={t("No reports match")}
            description={t("Nothing in the archive matches {{what}}. Clear it to browse the full index.", {
              what: substanceFilter
                ? query.trim()
                  ? t("{{substance}} and this search", { substance: substanceFilter })
                  : substanceFilter
                : t("this search"),
            })}
          />
          <Button type="button" variant="secondary" shape="pill" size="pill" className="mt-4" onClick={clearNarrowing}>
            {t("Clear filters")}
          </Button>
        </div>
      ) : (
        <>
          {viewMode === "title" && groupFacets.length > 1 ? (
            <ReportLetterJump groups={groupFacets} onJump={jumpToGroup} />
          ) : null}
          <IndexPanelGrid
            ref={panelRef}
            columns={shelfColumns.length}
            gate={columnGate}
            widenSingle={renderedGroupCount === 1}
          >
            {shelfColumns.map((column, index) => (
              <div key={index} className={INDEX_PANEL_STACK_CLASS_NAME}>
                {column.map((group) => (
                  <ReportShelf
                    key={group.anchor}
                    group={group}
                    reportHref={reportHref}
                    substanceLinks={substanceLinks}
                    expanded={isShelfExpanded(group)}
                    onExpandedChange={(next) =>
                      setShelfOverrides((current) => ({ ...current, [group.anchor]: next }))
                    }
                  />
                ))}
              </div>
            ))}
          </IndexPanelGrid>
        </>
      )}
      </div>
      <div className="mx-auto mt-6 flex max-w-4xl flex-col items-center gap-3" aria-live="polite">
        <p role="status" className="min-h-5 text-sm">
          {loading ? <span className="theme-feedback-enter">{t("Loading reports…")}</span> : null}
        </p>
        {failed ? <div role="alert" className="theme-feedback-enter text-center"><p>{t("Unable to load reports.")}</p><Button variant="secondary" shape="pill" onClick={retry}>{t("Retry")}</Button></div> : null}
      </div>
    </div>
  );
}
