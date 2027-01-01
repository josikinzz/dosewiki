"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Icon } from "@/components/common/Icon";
import { countActiveTaxonomyFilters } from "@/features/effects/gallery/galleryFilters";
import { UNDATED_YEAR_LABEL } from "@/features/effects/gallery/galleryModel";
import {
  UNDATED_YEAR_FILTER,
  type GalleryTaxonomyFilterState,
  type GalleryTypeFilter,
  type GalleryYearFilter,
} from "@/features/effects/gallery/galleryTypes";
import {
  MEDIA_LABEL,
  MEDIA_OPTIONS,
  TAXONOMY_FILTER_CHIP_LABELS as CHIP_LABELS,
  TAXONOMY_FILTER_OPTIONS as OPTIONS,
  type TaxonomyFilterKey as FilterKey,
  type TaxonomyFilterOption as FilterOption,
} from "../replicationVocabulary";
import { useT, type Translate } from "@/i18n/client";
import { cn } from "@/lib/utils";
import {
  CONTROL_TRIGGER_CHEVRON_CLASS,
  CONTROL_TRIGGER_CLASS,
  CONTROL_TRIGGER_LABEL_CLASS,
} from "@/components/ui/controlBarTrigger";

const loadPanel = () => import("./ReplicationTaxonomyFiltersPanel");
const ReplicationTaxonomyFiltersPanel = dynamic(loadPanel, { ssr: false });

const ACTIVE_CHIP_ITEM_CLASS = "theme-feedback-enter min-w-0 max-w-full";
const ACTIVE_CHIP_CLASS =
  "h-auto min-h-8 max-w-full min-w-0 justify-between gap-1.5 whitespace-normal px-3 py-1 text-start text-xs [@media(pointer:coarse)]:min-h-11";
const ACTIVE_CHIP_LABEL_CLASS = "min-w-0 break-words [overflow-wrap:anywhere]";

function mediaValueLabel(type: GalleryTypeFilter): string {
  return MEDIA_OPTIONS.find((option) => option.value === type)?.label ?? type;
}

function yearValueLabel(year: GalleryYearFilter, translate: Translate): string {
  if (year === UNDATED_YEAR_FILTER) return translate(UNDATED_YEAR_LABEL);
  const [from, to] = year.split("-");
  return to === undefined ? from : `${from}\u2013${to}`;
}

export interface ReplicationTaxonomyFiltersProps {
  filters: GalleryTaxonomyFilterState;
  onChange: (filters: GalleryTaxonomyFilterState) => void;
  type: GalleryTypeFilter;
  onTypeChange: (type: GalleryTypeFilter) => void;
  year: GalleryYearFilter;
  onClear: () => void;
  drugOptions: ReadonlyArray<FilterOption>;
  effectOptions: ReadonlyArray<FilterOption>;
  className?: string;
}

