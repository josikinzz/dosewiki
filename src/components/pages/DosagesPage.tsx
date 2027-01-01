"use client";

import "@/styles/substance-index.css";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useT } from "@/i18n/client";
import { PageHeader } from "@/components/layout/PageHeader";
import { BetaDisclaimer } from "@/components/common/BetaDisclaimer";
import { PublicContentShell } from "@/components/layout/PublicPagePrimitives";
import { Icon } from "@/components/common/Icon";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CategoryGrid, type CategoryGridGroup } from "@/features/article/components/sections/CategoryGrid";
import IndexItem from "@/features/dev/tools/index-layout/IndexItem.editor";
import IndexCategory from "@/features/dev/tools/index-layout/IndexCategory.editor";
import type { DosageCategoryGroup } from "../../data/builders/library";
import type { SubstanceLookupEntry } from "../../data/LightweightDataProvider";
import { buildSubstanceClassDetail, hasCommonShortcuts } from "@/data/builders/substanceIndexSections";
import { classSectionHref } from "@/data/config/categoryLinks";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";
import { publicHref } from "@/utils/publicHref";
import { getSubstanceSectionIcon } from "@/data/config/categoryIcons";
import type { CategoryLayout } from "../../hooks/useCategoryLayout";
import { useLegacyIndexHashRoute } from "@/hooks/useLegacyIndexHashRoute";
import { isDirectUrlOnlySubstance } from "@/schema/substance/substanceVisibilityPolicy";
import { slugify } from "@/utils/slug";
import { scrollIntoViewRespectingMotion } from "@/utils/navigation";
import {
  SUBSTANCE_INDEX_DEFAULT_VIEW,
  SUBSTANCE_INDEX_LEGACY_COVER_ID,
  SUBSTANCE_INDEX_VIEW_PARAMS,
  parseLegacySubstanceIndexHash,
  substanceIndexViewPath,
  type SubstanceIndexView,
} from "@/utils/indexViewRoutes";
import { SUBSTANCE_INDEX_ALL_COLUMN_LAYOUT } from "./substanceIndexAllLayout";
import {
  SUBSTANCE_INDEX_ICON,
  buildSubstanceIndexTabItems,
  orderCategoriesForAllTab,
  resolveSubstanceIndexSuperTabs,
  substanceIndexTitle,
} from "./substanceIndexTabs";

interface DosagesPageProps {
  layout: CategoryLayout;
  substances: SubstanceLookupEntry[];
  guideKeys?: readonly string[];
  intros?: Readonly<Record<string, ReactNode>>;
  initialView?: SubstanceIndexView;
}

function buildGroupsFromLayout(
  layout: CategoryLayout,
  lookup: Map<string, SubstanceLookupEntry>
): DosageCategoryGroup[] {
  return layout.categories.map((category) => {
    const { definition, total, groups, hasSections } = buildSubstanceClassDetail(category, (slug) => {
      const entry = lookup.get(slugify(slug));
      if (!entry || isDirectUrlOnlySubstance(entry.priority)) return null;
      return { name: entry.name, slug: entry.slug };
    });
    return {
      ...definition,
      total,
      drugs: groups.flatMap((section) => section.drugs),
      sections: hasSections ? groups : undefined,
      columns: category.columns,
    };
  }).filter((group) => group.total > 0 || group.key === "miscellaneous");
}

function splitGroupBySections(group: DosageCategoryGroup): CategoryGridGroup[] {
  const parentHref = publicHref.category(group.key);
  if (!group.sections?.length) return [{ ...group, titleHref: parentHref }];
  return group.sections.map((section) => {
    return {
      key: `${group.key}-${slugify(section.name)}`,
      name: section.name,
      titleHref: classSectionHref(section.name, parentHref),
      icon: getSubstanceSectionIcon(section.name) ?? group.icon,
      total: section.drugs.length,
      drugs: section.drugs,
    };
  });
}

function jumpTo(element: HTMLElement | null) {
  if (!element) return;
  element.focus({ preventScroll: true });
  scrollIntoViewRespectingMotion(element);
}

