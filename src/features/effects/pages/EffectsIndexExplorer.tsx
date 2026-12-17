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
import { EffectCategoryCard, type EffectCardSection } from "../components/EffectCategoryCard";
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
import { effectCategoryHref, effectSubcategoryHref } from "./effectCategoryLinks";
import type {
  EffectIndexEntry,
  EffectIndexMembership,
} from "./effectsIndexMembership";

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

interface EffectPanel extends Pick<ParentCategoryConfig, "key" | "title" | "icon"> {
  displayTitle?: string;
  href?: string;
  columns?: ParentCategoryConfig["columns"];
  count: number;
  sections: EffectCardSection[];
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

  const panels = useMemo<EffectPanel[]>(() => {
    if (activeTab !== "all") {
      return FLAT_CATEGORIES.filter((category) => category.tab === activeTab).map((category) => {
        const entries = pick(membership.flats[category.key]);
        return {
          key: category.key,
          title: t(category.title),
          icon: category.icon,
          href: effectCategoryHref(category.routeSlug, category.anchor),
          count: entries.length,
          sections: [{ key: category.key, effects: entries }],
        };
      });
    }

    const categories = PARENT_CATEGORIES.map((category): EffectPanel => {
      const uniqueSlugs = new Set<string>();
      const sections = category.subcategories.map((sub, index) => {
        const entries = pick(membership.parents[category.key]?.[index]);
        for (const effect of entries) uniqueSlugs.add(effect.slug);
        return {
          key: sub.key,
          title: sub.title ? t(sub.title) : undefined,
          href: effectSubcategoryHref(category.routeSlug, sub),
          effects: entries,
        };
      }).filter((section) => section.effects.length > 0);
      return {
        key: category.key,
        title: t(category.title),
        displayTitle: category.displayTitle ? t(category.displayTitle) : undefined,
        icon: category.icon,
        columns: category.columns,
        href: effectCategoryHref(category.routeSlug),
        count: uniqueSlugs.size,
        sections,
      };
    });

    const uncategorized = pick(membership.uncategorized);
    categories.push({
      ...UNCATEGORIZED_CATEGORY,
      title: t(UNCATEGORIZED_CATEGORY.title),
      columns: UNCATEGORIZED_COLUMNS,
      count: uncategorized.length,
      sections: [{ key: UNCATEGORIZED_CATEGORY.key, effects: uncategorized }],
    });
    return categories;
  }, [activeTab, membership, pick, t]);

  const columns = useMemo(() => {
    const result = Array.from({ length: columnCount }, (): EffectPanel[] => []);
    panels.filter((panel) => panel.count > 0).forEach((panel, index) => {
      const column = (panel.columns?.[String(columnCount)] ?? index) % columnCount;
      result[column].push(panel);
    });
    return result.filter((column) => column.length > 0);
  }, [columnCount, panels]);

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
          {activeTab === "library" && <EffectsLibraryPanels />}

          {columns.length > 0 && (
            <div className={activeTab === "all" ? "mt-6 sm:mt-10" : undefined}>
              <IndexPanelGrid
                ref={panelRef}
                columns={columns.length}
                gate={columnGate}
              >
                {columns.map((column, columnIndex) => (
                  <div key={columnIndex} className={INDEX_PANEL_STACK_CLASS_NAME}>
                    {column.map((panel, panelIndex) => (
                      <EffectCategoryCard
                        key={panel.key}
                        deferOffscreen={panelIndex > 0}
                        title={panel.displayTitle ?? panel.title}
                        titleHref={panel.href}
                        icon={panel.icon}
                        count={panel.count}
                        sections={panel.sections}
                        effectHrefPrefix={effectHrefPrefix}
                        expanded={isExpanded(panel.key)}
                        onExpandedChange={() => handleToggle(panel.key)}
                        contentId={`${panel.key}-list`}
                        toggleLabel={toggleLabel(panel.key, panel.title)}
                      />
                    ))}
                  </div>
                ))}
              </IndexPanelGrid>
            </div>
          )}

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
