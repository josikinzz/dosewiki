"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IndexPanelGrid, INDEX_PANEL_STACK_CLASS_NAME } from "@/components/common/IndexPanelLayout";
import { StateCard } from "@/components/common/StateCard";
import { PublicSegmentedTabs } from "@/components/layout/PublicSegmentedTabs";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { useResponsiveColumnCount } from "@/hooks/useResponsiveColumnCount";
import { useLegacyIndexHashRoute } from "@/hooks/useLegacyIndexHashRoute";
import { useT, useUiLocale } from "@/i18n/client";
import { readerHref } from "@/utils/readerNavigation";
import type { PublicRouteEmptyState } from "@server/next/publicRouteOutcomes";
import { EffectCategoryCard } from "../components/EffectCategoryCard";
import {
  ParentCategoryCard,
  type PreparedParentSubcategory,
} from "../components/ParentCategoryCard";
import { SEIIntroSection } from "../components/SEIIntroSection";
import type { SEIIntroCopy } from "../components/seiIntroCopy";
import {
  FLAT_CATEGORIES,
  PARENT_CATEGORIES,
  TABS,
  UNCATEGORIZED_CATEGORY,
  type ParentCategoryConfig,
  type TabId,
} from "./effectsIndexConfig";
import { EffectsLibraryPanels } from "./EffectsLibraryPanels";
import {
  EFFECT_INDEX_DEFAULT_VIEW,
  EFFECT_INDEX_LEGACY_COVER_ID,
  effectIndexViewPath,
  parseLegacyEffectIndexHash,
  type EffectIndexView,
} from "@/utils/indexViewRoutes";
import { replaceCurrentIndexViewPath } from "@/utils/navigation";
import { publicHref } from "@/utils/publicHref";
import { resolveSubcategorySlug } from "./effectCategoryGroups";
import type {
  EffectIndexEntry,
  EffectIndexMembership,
} from "./effectsIndexMembership";
import { useEffectCategoryExport } from "./useEffectCategoryExport";

interface EffectsIndexExplorerProps {
  effects: EffectIndexEntry[];
  /** Precomputed on the server, so the client never needs each effect's tags. */
  membership: EffectIndexMembership;
  effectHrefPrefix?: string;
  emptyState?: PublicRouteEmptyState;
  introCopy?: SEIIntroCopy;
  tabBlobs?: Partial<Record<TabId, string>>;
  initialView?: EffectIndexView;
}

type ParentCategoryModel = Omit<ParentCategoryConfig, "subcategories"> & {
  subcategories: PreparedParentSubcategory[];
  totalEffects: number;
};

type FlatCategoryModel = (typeof FLAT_CATEGORIES)[number] & {
  effects: EffectIndexEntry[];
};

function categoryHref(routeSlug: string, anchor?: string): string | undefined {
  if (!routeSlug) return undefined;
  const href = publicHref.effectCategory(routeSlug);
  return anchor ? `${href}#${anchor}` : href;
}

const UNCATEGORIZED_COLUMNS = { "1": 0, "2": 1, "3": 2, "4": 3, "5": 3, "6": 3 };

/**
 * Radix owns the desktop tab ids, so the panel reads them from the active tab.
 * Phones use pressed buttons instead of tabs, so the panel role is dropped there.
 */
