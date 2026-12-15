import type { IconName } from "@/components/common/Icon";
import type { SubstanceRecord } from "@/data/builders/contentBuilder";
import { orderIndexSections, sectionConventionRank } from "@/data/builders/indexSectionOrder";
import type { MechanismSummary } from "@/data/builders/library";
import { buildSubstanceClassDetail } from "@/data/builders/substanceIndexSections";
import { getCategoryIcon } from "@/data/config/categoryIcons";
import { classSectionHref, structurePanelHref, substanceSectionHref } from "@/data/config/categoryLinks";
import { isPubliclyListedSubstance } from "@/schema/substance/substanceVisibilityPolicy";
import { publicHref } from "@/utils/publicHref";
import { isReservedRootSegment } from "@/utils/publicRouteSegments";
import { slugify } from "@/utils/slug";
import { hasPlacement, slotsEqual, type LayoutSlot } from "./layoutOps";
import { normalizeManual } from "./layoutModel";
import type { ManualDatasetKey, ManualIndexConfig, SlugIssue } from "./types";

export type BoardItem = {
  slug: string;
  name: string;
  href?: string;
  issues: SlugIssue[];
  hiddenOnSite: boolean;
};

export const UNPLACED_SLOT: LayoutSlot = { categoryKey: "__unplaced", sectionKey: null };

export type BoardSection = {
  slot: LayoutSlot;
  id: string;
  label?: string;
  href?: string;
  isGeneral: boolean;
  rank: number;
  items: BoardItem[];
  hiddenOnSite: boolean;
};

export type BoardCategory = {
  key: string;
  label: string;
  href?: string;
  iconKey: string;
  icon: IconName;
  sections: BoardSection[];
  total: number;
  hiddenOnSite: boolean;
};

export type BoardRecord = Pick<SubstanceRecord, "name" | "slug" | "isHidden" | "isDirectUrlOnly"> &
  Partial<Pick<SubstanceRecord, "indexCategories">>;

export function describeBoardItem(slug: string, record?: BoardRecord): BoardItem {
  if (!record) {
    return { slug, name: slug, issues: ["missing"], hiddenOnSite: true };
  }
  const hidden = !isPubliclyListedSubstance(record) ||
    Boolean(record.indexCategories?.some((category) => slugify(category) === "obscure"));
  // Keep the original placement for drag/drop, but navigate using the library's slug.
  const href = !hidden && record.slug && slugify(record.slug) === record.slug && !isReservedRootSegment(record.slug)
    ? publicHref.substance(record.slug)
    : undefined;
  return { slug, name: record.name, href, issues: hidden ? ["hidden"] : [], hiddenOnSite: hidden };
}

export function buildBoard(
  manual: ManualIndexConfig,
  library: ReadonlyMap<string, BoardRecord>,
  published: {
    dataset: ManualDatasetKey;
    original: ManualIndexConfig;
    getMechanismSummary?: (key: string) => MechanismSummary | undefined;
  },
): BoardCategory[] {
  const liveCategories = normalizeManual(published.original).categories;
  return normalizeManual(manual).categories.map((category) => {
    const describe = (slug: string) => describeBoardItem(slug, library.get(slugify(slug)));
    // Only link labels that still describe the published subject. Use the reader's
    // section filtering so an empty or deduplicated group cannot produce a dead anchor.
    const live = liveCategories.find(({ key, label }) => key === category.key && label === category.label);
    let href: string | undefined;
    const sectionLinks = new Map<string, string>();
    if (live && published.dataset === "psychoactive") {
      const detail = buildSubstanceClassDetail(live, (slug) => {
        const item = describe(slug);
        return item.href ? { name: item.name, slug: item.slug } : null;
      });
      if (detail.total) href = structurePanelHref(live.key);
      if (detail.hasSections) {
        for (const { name } of detail.groups) {
          const link = classSectionHref(name, href);
          if (link) sectionLinks.set(name, link);
        }
      }
    } else if (live && published.dataset === "chemical") {
      href = substanceSectionHref(live.key) ?? substanceSectionHref(live.label);
      for (const { label } of live.sections) {
        const link = substanceSectionHref(label);
        if (link) sectionLinks.set(label, link);
      }
    } else if (live && published.dataset === "mechanism") {
      const mechanism = published.getMechanismSummary?.(live.key);
      if (mechanism?.total) href = publicHref.mechanism(mechanism.slug);
    }
    const topLevel = category.drugs.map(describe);
    const named = category.sections.map((section) => {
      const items = section.drugs.map(describe);
      return {
        slot: { categoryKey: category.key, sectionKey: section.key },
        id: `${category.key}::${section.key}`,
        label: section.label,
        href: sectionLinks.get(section.label),
        isGeneral: false,
        rank: sectionConventionRank(section.label),
        items,
        hiddenOnSite: !items.some((item) => !item.hiddenOnSite),
      } satisfies BoardSection;
    });

    const topSlot: LayoutSlot = { categoryKey: category.key, sectionKey: null };
    const sections: BoardSection[] =
      named.length === 0
        ? [
            {
              slot: topSlot,
              id: `${category.key}::`,
              isGeneral: false,
              rank: 1,
              items: topLevel,
              hiddenOnSite: false,
            },
          ]
        : orderIndexSections(
            [
              ...(topLevel.length > 0
                ? [
                    {
                      slot: topSlot,
                      id: `${category.key}::`,
                      label: "General",
                      href: sectionLinks.get("General"),
                      isGeneral: true,
                      rank: 0,
                      items: topLevel,
                      hiddenOnSite: false,
                    } satisfies BoardSection,
                  ]
                : []),
              ...named,
            ].map((section) => ({ ...section, name: section.label })),
          );

    const visible = new Set<string>();
    for (const section of sections) {
      for (const item of section.items) {
        if (!item.hiddenOnSite) visible.add(slugify(item.slug));
      }
    }

    return {
      key: category.key,
      label: category.label,
      href,
      iconKey: category.iconKey,
      icon: getCategoryIcon(category.iconKey, category.key),
      sections,
      total: visible.size,
      hiddenOnSite: visible.size === 0 && category.key !== "miscellaneous",
    };
  });
}

export function occupiedList(sections: readonly BoardSection[], slot: LayoutSlot, slug: string) {
  const section = sections.find((entry) => slotsEqual(entry.slot, slot));
  return section && hasPlacement(section.items.map((item) => item.slug), slug) ? section : undefined;
}

export type BoardDestination = { slot: LayoutSlot; categoryLabel: string; sectionLabel: string | null };

export function listDestinations(board: readonly BoardCategory[]): BoardDestination[] {
  const destinations: BoardDestination[] = [];
  for (const category of board) {
    const named = category.sections.filter((section) => section.slot.sectionKey !== null);
    destinations.push({
      slot: { categoryKey: category.key, sectionKey: null },
      categoryLabel: category.label,
      sectionLabel: named.length > 0 ? "General" : null,
    });
    for (const section of named) {
      destinations.push({ slot: section.slot, categoryLabel: category.label, sectionLabel: section.label ?? null });
    }
  }
  return destinations;
}
