"use client";

import { useEffect, useLayoutEffect, useMemo, useState, memo, useCallback } from "react";
import type { DosageCategoryGroup } from "@/data/builders/library";
import { IndexCard, IndexCardSection, IndexCardList, IndexCardListItem } from "@/components/common/IndexCard";
import { IndexPanelGrid, INDEX_PANEL_STACK_CLASS_NAME } from "@/components/common/IndexPanelLayout";
import { useResponsiveColumnCount } from "@/hooks/useResponsiveColumnCount";
import IndexCategory from "@/features/dev/tools/index-layout/IndexCategory.editor";
import IndexItem from "@/features/dev/tools/index-layout/IndexItem.editor";
import { useT } from "@/i18n/client";
import { Icon } from "@/components/common/Icon";
import { TOUCH_PILL } from "@/components/ui/touchTargets";
import { scrollIntoViewRespectingMotion } from "@/utils/navigation";
import { balanceSubstanceColumns, reservedCardHeight, SHOW_RETURN_AFTER_ROWS } from "./substanceGridLayout";

const formatDrugLabel = (drug: DosageCategoryGroup["drugs"][number]) => drug.name;

export type ColumnLayoutTable = Record<number, readonly (readonly string[])[]>;

export function arrangeGroupsByLayout<T extends { key: string }>(
  groups: readonly T[],
  table: ColumnLayoutTable,
  columnCount: number,
): Map<number, T[]> {
  const largestKey = Math.max(...Object.keys(table).map(Number));
  const layout = table[Math.min(columnCount, largestKey)] ?? [];
  const byKey = new Map(groups.map((group) => [group.key, group]));
  const columns = new Map<number, T[]>();
  for (let i = 0; i < columnCount; i++) {
    columns.set(i, []);
  }
  layout.forEach((keys, index) => {
    if (index >= columnCount) return;
    const column = columns.get(index)!;
    for (const key of keys) {
      const group = byKey.get(key);
      if (group) {
        column.push(group);
        byKey.delete(key);
      }
    }
  });
  for (const group of byKey.values()) {
    let target = 0;
    for (let i = 1; i < columnCount; i++) {
      if (columns.get(i)!.length < columns.get(target)!.length) target = i;
    }
    columns.get(target)!.push(group);
  }
  return columns;
}

interface CategoryGroupCardProps {
  group: DosageCategoryGroup;
  isExpanded: boolean;
  copyState: "idle" | "copied" | "error";
  substance: boolean;
  hasGuide: boolean;
  isCategorySelectable: boolean;
  categoryHref?: string;
  onToggle: (key: string, expanded: boolean) => void;
  onCopy: (group: DosageCategoryGroup) => void;
  onSelectCategory: (key: string) => void;
  onSelectDrug?: (slug: string) => void;
  getDrugHref: (slug: string) => string | undefined;
  formatLabel: (drug: DosageCategoryGroup["drugs"][number]) => string;
  tone?: "default" | "dim";
  hideIcon?: boolean;
}

