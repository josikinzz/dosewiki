"use client";

import { useEffect, useLayoutEffect, useMemo, useState, memo, useCallback } from "react";
import type { DosageCategoryGroup } from "@/data/builders/library";
import { IndexCard, IndexCardSection, IndexCardList, IndexCardListItem } from "@/components/common/IndexCard";
import { IndexPanelGrid, INDEX_PANEL_STACK_CLASS_NAME } from "@/components/common/IndexPanelLayout";
import { useResponsiveColumnCount } from "@/hooks/useResponsiveColumnCount";
import IndexCategory from "@/features/dev/tools/index-layout/IndexCategory.editor";
import IndexItem from "@/features/dev/tools/index-layout/IndexItem.editor";
import { useT, useUiLocale } from "@/i18n/client";
import { localizedSubstanceName } from "@/i18n/substanceNames";
import { isRtlLocale } from "@/i18n/localeDirection";
import { MIN_COLLAPSIBLE_ITEMS } from "@/components/common/indexCardRules";
import { classSectionHref } from "@/data/config/categoryLinks";
import { sortSubstances, substanceGroupName } from "@/data/config/substanceGroups";
import { balanceSubstanceColumns, reservedCardHeight } from "./substanceGridLayout";

export type CategoryGridGroup = DosageCategoryGroup & { titleHref?: string };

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
  group: CategoryGridGroup;
  listId: string;
  isExpanded: boolean;
  hasGuide: boolean;
  categoryHref?: string;
  onToggle: (key: string, expanded: boolean) => void;
  onSelectCategory?: (key: string) => void;
  onSelectDrug?: (slug: string) => void;
  getDrugHref: (slug: string) => string | undefined;
  tone?: "default" | "dim";
  hideIcon?: boolean;
}

