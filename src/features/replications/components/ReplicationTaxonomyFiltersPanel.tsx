"use client";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  GalleryTaxonomyFilterState,
  GalleryTypeFilter,
} from "@/features/effects/gallery/galleryTypes";
import {
  MEDIA_LABEL,
  MEDIA_OPTIONS,
  TAXONOMY_FILTER_CHIP_LABELS as CHIP_LABELS,
  TAXONOMY_FILTER_LABELS as LABELS,
  TAXONOMY_FILTER_OPTIONS as OPTIONS,
  type TaxonomyFilterKey as FilterKey,
  type TaxonomyFilterOption as FilterOption,
} from "../replicationVocabulary";
import { useT } from "@/i18n/client";

const GENERAL_KEYS = ["effect", "viewing", "family", "artistType"] as const;
const TITLE_KEYS = ["drug", "drugClass"] as const;

/** The selects load when a reader first reaches for Filters. */
export default function ReplicationTaxonomyFiltersPanel({
  filters,
  onChange,
  type,
  onTypeChange,
  onClear,
  onDone,
  activeCount,
  drugOptions,
  effectOptions,
}: {
  filters: GalleryTaxonomyFilterState;
  onChange: (filters: GalleryTaxonomyFilterState) => void;
  type: GalleryTypeFilter;
  onTypeChange: (type: GalleryTypeFilter) => void;
  onClear: () => void;
  onDone: () => void;
  activeCount: number;
  drugOptions: ReadonlyArray<FilterOption>;
  effectOptions: ReadonlyArray<FilterOption>;
}) {
  const t = useT();
  const update = (key: FilterKey, value: string) => {
    onChange({ ...filters, [key]: value } as GalleryTaxonomyFilterState);
  };

  const renderSelect = (key: FilterKey) => (
    <label key={key} className="flex items-center justify-between gap-3">
      <span className="theme-text-secondary min-w-0 flex-1 text-xs font-medium">
        {t(LABELS[key])}
      </span>
      <Select value={filters[key]} onValueChange={(value) => update(key, value)}>
        <SelectTrigger
          selectSize="sm"
          aria-label={t(CHIP_LABELS[key])}
          className="w-40 shrink-0 [@media(pointer:coarse)]:min-h-11"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(key === "drug"
            ? [...OPTIONS.drug, ...drugOptions]
            : key === "effect"
            ? [...OPTIONS.effect, ...effectOptions]
            : OPTIONS[key]
          ).map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {t(option.label)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );

  return (
    <>
    <div
      data-testid="gallery-filter-fields"
      className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain p-4 [scroll-padding-block:1rem]"
    >
    <p className="theme-text-primary text-sm font-semibold">{t("Filter works")}</p>
    <label className="flex items-center justify-between gap-3">
      <span className="theme-text-secondary min-w-0 flex-1 text-xs font-medium">
        {t(MEDIA_LABEL)}
      </span>
      <Select
        value={type}
        onValueChange={(value) => onTypeChange(value as GalleryTypeFilter)}
      >
        <SelectTrigger
          selectSize="sm"
          aria-label={t(MEDIA_LABEL)}
          className="w-40 shrink-0 [@media(pointer:coarse)]:min-h-11"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {MEDIA_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {t(option.label)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>

    {GENERAL_KEYS.map(renderSelect)}

    <fieldset className="space-y-2.5 rounded-card border border-dose-divider p-3">
      <legend className="theme-text-faint px-1 text-xs font-semibold uppercase tracking-[0.14em]">
        {t("Named in the title")}
      </legend>
      {TITLE_KEYS.map(renderSelect)}
    </fieldset>
    </div>

    <div className="theme-overlay-surface shrink-0 space-y-2 border-t px-4 py-2.5">
      <p className="theme-text-faint text-xs">
        {t("Filtering by a tag hides works nobody has tagged yet.")}
      </p>
      <div className="flex items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="[@media(pointer:coarse)]:min-h-11"
          disabled={activeCount === 0}
          onClick={onClear}
        >
          {t("Clear")}
        </Button>
        <Button
          type="button"
          variant="accent"
          size="sm"
          className="[@media(pointer:coarse)]:min-h-11"
          onClick={onDone}
        >
          {t("Done")}
        </Button>
      </div>
    </div>
    </>
  );
}