const CategoryGroupCard = memo(function CategoryGroupCard({
  group,
  isExpanded,
  copyState,
  substance,
  hasGuide,
  isCategorySelectable,
  categoryHref,
  onToggle,
  onCopy,
  onSelectCategory,
  onSelectDrug,
  getDrugHref,
  formatLabel,
  tone,
  hideIcon,
}: CategoryGroupCardProps) {
  const t = useT();
  const groupName = t(group.name);
  const toggleLabel = isExpanded
    ? t("Collapse {{category}} category", { category: groupName })
    : t("Expand {{category}} category", { category: groupName });
  const listId = `${group.key}-list`;
  const visibleSections = (group.sections ?? []).filter((section) => section.drugs.length > 0);
  const hasSections = visibleSections.length > 0;

  return (
    <IndexCard
      substance={substance}
      hasGuide={hasGuide}
      title={groupName}
      icon={group.icon}
      count={group.total}
      expanded={isExpanded}
      onExpandedChange={(open) => onToggle(group.key, open)}
      contentId={listId}
      titleHref={isCategorySelectable ? categoryHref : undefined}
      onTitleClick={
        isCategorySelectable && !categoryHref
          ? () => onSelectCategory(group.key)
          : undefined
      }
      onIconClick={() => void onCopy(group)}
      iconActionLabel={t("Copy {{category}} list to clipboard", { category: groupName })}
      iconActiveState={copyState === "copied"}
      copyState={copyState}
      toggleLabel={toggleLabel}
      tone={tone}
      hideIcon={hideIcon || group.hideIcon}
      actions={<IndexCategory group={group} />}
    >
      {group.total === 0 ? (
        <p className="py-2 pl-1 text-sm italic theme-text-faint">
          {t("No missing substances right now.")}
        </p>
      ) : hasSections ? (
        <div className={substance ? "space-y-5" : "space-y-6 pt-1"}>
          {visibleSections.map((section, index) => (
            <IndexCardSection
              key={section.name ?? `section-${index}`}
              substance={substance}
              title={section.name == null ? section.name : t(section.name)}
              count={section.drugs.length}
              showDivider={!substance && index > 0}
            >
              <IndexCardList>
                {section.drugs.map((drug) => (
                  <IndexCardListItem
                    key={drug.slug}
                    label={formatLabel(drug)}
                    href={getDrugHref(drug.slug)}
                    slug={drug.slug}
                    onSelect={onSelectDrug}
                    actions={<IndexItem slug={drug.slug} name={drug.name} />}
                  />
                ))}
              </IndexCardList>
            </IndexCardSection>
          ))}
        </div>
      ) : (
        <div className={substance ? undefined : "pt-1"}>
          <IndexCardList>
            {group.drugs.map((drug) => (
              <IndexCardListItem
                key={drug.slug}
                label={formatLabel(drug)}
                href={getDrugHref(drug.slug)}
                slug={drug.slug}
                onSelect={onSelectDrug}
                actions={<IndexItem slug={drug.slug} name={drug.name} />}
              />
            ))}
          </IndexCardList>
        </div>
      )}
      {substance && group.drugs.length >= SHOW_RETURN_AFTER_ROWS && (
        <button
          type="button"
          className={`theme-focus-ring theme-text-muted mt-2 inline-flex min-h-9 max-w-full cursor-pointer items-center gap-1.5 rounded-control px-2 text-start text-xs underline-offset-4 hover:underline ${TOUCH_PILL}`}
          onClick={() => {
            const heading = document.getElementById(`${listId}-heading`);
            if (heading) {
              heading.focus({ preventScroll: true });
              scrollIntoViewRespectingMotion(heading);
            }
          }}
        >
          <Icon icon="lucide:arrow-up" size={14} className="shrink-0" />
          {t("Back to {{category}}", { category: groupName })}
        </button>
      )}
    </IndexCard>
  );
});

type CategoryFolds = { expanded: Record<string, boolean>; saveTo?: string };

function readCategoryFolds(key: string): Record<string, boolean> {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(key) ?? "{}");
    if (saved && typeof saved === "object" && !Array.isArray(saved)) {
      return Object.fromEntries(Object.entries(saved).filter(([, open]) => typeof open === "boolean"));
    }
  } catch {
    // Missing or inaccessible preferences leave the default layout intact.
  }
  return {};
}

function useCategoryFolds(groups: DosageCategoryGroup[], view?: string) {
  const groupKeys = useMemo(() => new Set(groups.map((group) => group.key)), [groups]);
  const [folds, setFolds] = useState<CategoryFolds>({ expanded: {} });
  const foldKey = view && `dosewiki:index-folds:${view}`;

  useLayoutEffect(() => {
    if (foldKey) setFolds({ expanded: readCategoryFolds(foldKey) });
  }, [foldKey]);

  useEffect(() => {
    setFolds((previous) => {
      const staleKeys = Object.keys(previous.expanded).filter((key) => !groupKeys.has(key));
      if (staleKeys.length === 0) return previous;
      const expanded = { ...previous.expanded };
      for (const key of staleKeys) delete expanded[key];
      return { ...previous, expanded };
    });
  }, [groupKeys]);

  // Only persist user changes, under the view where the action occurred.
  const handleToggle = useCallback((key: string, open: boolean) => {
    setFolds(({ expanded }) => ({ expanded: { ...expanded, [key]: open }, saveTo: foldKey }));
  }, [foldKey]);

  useEffect(() => {
    if (!folds.saveTo) return;
    try {
      sessionStorage.setItem(folds.saveTo, JSON.stringify(folds.expanded));
    } catch {
      // A blocked session store should never prevent expanding a list.
    }
  }, [folds]);

  return { expanded: folds.expanded, handleToggle };
}