const CategoryGroupCard = memo(function CategoryGroupCard({
  group,
  listId,
  isExpanded,
  hasGuide,
  categoryHref,
  onToggle,
  onSelectCategory,
  onSelectDrug,
  getDrugHref,
  tone,
  hideIcon,
}: CategoryGroupCardProps) {
  const t = useT();
  const locale = useUiLocale();
  const groupName = t(substanceGroupName(group.name));
  const sections = useMemo(() => {
    const visible = group.sections?.filter((section) => section.drugs.length > 0);
    const shown = visible?.length ? visible : [{ name: undefined, drugs: group.drugs }];
    return shown.map(({ name, drugs }) => ({
      name,
      title: name && t(substanceGroupName(name)),
      drugs: sortSubstances(drugs, locale),
    }));
  }, [group, locale, t]);
  const countLabel = group.total === 1 ? t("1 substance") : t("{{count}} substances", { count: group.total });

  return (
    <IndexCard
      title={groupName}
      icon={group.icon}
      count={group.total}
      countLabel={countLabel}
      expanded={isExpanded}
      onExpandedChange={(open) => onToggle(group.key, open)}
      contentId={listId}
      titleHref={group.titleHref ?? categoryHref}
      titleLinkLabel={categoryHref ? (hasGuide ? t("Class guide") : t("Class list")) : undefined}
      onTitleClick={onSelectCategory ? () => onSelectCategory(group.key) : undefined}
      copySections={sections.map((section) => ({
        title: section.title,
        items: section.drugs.map((drug) => localizedSubstanceName(locale, drug.slug, drug.name)),
      }))}
      toggleLabel={isExpanded
        ? t("Collapse {{category}} category", { category: groupName })
        : t("Expand {{category}} category", { category: groupName })}
      tone={tone}
      hideIcon={hideIcon || group.hideIcon}
      actions={<IndexCategory group={group} />}
    >
      {group.total === 0 ? (
        <p className="py-2 ps-1 text-sm italic theme-text-faint">
          {t("No missing substances right now.")}
        </p>
      ) : sections.map((section, index) => (
        <IndexCardSection
          key={section.name ?? index}
          title={section.title}
          titleHref={section.name && classSectionHref(section.name, categoryHref)}
          parentTitle={groupName}
          count={section.drugs.length}
        >
          <IndexCardList>
            {section.drugs.map((drug) => {
              const displayName = localizedSubstanceName(locale, drug.slug, drug.name);
              const retainedLatin = isRtlLocale(locale) && displayName === drug.name;
              return (
                <IndexCardListItem
                  key={drug.slug}
                  label={displayName}
                  labelLang={retainedLatin ? "en" : undefined}
                  labelDir={retainedLatin ? "ltr" : undefined}
                  href={getDrugHref(drug.slug)}
                  slug={drug.slug}
                  onSelect={onSelectDrug}
                  actions={<IndexItem slug={drug.slug} name={drug.name} />}
                />
              );
            })}
          </IndexCardList>
        </IndexCardSection>
      ))}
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
    if (!foldKey) return;
    // Reveal the linked section without overwriting saved folds just by visiting.
    const revealTarget = () => {
      const key = window.location.hash.match(/^#(.+)-list-heading$/)?.[1];
      if (!key) return;
      setFolds((current) => current.expanded[key] === false
        ? { expanded: { ...current.expanded, [key]: true } }
        : current);
    };
    setFolds({ expanded: readCategoryFolds(foldKey) });
    revealTarget();
    window.addEventListener("hashchange", revealTarget);
    return () => window.removeEventListener("hashchange", revealTarget);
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
  groups: CategoryGridGroup[];
  idPrefix?: string;
  onSelectDrug?: (slug: string) => void;
  onSelectCategory?: (categoryKey: string) => void;
  drugHrefPrefix?: string;
  categoryHrefPrefix?: string;
  linkableDrugSlugs?: readonly string[];
  defaultExpanded?: boolean;
  hideEmptyGroups?: boolean;
  limitColumns?: boolean;
  maxColumns?: number;
  /** "start" lines the cards up with left-aligned prose. */
  align?: "center" | "start";
  columnLayout?: ColumnLayoutTable;
  getCardTone?: (group: DosageCategoryGroup) => "default" | "dim";
  hideCardIcons?: boolean;
  deferCardsAfter?: number;
  substanceView?: string;
  guideKeys?: readonly string[];
}

export function CategoryGrid({
  groups,
  idPrefix = "",
  onSelectDrug,
  onSelectCategory,
  drugHrefPrefix,
  categoryHrefPrefix,
  linkableDrugSlugs,
  defaultExpanded = true,
  hideEmptyGroups = false,
  limitColumns,
  maxColumns,
  align = "center",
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

  const nonEmptyColumns = Array.from({ length: columnCount })
    .map((_, index) => ({ index, groups: groupsByColumn.get(index) ?? [] }))
    .filter((column) => column.groups.length > 0);

  if (nonEmptyColumns.length === 0) {
    return null;
  }

  return (
    <IndexPanelGrid ref={panelRef} columns={nonEmptyColumns.length} gate={columnGate} align={align} padded={align === "center"}>
      {nonEmptyColumns.map((column) => (
        <div key={column.index} className={INDEX_PANEL_STACK_CLASS_NAME}>
          {column.groups.map((group, cardIndex) => {
            const isExpanded = group.total < MIN_COLLAPSIBLE_ITEMS || (expanded[group.key] ?? defaultExpanded);
            const categoryHref = categoryHrefPrefix ? `${categoryHrefPrefix}${group.key}` : undefined;
            const card = (
              <CategoryGroupCard
                key={group.key}
                group={group}
                isExpanded={isExpanded}
                listId={`${idPrefix}${group.key}-list`}
                hasGuide={guideKeys?.includes(group.key) ?? false}
                categoryHref={categoryHref}
                onToggle={handleToggle}
                onSelectCategory={onSelectCategory}
                onSelectDrug={onSelectDrug}
                getDrugHref={getDrugHref}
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