export function ReplicationTaxonomyFilters({
  filters,
  onChange,
  type,
  onTypeChange,
  year,
  onClear,
  drugOptions,
  effectOptions,
  className,
}: ReplicationTaxonomyFiltersProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const activeCount =
    countActiveTaxonomyFilters(filters) +
    (type === "all" ? 0 : 1) +
    (year === "all" ? 0 : 1);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="secondary" shape="pill"
          size="auto"
          className={cn("relative", CONTROL_TRIGGER_CLASS, className)}
          onPointerEnter={() => void loadPanel()}
          onFocus={() => void loadPanel()}
          aria-label={
            activeCount > 0
              ? t("Filters, {{count}} active", { count: activeCount })
              : t("Filters")
          }
          title={
            activeCount > 0
              ? t("Filters, {{count}} active", { count: activeCount })
              : t("Filters")
          }
        >
          <Icon
            icon="lucide:sliders-horizontal"
            className={cn(
              "h-4 w-4 shrink-0",
              activeCount > 0 && "text-dose-accent-strong",
            )}
            aria-hidden
          />
          <span className={CONTROL_TRIGGER_LABEL_CLASS}>
            {activeCount > 0
              ? t("Filters · {{count}}", { count: activeCount })
              : t("Filters")}
          </span>
          <Icon
            icon="lucide:chevron-down"
            className={CONTROL_TRIGGER_CHEVRON_CLASS}
            aria-hidden
          />
          {activeCount > 0 ? (
            <span
              aria-hidden
              className="absolute right-0.5 top-0.5 min-w-4 rounded-full bg-dose-surface-muted px-1 text-2xs font-semibold leading-4 text-dose-accent-strong md:hidden"
            >
              {activeCount}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={8}
        className="flex max-h-[min(var(--radix-popover-content-available-height),38rem)] w-[calc(100vw-1rem)] flex-col overflow-hidden p-0 sm:w-80"
      >
        <ReplicationTaxonomyFiltersPanel
          filters={filters}
          onChange={onChange}
          type={type}
          onTypeChange={onTypeChange}
          onClear={onClear}
          onDone={() => setOpen(false)}
          activeCount={activeCount}
          drugOptions={drugOptions}
          effectOptions={effectOptions}
        />
      </PopoverContent>
    </Popover>
  );
}

export interface ReplicationActiveFilterChipsProps {
  filters: GalleryTaxonomyFilterState;
  onChange: (filters: GalleryTaxonomyFilterState) => void;
  type: GalleryTypeFilter;
  onTypeChange: (type: GalleryTypeFilter) => void;
  year: GalleryYearFilter;
  onYearChange: (year: GalleryYearFilter) => void;
  drugOptions: ReadonlyArray<FilterOption>;
  effectOptions: ReadonlyArray<FilterOption>;
  className?: string;
}

export function ReplicationActiveFilterChips({
  filters,
  onChange,
  type,
  onTypeChange,
  year,
  onYearChange,
  drugOptions,
  effectOptions,
  className,
}: ReplicationActiveFilterChipsProps) {
  const t = useT();
  const active = (Object.keys(OPTIONS) as FilterKey[]).filter(
    (key) => filters[key] !== "all",
  );
  if (active.length === 0 && type === "all" && year === "all") return null;

  const valueLabel = (key: FilterKey): string => {
    const value = filters[key];
    const pool =
      key === "drug"
        ? drugOptions
        : key === "effect"
        ? effectOptions
        : OPTIONS[key];
    return t(pool.find((option) => option.value === value)?.label ?? value);
  };

  return (
    <ul className={cn("flex min-w-0 max-w-full flex-wrap items-center gap-1.5", className)}>
      {type === "all" ? null : (
        <li className={ACTIVE_CHIP_ITEM_CLASS}>
          <Button
            type="button"
            variant="secondary" shape="pill"
            size="pill"
            aria-label={t("Remove {{filter}} filter: {{value}}", {
              filter: t(MEDIA_LABEL),
              value: t(mediaValueLabel(type)),
            })}
            onClick={() => onTypeChange("all")}
            className={ACTIVE_CHIP_CLASS}
          >
            <span className={ACTIVE_CHIP_LABEL_CLASS} aria-hidden>
              <span className="theme-text-faint">
                {t("{{label}}:", { label: t(MEDIA_LABEL) })}
              </span>{" "}
              <span className="font-medium">
                {t(mediaValueLabel(type))}
              </span>
            </span>
            <Icon icon="lucide:x" className="h-3 w-3 shrink-0" aria-hidden />
          </Button>
        </li>
      )}
      {year === "all" ? null : (
        <li className={ACTIVE_CHIP_ITEM_CLASS}>
          <Button
            type="button"
            variant="secondary" shape="pill"
            size="pill"
            aria-label={t("Remove year filter: {{value}}", {
              value: yearValueLabel(year, t),
            })}
            onClick={() => onYearChange("all")}
            className={ACTIVE_CHIP_CLASS}
          >
            <span className={ACTIVE_CHIP_LABEL_CLASS} aria-hidden>
              <span className="theme-text-faint">
                {t("Year:")}
              </span>{" "}
              <span className="font-medium">
                {yearValueLabel(year, t)}
              </span>
            </span>
            <Icon icon="lucide:x" className="h-3 w-3 shrink-0" aria-hidden />
          </Button>
        </li>
      )}
      {active.map((key) => (
        <li key={key} className={ACTIVE_CHIP_ITEM_CLASS}>
          <Button
            type="button"
            variant="secondary" shape="pill"
            size="pill"
            aria-label={t("Remove {{filter}} filter: {{value}}", {
              filter: t(CHIP_LABELS[key]),
              value: valueLabel(key),
            })}
            onClick={() =>
              onChange({ ...filters, [key]: "all" } as GalleryTaxonomyFilterState)
            }
            className={ACTIVE_CHIP_CLASS}
          >
            <span className={ACTIVE_CHIP_LABEL_CLASS} aria-hidden>
              <span className="theme-text-faint">
                {t("{{label}}:", { label: t(CHIP_LABELS[key]) })}
              </span>{" "}
              <span className="font-medium">
                {valueLabel(key)}
              </span>
            </span>
            <Icon icon="lucide:x" className="h-3 w-3 shrink-0" aria-hidden />
          </Button>
        </li>
      ))}
    </ul>
  );
}