export function DosagesPage({
  layout,
  substances,
  intros,
  guideKeys,
  initialView = SUBSTANCE_INDEX_DEFAULT_VIEW,
}: DosagesPageProps) {
  const [requestedTab, setActiveTab] = useState<SubstanceIndexView>(initialView);
  const results = useRef<HTMLHeadingElement>(null);
  const t = useT();
  const resolveLegacyHash = useCallback((hash: string) => {
    const view = parseLegacySubstanceIndexHash(hash);
    return view ? { view, pathname: substanceIndexViewPath(view) } : null;
  }, []);
  useLegacyIndexHashRoute<SubstanceIndexView>({
    value: requestedTab,
    setValue: setActiveTab,
    resolve: resolveLegacyHash,
    coverId: SUBSTANCE_INDEX_LEGACY_COVER_ID,
  });

  const lookup = useMemo(
    () =>
      new Map<string, SubstanceLookupEntry>(
        substances.map((substance) => [substance.slug, substance]),
      ),
    [substances],
  );

  const psychoactiveGroups = useMemo(
    () => buildGroupsFromLayout(layout, lookup),
    [layout, lookup],
  );

  const groupsByKey = useMemo(
    () => new Map(psychoactiveGroups.map((group) => [group.key, group])),
    [psychoactiveGroups],
  );

  const superTabs = useMemo(
    () => resolveSubstanceIndexSuperTabs((key) => groupsByKey.has(key)),
    [groupsByKey],
  );

  const tabItems = useMemo(
    () =>
      buildSubstanceIndexTabItems(psychoactiveGroups).map((item) => ({
        ...item,
        label: typeof item.label === "string" ? t(item.label) : item.label,
      })),
    [psychoactiveGroups, t],
  );

  const activeTab = tabItems.some(({ id }) => id === requestedTab) ? requestedTab : "all";

  // Keep the index mounted while switching views, including browser Back and Forward.
  useEffect(() => {
    const restoreView = () => {
      const path = window.location.pathname;
      const view = path === substanceIndexViewPath("all")
        ? "all"
        : SUBSTANCE_INDEX_VIEW_PARAMS.find((item) => substanceIndexViewPath(item.view) === path)?.view;
      if (view) {
        setActiveTab(view);
      }
    };
    window.addEventListener("popstate", restoreView);
    return () => window.removeEventListener("popstate", restoreView);
  }, []);

  const activeLabel = activeTab === "all" ? undefined : tabItems.find(({ id }) => id === activeTab)?.label as string;
  useEffect(() => {
    document.title = `${substanceIndexTitle(t("Substance Index"), activeLabel)} - ${SITE_FLAVOR_CONFIG.titleSuffix}`;
  }, [activeLabel, t]);

  const handleTabChange = (value: string) => {
    const nextView = value as SubstanceIndexView;
    setActiveTab(nextView);
    window.history.pushState(null, "", substanceIndexViewPath(nextView));
  };

  const viewSubstances = () => {
    requestAnimationFrame(() => jumpTo(results.current));
  };

  const resolvedGroups = useMemo(() => {
    if (activeTab === "all") {
      return orderCategoriesForAllTab(psychoactiveGroups).map((group) => ({
        ...group,
        columns: undefined,
        column: undefined,
      }));
    }
    const superTab = superTabs.find((tab) => tab.id === activeTab);
    if (superTab) {
      return superTab.memberKeys
        .map((key) => groupsByKey.get(key))
        .filter((group): group is DosageCategoryGroup => group !== undefined)
        .map((group) => ({ ...group, columns: undefined, column: undefined }));
    }
    const group = groupsByKey.get(activeTab);
    return group ? splitGroupBySections(group) : psychoactiveGroups;
  }, [activeTab, psychoactiveGroups, superTabs, groupsByKey]);

  const singleGroup = groupsByKey.get(activeTab);
  const total = singleGroup?.total ?? new Set(
    resolvedGroups.flatMap((group) => group.drugs.map(({ slug }) => slug)),
  ).size;
  const showShortcuts = (singleGroup ? [singleGroup] : resolvedGroups)
    .some((group) => group.sections && hasCommonShortcuts(group.sections));
  const selected = tabItems.find(({ id }) => id === activeTab);
  const totalLabel = total === 1 ? t("1 substance") : t("{{count}} substances", { count: total });

  return (
    <PublicContentShell width="wide" focusTarget className="max-w-none pt-6 md:pt-12 2xl:px-8">
      <IndexItem />
      <IndexCategory groups={psychoactiveGroups} />
      <PageHeader
        className="mx-auto mb-4 max-w-4xl gap-2 sm:mb-7"
        mobileTitleLayout="wrap"
        title={t("Substance Index")}
        icon={SUBSTANCE_INDEX_ICON}
        description={<BetaDisclaimer className="substance-index-disclaimer" />}
        descriptionClassName="mx-auto text-sm text-balance"
      />
      <Tabs
        className="substance-index"
        value={activeTab}
        onValueChange={handleTabChange}
      >
        <div className="substance-picker" data-nosnippet>
          <button
            type="button"
            onClick={viewSubstances}
            className="sr-only focus:not-sr-only theme-focus-ring theme-accent-emphasis"
          >
            {t("View substances")}
          </button>
          <TabsList
            aria-label={t("Filter substances by class")}
            className="substance-tabs theme-route-tabs-list flex-wrap border-0! bg-transparent! p-0"
          >
            {tabItems.map(({ id, label, icon, prominence }) => (
              <TabsTrigger
                key={id}
                value={id}
                className="substance-tab"
                title={id === activeTab ? totalLabel : undefined}
                data-major={prominence === "major" || undefined}
              >
                {icon && (
                  <span className="theme-selected-control-icon">
                    <Icon icon={icon} size="1em" />
                  </span>
                )}
                <span className="substance-tab-name">{label}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {tabItems.map(({ id }) => (
          <TabsContent value={id} key={id} className="substance-results theme-tab-panel-enter" tabIndex={-1}>
            {activeTab === id && (
              <>
                <h2 ref={results} tabIndex={-1} className="substance-results-heading sr-only">
                  {activeTab === "all" ? totalLabel : <>{selected?.label} · {totalLabel}</>}
                </h2>
                {showShortcuts && <p className="sr-only">{t("Common substances are also listed in their chemical families.")}</p>}
                {intros?.[activeTab]}
                <CategoryGrid
                  groups={resolvedGroups}
                  columnLayout={activeTab === "all" ? SUBSTANCE_INDEX_ALL_COLUMN_LAYOUT : undefined}
                  drugHrefPrefix="/"
                  categoryHrefPrefix={singleGroup ? undefined : "/category/"}
                  substanceView={activeTab}
                  guideKeys={guideKeys}
                  deferCardsAfter={2}
                />
              </>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </PublicContentShell>
  );
}
