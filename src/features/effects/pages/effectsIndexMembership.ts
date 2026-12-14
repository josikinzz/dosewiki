import {
  FLAT_CATEGORIES,
  PARENT_CATEGORIES,
  TABS,
  type TabId,
} from "./effectsIndexConfig";
import { getNormalizedEffectTags } from "./effectCategoryGroups";

export interface EffectIndexEntry {
  slug: string;
  name: string;
}

/**
 * Which effects each tab, subcategory and flat category lists, as positions
 * in the effects array. The server resolves tags once, so the page sends
 * small index lists instead of every effect's tags.
 */
export interface EffectIndexMembership {
  /** Tabs that filter by tag. Other tabs list every effect. */
  tabs: Partial<Record<TabId, number[]>>;
  /** Per parent category, one list per configured subcategory. */
  parents: Record<string, number[][]>;
  /** Per flat category, already narrowed to its tab. */
  flats: Record<string, number[]>;
  /** Effects that do not match any configured parent category. */
  uncategorized: number[];
}

function positions<T>(items: readonly T[], test: (item: T) => boolean) {
  const result: number[] = [];
  items.forEach((item, index) => {
    if (test(item)) result.push(index);
  });
  return result;
}

export function buildEffectIndexMembership(
  effects: readonly { tags: string[] }[],
): EffectIndexMembership {
  const lowerTags = effects.map((effect) => getNormalizedEffectTags(effect.tags));
  const hasAll = (tags: readonly string[]) => {
    const wanted = tags.map((tag) => tag.toLowerCase());
    return (effectTags: Set<string>) => wanted.every((tag) => effectTags.has(tag));
  };

  const tabs: EffectIndexMembership["tabs"] = {};
  for (const tab of TABS) {
    if (tab.filterTags.length === 0) continue;
    tabs[tab.id] = positions(lowerTags, (effectTags) =>
      tab.filterTags.some((tag) => effectTags.has(tag)),
    );
  }

  const parents: EffectIndexMembership["parents"] = {};
  const matchedInParent = new Set<number>();
  for (const category of PARENT_CATEGORIES) {
    parents[category.key] = category.subcategories.map((subcategory) => {
      const matched = positions(lowerTags, hasAll(subcategory.tags));
      for (const index of matched) matchedInParent.add(index);
      return matched;
    });
  }

  const uncategorized = lowerTags
    .map((_, index) => index)
    .filter((index) => !matchedInParent.has(index));

  const flats: EffectIndexMembership["flats"] = {};
  for (const category of FLAT_CATEGORIES) {
    const inTab = tabs[category.tab as TabId];
    const candidates = inTab ?? lowerTags.map((_, index) => index);
    const matches = hasAll(category.tags);
    flats[category.key] = candidates.filter((index) => matches(lowerTags[index]));
  }

  return { tabs, parents, flats, uncategorized };
}