interface CategoryGridProps {
  groups: DosageCategoryGroup[];
  onSelectDrug?: (slug: string) => void;
  onSelectCategory?: (categoryKey: string) => void;
  drugHrefPrefix?: string;
  categoryHrefPrefix?: string;
  linkableDrugSlugs?: readonly string[];
  defaultExpanded?: boolean;
  hideEmptyGroups?: boolean;
  limitColumns?: boolean;
  maxColumns?: number;
  columnLayout?: ColumnLayoutTable;
  getCardTone?: (group: DosageCategoryGroup) => "default" | "dim";
  hideCardIcons?: boolean;
  deferCardsAfter?: number;
  substanceView?: string;
  guideKeys?: readonly string[];
}

export function CategoryGrid({
  groups,
  onSelectDrug,
  onSelectCategory,
  drugHrefPrefix,
  categoryHrefPrefix,
  linkableDrugSlugs,
  defaultExpanded = true,
  hideEmptyGroups = false,
  limitColumns,
  maxColumns,
  columnLayout,
  getCardTone,
  hideCardIcons = false,
  deferCardsAfter,
  substanceView,
  guideKeys,
}: CategoryGridProps) {
  const { count: columnCount, gate: columnGate, ref: panelRef } = useResponsiveColumnCount({ limitColumns, maxColumns });

  const visibleGroups = useMemo(() => {
    if (!hideEmptyGroups) {
      return groups;
    }
    return groups.filter((group) => {
      if (group.total > 0) {
        return true;
      }
      const sections = group.sections ?? [];
      return sections.some((section) => section.drugs.length > 0);
    });
  }, [groups, hideEmptyGroups]);

  const groupsByColumn = useMemo(() => {
    if (columnLayout) {
      return arrangeGroupsByLayout(visibleGroups, columnLayout, columnCount);
    }
    if (substanceView) return balanceSubstanceColumns(visibleGroups, columnCount);
    const columns = new Map<number, DosageCategoryGroup[]>();

    for (let i = 0; i < columnCount; i++) {
      columns.set(i, []);
    }

    visibleGroups.forEach((group, index) => {
      const targetColumn =
        group.columns && group.columns[String(columnCount)] !== undefined
          ? group.columns[String(columnCount)] % columnCount
          : group.column !== undefined
            ? group.column % columnCount
            : index % columnCount;
      columns.get(targetColumn)?.push(group);
    });

    return columns;
  }, [visibleGroups, columnCount, columnLayout, substanceView]);

  const { expanded, handleToggle } = useCategoryFolds(visibleGroups, substanceView);
  const [copy, setCopy] = useState<{ key: string; state: "copied" | "error" } | null>(null);

  useEffect(() => {
    if (!copy) {
      return;
    }

    const timeout = window.setTimeout(() => {
      setCopy(null);
    }, 2000);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [copy]);

  const buildMarkdownForGroup = (group: DosageCategoryGroup) => {
    const lines: string[] = [`### ${group.name}`];
    const sections = (group.sections ?? []).filter(
      (section) => section.drugs.length > 0,
    );

    if (sections.length > 0) {
      sections.forEach((section) => {
        lines.push("");
        if (section.name) {
          lines.push(`#### ${section.name}`);
        }
        section.drugs.forEach((drug) => {
          lines.push(`- ${formatDrugLabel(drug)}`);
        });
      });
    } else if (group.drugs.length > 0) {
      lines.push("");
      group.drugs.forEach((drug) => {
        lines.push(`- ${formatDrugLabel(drug)}`);
      });
    } else {
      lines.push("", "- _No substances_");
    }

    return lines.join("\n");
  };

  const writeToClipboard = async (text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }

    if (typeof document === "undefined") {
      return false;
    }

    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "absolute";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);

    const selection = document.getSelection?.();
    const previousRange = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;

    const previouslyFocused = document.activeElement;
    textarea.select();

    let successful = false;
    try {
      successful = document.execCommand("copy");
    } catch {
      successful = false;
    }

    document.body.removeChild(textarea);
    if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus({ preventScroll: true });

    if (selection) {
      selection.removeAllRanges();
      if (previousRange) {
        selection.addRange(previousRange);
      }
    }

    return successful;
  };

  const handleCopyGroup = useCallback(async (group: DosageCategoryGroup) => {
    try {
      const markdown = buildMarkdownForGroup(group);
      const copied = await writeToClipboard(markdown);
      setCopy({ key: group.key, state: copied ? "copied" : "error" });
    } catch {
      setCopy({ key: group.key, state: "error" });
    }
  }, []);

  const handleSelectCategory = useCallback((key: string) => {
    onSelectCategory?.(key);
  }, [onSelectCategory]);

  const linkableDrugSlugSet = useMemo(
    () => (linkableDrugSlugs ? new Set(linkableDrugSlugs) : null),
    [linkableDrugSlugs],
  );

  const getDrugHref = useCallback(
    (slug: string) =>
      drugHrefPrefix && (!linkableDrugSlugSet || linkableDrugSlugSet.has(slug))
        ? `${drugHrefPrefix}${slug}`
        : undefined,
    [drugHrefPrefix, linkableDrugSlugSet],
  );

  const getCategoryHref = useCallback(
    (key: string) => categoryHrefPrefix ? `${categoryHrefPrefix}${key}` : undefined,
    [categoryHrefPrefix],
  );

  const memoizedFormatDrugLabel = useCallback(
    (drug: DosageCategoryGroup["drugs"][number]) => formatDrugLabel(drug),
    []
  );

  const isCategorySelectable = Boolean(onSelectCategory || categoryHrefPrefix);

  const nonEmptyColumns = Array.from({ length: columnCount })
    .map((_, index) => ({ index, groups: groupsByColumn.get(index) ?? [] }))
    .filter((column) => column.groups.length > 0);

  if (nonEmptyColumns.length === 0) {
    return null;
  }

  return (
    <IndexPanelGrid ref={panelRef} columns={nonEmptyColumns.length} gate={columnGate}>
      {nonEmptyColumns.map((column) => (
        <div key={column.index} className={INDEX_PANEL_STACK_CLASS_NAME}>
          {column.groups.map((group, cardIndex) => {
            const isExpanded = (Boolean(substanceView) && group.total <= 3) || (expanded[group.key] ?? defaultExpanded);
            const categoryHref = getCategoryHref(group.key);
            const card = (
              <CategoryGroupCard
                key={group.key}
                group={group}
                isExpanded={isExpanded}
                copyState={copy?.key === group.key ? copy.state : "idle"}
                substance={Boolean(substanceView)}
                hasGuide={guideKeys?.includes(group.key) ?? false}
                isCategorySelectable={isCategorySelectable}
                categoryHref={categoryHref}
                onToggle={handleToggle}
                onCopy={handleCopyGroup}
                onSelectCategory={handleSelectCategory}
                onSelectDrug={onSelectDrug}
                getDrugHref={getDrugHref}
                formatLabel={memoizedFormatDrugLabel}
                tone={getCardTone?.(group)}
                hideIcon={hideCardIcons}
              />
            );
            return deferCardsAfter !== undefined && cardIndex >= deferCardsAfter ? (
              <div
                key={group.key}
                className="theme-offscreen-defer -mx-2 px-2 [@media(pointer:coarse)]:[--substance-row-min:2.75rem]"
                style={substanceView ? {
                  containIntrinsicBlockSize: reservedCardHeight(group, isExpanded),
                } : undefined}
              >
                {card}
              </div>
            ) : card;
          })}
        </div>
      ))}
    </IndexPanelGrid>
  );
}
