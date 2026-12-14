import {
  RAIL_PREVIEW_LIMIT,
  type GalleryGroup,
} from "@/features/effects/gallery/galleryTypes";

export const POOLED_ROW_KEY = "__pooled";

export interface ViewerRowGroup extends GalleryGroup {
  viewAllHref?: string;
}

interface ViewerRowsInput {
  rows: readonly GalleryGroup[];
  pooledItems?: GalleryGroup["items"];
  pooledLabel?: string;
  allGroups?: readonly GalleryGroup[];
  pinnedSlug?: string | null;
  viewAllHrefFor?: (group: GalleryGroup) => string | undefined;
}

/**
 * Viewer groups in the same order, and with the same preview works, as the
 * gallery rows on screen. A deep-linked work outside the previews joins its
 * own row (or arrives as a trailing row) so the link still opens.
 */
export function viewerGroupsFromGalleryRows({
  rows,
  pooledItems = [],
  pooledLabel = "",
  allGroups = [],
  pinnedSlug = null,
  viewAllHrefFor,
}: ViewerRowsInput): ViewerRowGroup[] {
  const groups: ViewerRowGroup[] = rows.flatMap((row) => {
    const items = row.items.slice(0, RAIL_PREVIEW_LIMIT);
    if (items.length === 0) return [];
    return [{
      ...row,
      items,
      count: Math.max(row.count, items.length),
      viewAllHref: viewAllHrefFor?.(row),
    }];
  });
  if (pooledItems.length > 0) {
    groups.push({
      key: POOLED_ROW_KEY,
      label: pooledLabel,
      count: pooledItems.length,
      imageCount: 0,
      videoCount: 0,
      audioCount: 0,
      items: [...pooledItems],
    });
  }
  if (
    !pinnedSlug ||
    groups.some((group) => group.items.some((item) => item.slug === pinnedSlug))
  ) {
    return groups;
  }
  const home = allGroups.find((group) =>
    group.items.some((item) => item.slug === pinnedSlug),
  );
  const pinned = home?.items.find((item) => item.slug === pinnedSlug);
  if (!home || !pinned) return groups;
  const row = groups.find((group) => group.key === home.key);
  if (row) {
    row.items = [...row.items, pinned];
    row.count = Math.max(row.count, row.items.length);
    return groups;
  }
  return [...groups, { ...home, items: [pinned], count: Math.max(home.count, 1) }];
}

export function viewerScopeIsPreview(group: { count?: number; items: readonly unknown[] }): boolean {
  return typeof group.count === "number" && group.count > group.items.length;
}