function useActiveTabPanel(activeTab: string) {
  const tabsRef = useRef<HTMLDivElement>(null);
  const hasTabs = useMediaQuery("(min-width: 40rem)");
  const [panelMap, setPanelMap] = useState<{
    active: { panelId: string; tabId: string } | null;
    inactive: Array<{ panelId: string; tabId: string }>;
  }>({ active: null, inactive: [] });

  useEffect(() => {
    const triggers = Array.from(
      tabsRef.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [],
    );
    let active: { panelId: string; tabId: string } | null = null;
    const inactive: Array<{ panelId: string; tabId: string }> = [];
    for (const trigger of triggers) {
      const panelId = trigger.getAttribute("aria-controls");
      if (!panelId || !trigger.id) continue;
      if (trigger.getAttribute("aria-selected") === "true") {
        active = { panelId, tabId: trigger.id };
      } else {
        inactive.push({ panelId, tabId: trigger.id });
      }
    }
    setPanelMap({ active, inactive });
  }, [activeTab]);

  const panelProps = hasTabs && panelMap.active
    ? { id: panelMap.active.panelId, role: "tabpanel", "aria-labelledby": panelMap.active.tabId }
    : {};
  const inactivePanels = hasTabs ? panelMap.inactive : [];
  return { tabsRef, panelProps, inactivePanels };
}
export function EffectsIndexExplorer({
  effects,
  membership,
  effectHrefPrefix,
  emptyState,
  introCopy,
  tabBlobs,
  initialView = EFFECT_INDEX_DEFAULT_VIEW,
}: EffectsIndexExplorerProps) {
  const router = useRouter();
  const locale = useUiLocale();
  const t = useT();
  const [activeTab, setActiveTab] = useState<TabId>(initialView);

  const resolveLegacyHash = useCallback((hash: string) => {
    if (hash.replace(/^#/, "").trim().toLowerCase() === "gallery") {
      return { redirect: "/replications" } as const;
    }
    const view = parseLegacyEffectIndexHash(hash);
    return view ? { view, pathname: effectIndexViewPath(view) } : null;
  }, []);
  const redirectLegacyHash = useCallback(
    (pathname: string) => router.replace(readerHref(pathname, locale)),
    [locale, router],
  );
  useLegacyIndexHashRoute<EffectIndexView>({
    value: activeTab,
    setValue: setActiveTab,
    resolve: resolveLegacyHash,
    coverId: EFFECT_INDEX_LEGACY_COVER_ID,
    redirect: redirectLegacyHash,
  });

  const { count: columnCount, gate: columnGate, ref: panelRef } = useResponsiveColumnCount();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const { tabsRef, panelProps, inactivePanels } = useActiveTabPanel(activeTab);
  const prefersReducedMotion = usePrefersReducedMotion();

  const activeTabConfig = TABS.find((tab) => tab.id === activeTab);

  const pick = useCallback(
    (positions: readonly number[] | undefined) =>
      (positions ?? []).flatMap((position) => effects[position] ?? []),
    [effects],
  );

  const filteredEffects = useMemo(() => {
    const tab = TABS.find((candidate) => candidate.id === activeTab);
    if (!tab || tab.filterTags.length === 0) {
      return effects;
    }
    return pick(membership.tabs[tab.id]);
  }, [effects, membership, pick, activeTab]);

  const parentCategoryModels = useMemo<ParentCategoryModel[]>(() => {
    const models = PARENT_CATEGORIES.map((category): ParentCategoryModel => {
      const uniqueSlugs = new Set<string>();
      const subcategories = category.subcategories
        .map((subcategory, subcategoryIndex) => {
          const matchingEffects = pick(
            membership.parents[category.key]?.[subcategoryIndex],
          );
          for (const effect of matchingEffects) {
            uniqueSlugs.add(effect.slug);
          }

          const subcategorySlug = resolveSubcategorySlug(
            subcategory.tags,
            category.routeSlug,
          );
          return {
            ...subcategory,
            title: subcategory.title ? t(subcategory.title) : undefined,
            effects: matchingEffects,
            href: subcategorySlug
              ? publicHref.effectCategory(subcategorySlug)
              : subcategory.anchor
                ? `${publicHref.effectCategory(category.routeSlug)}#${subcategory.anchor}`
                : undefined,
          };
        })
        .filter((subcategory) => subcategory.effects.length > 0);

      return {
        ...category,
        subcategories,
        totalEffects: uniqueSlugs.size,
      };
    });

    const uncategorizedEffects = pick(membership.uncategorized);
    const uncategorized: ParentCategoryModel = {
      key: UNCATEGORIZED_CATEGORY.key,
      routeSlug: "",
      title: UNCATEGORIZED_CATEGORY.title,
      icon: UNCATEGORIZED_CATEGORY.icon,
      columns: UNCATEGORIZED_COLUMNS,
      tab: "all",
      subcategories: [{
        key: `${UNCATEGORIZED_CATEGORY.key}-all`,
        tags: [],
        effects: uncategorizedEffects,
      }],
      totalEffects: uncategorizedEffects.length,
    };

    return [...models, uncategorized].filter((category) => category.totalEffects > 0);
  }, [membership, pick, t]);

  const categoriesByColumn = useMemo(() => {
    if (activeTab !== "all") return new Map<number, ParentCategoryModel[]>();

    const columns = new Map<number, ParentCategoryModel[]>();

    for (let i = 0; i < columnCount; i++) {
      columns.set(i, []);
    }

    parentCategoryModels.forEach((category, index) => {
      const targetColumn =
        category.columns && category.columns[String(columnCount)] !== undefined
          ? category.columns[String(columnCount)] % columnCount
          : index % columnCount;
      columns.get(targetColumn)?.push(category);
    });

    return columns;
  }, [activeTab, parentCategoryModels, columnCount]);

  const flatCategoriesWithEffects = useMemo<FlatCategoryModel[]>(() => {
    if (activeTab === "all") return [];

    return FLAT_CATEGORIES
      .filter((category) => category.tab === activeTab)
      .map((category) => ({
        ...category,
        effects: pick(membership.flats[category.key]),
      }))
      .filter((category) => category.effects.length > 0);
  }, [membership, pick, activeTab]);

  const flatCategoriesByColumn = useMemo(() => {
    if (activeTab === "all") return new Map<number, typeof flatCategoriesWithEffects>();

    const columns = new Map<number, typeof flatCategoriesWithEffects>();

    for (let i = 0; i < columnCount; i++) {
      columns.set(i, []);
    }

    flatCategoriesWithEffects.forEach((category, index) => {
      const targetColumn = index % columnCount;
      columns.get(targetColumn)?.push(category);
    });

    return columns;
  }, [flatCategoriesWithEffects, activeTab, columnCount]);
  const { copyStateFor, handleCopyFlatCategory, handleCopyParentCategory } =
    useEffectCategoryExport();

  // Keyed by view as well as card: "auditory" is a card in both All Effects and Sensory.
  const isExpanded = (key: string) => !collapsed[`${activeTab}:${key}`];
  const handleToggle = useCallback((key: string) => {
    const stateKey = `${activeTab}:${key}`;
    setCollapsed((previous) => ({ ...previous, [stateKey]: !previous[stateKey] }));
  }, [activeTab]);

  const handleTabChange = (value: string) => {
    const nextView = value as EffectIndexView;
    setActiveTab(nextView);
    replaceCurrentIndexViewPath(effectIndexViewPath(nextView));
    window.requestAnimationFrame(() => {
      const tabs = tabsRef.current;
      if (tabs && tabs.getBoundingClientRect().top < 0) {
        tabs.scrollIntoView({ block: "start", behavior: prefersReducedMotion ? "auto" : "smooth" });
      }
    });
  };

  const toggleLabel = (key: string, title: string) =>
    isExpanded(key)
      ? t("Collapse {{category}} category", { category: title })
      : t("Expand {{category}} category", { category: title });

  return (
    <>
      <div className="mx-auto max-w-3xl md:max-w-4xl">
        <div
          ref={tabsRef}
          data-nosnippet
          className="scroll-mt-[calc(var(--site-header-height)+var(--site-header-sticky-gap,0px)+1rem)]"
        >
          <PublicSegmentedTabs
            value={activeTab}
            onValueChange={handleTabChange}
            items={TABS.map((tab) => ({
              id: tab.id,
              icon: tab.icon,
              label: t(tab.label),
            }))}
            mobileVariant="appGrid"
            mobileClassName="-mt-4"
            listClassName="justify-center"
            ariaLabel={t("Effect categories")}
          />
        </div>
      </div>

      {inactivePanels.map((panel) => (
        <div
          key={panel.panelId}
          id={panel.panelId}
          role="tabpanel"
          aria-labelledby={panel.tabId}
          hidden
        />
      ))}

      <div {...panelProps}>
        {activeTab !== "all" ? (
          <div className="mx-auto max-w-3xl md:max-w-4xl">
            <SEIIntroSection
              effectCount={effects.length}
              copy={introCopy}
              tabBlob={activeTab === "info" ? undefined : (tabBlobs?.[activeTab] ?? activeTabConfig?.blob)}
            />
          </div>
        ) : null}

        <div key={activeTab} className="theme-tab-panel-enter">
        {activeTab === "all" && (() => {
          const nonEmptyColumns = Array.from({ length: columnCount })
            .map((_, index) => ({ index, categories: categoriesByColumn.get(index) ?? [] }))
            .filter((column) => column.categories.length > 0);

          if (nonEmptyColumns.length === 0) {
            return null;
          }

          return (
            <div className="mt-6 sm:mt-10">
              <IndexPanelGrid
                ref={panelRef}
                columns={nonEmptyColumns.length}
                gate={columnGate}
                padded={nonEmptyColumns.length > 1}
              >
                {nonEmptyColumns.map((column) => (
                  <div key={column.index} className={INDEX_PANEL_STACK_CLASS_NAME}>
                    {column.categories.map((category, categoryIndex) => (
                      <ParentCategoryCard
                        key={category.key}
                        deferOffscreen={categoryIndex > 0}
                        title={t(category.displayTitle ?? category.title)}
                        icon={category.icon}
                        subcategories={category.subcategories}
                        totalEffects={category.totalEffects}
                        effectHrefPrefix={effectHrefPrefix}
                        expanded={isExpanded(category.key)}
                        onExpandedChange={() => handleToggle(category.key)}
                        contentId={`${category.key}-list`}
                        titleHref={categoryHref(category.routeSlug)}
                        onIconClick={() =>
                          void (category.key === UNCATEGORIZED_CATEGORY.key
                            ? handleCopyFlatCategory({
                                key: category.key,
                                title: t(category.title),
                                effects: category.subcategories[0]?.effects ?? [],
                              })
                            : handleCopyParentCategory(category))
                        }
                        iconActionLabel={t("Copy {{category}} list to clipboard", {
                          category: t(category.title),
                        })}
                        copyState={copyStateFor(category.key)}
                        toggleLabel={toggleLabel(category.key, t(category.title))}
                      />
                    ))}
                  </div>
                ))}
              </IndexPanelGrid>
            </div>
          );
        })()}

        {activeTab === "library" && (
          <EffectsLibraryPanels />
        )}

        {activeTab !== "all" && activeTab !== "library" && (() => {
          const nonEmptyColumns = Array.from({ length: columnCount })
            .map((_, index) => ({ index, categories: flatCategoriesByColumn.get(index) ?? [] }))
            .filter((column) => column.categories.length > 0);

          if (nonEmptyColumns.length === 0) {
            return null;
          }

          return (
            <IndexPanelGrid
              ref={panelRef}
              columns={nonEmptyColumns.length}
              gate={columnGate}
              padded={nonEmptyColumns.length > 1}
            >
              {nonEmptyColumns.map((column) => (
                <div key={column.index} className={INDEX_PANEL_STACK_CLASS_NAME}>
                  {column.categories.map((category, categoryIndex) => (
                    <EffectCategoryCard
                      key={category.key}
                      deferOffscreen={categoryIndex > 0}
                      title={t(category.title)}
                      icon={category.icon}
                      effects={category.effects}
                      effectHrefPrefix={effectHrefPrefix}
                      expanded={isExpanded(category.key)}
                      onExpandedChange={() => handleToggle(category.key)}
                      contentId={`${category.key}-list`}
                      titleHref={categoryHref(category.routeSlug, category.anchor)}
                      onIconClick={() => void handleCopyFlatCategory(category)}
                      iconActionLabel={t("Copy {{category}} list to clipboard", {
                        category: t(category.title),
                      })}
                      copyState={copyStateFor(category.key)}
                      toggleLabel={toggleLabel(category.key, t(category.title))}
                    />
                  ))}
                </div>
              ))}
            </IndexPanelGrid>
          );
        })()}

        {activeTab !== "library" && filteredEffects.length === 0 && (
          <StateCard
            badge={emptyState?.badge ?? "No effects"}
            badgeVariant="secondary"
            title={emptyState?.title ?? "No effects found"}
            description={
                emptyState?.description ??
                "No subjective effects are published yet. They will appear here once the index is available."
              }
            icon={emptyState?.icon ?? "lucide:search-x"}
            tone="neutral"
          />
        )}
        </div>
      </div>
    </>
  );
}
