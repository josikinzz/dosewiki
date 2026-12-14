import { describe, expect, it } from "vitest";

import { RAIL_PREVIEW_LIMIT, type GalleryGroup } from "@/features/effects/gallery/galleryTypes";
import type { PublicGalleryReplicationPreview } from "@/types/replications";
import {
  buildGalleryViewAllUrl,
  GALLERY_BROWSE_DEFAULTS,
  parseGalleryBrowseState,
} from "./galleryUrlState";
import { POOLED_ROW_KEY, viewerGroupsFromGalleryRows } from "./viewerRows";

function work(slug: string): PublicGalleryReplicationPreview {
  return {
    _id: `id-${slug}`,
    slug,
    title: slug,
    artist: "Artist",
    type: "image",
    format: "webp",
    url: `https://cdn.example/${slug}.webp`,
    created_at: "2026-01-01",
  };
}

function group(key: string, slugs: string[], count = slugs.length): GalleryGroup {
  return {
    key,
    label: key,
    count,
    imageCount: count,
    videoCount: 0,
    audioCount: 0,
    items: slugs.map(work),
  };
}

describe("buildGalleryViewAllUrl", () => {
  const browse = {
    ...GALLERY_BROWSE_DEFAULTS,
    view: "effect" as const,
    sort: "curated" as const,
    type: "image" as const,
    viewing: "closed-eye" as const,
    query: "ignored",
  };

  it("keeps an effect row's View all inside the filtered gallery", () => {
    const url = buildGalleryViewAllUrl("effect", "geometry", browse);
    expect(url.startsWith("/replications?")).toBe(true);
    const parsed = parseGalleryBrowseState(new URLSearchParams(url.split("?")[1]));
    expect(parsed).toMatchObject({
      view: "effect",
      effect: "geometry",
      type: "image",
      viewing: "closed-eye",
      query: "",
    });
  });

  it("carries filters into a year row and the media type into an artist row", () => {
    const year = buildGalleryViewAllUrl("year", "2021", { ...browse, view: "year", sort: "newest" });
    expect(parseGalleryBrowseState(new URLSearchParams(year.split("?")[1]))).toMatchObject({
      view: "year",
      year: "2021",
      type: "image",
    });
    expect(buildGalleryViewAllUrl("artist", "symmetric-vision", browse)).toBe(
      "/replications/artist/symmetric-vision?type=image",
    );
  });
});

describe("viewerGroupsFromGalleryRows", () => {
  const rows = [
    group("symmetric-vision", Array.from({ length: 20 }, (_, i) => `sv-${i}`), 501),
    group("oracle-emissary", ["oe-1", "oe-2"]),
  ];

  it("follows the visible row order with the previewed works only", () => {
    const groups = viewerGroupsFromGalleryRows({ rows });
    expect(groups.map((entry) => entry.key)).toEqual(["symmetric-vision", "oracle-emissary"]);
    expect(groups[0].items).toHaveLength(RAIL_PREVIEW_LIMIT);
    expect(groups[0].count).toBe(501);
  });

  it("adds pooled works as a trailing row and keeps a deep-linked work reachable", () => {
    const withPool = viewerGroupsFromGalleryRows({
      rows,
      pooledItems: [work("pool-1")],
      pooledLabel: "More effects",
    });
    expect(withPool[withPool.length - 1]).toMatchObject({ key: POOLED_ROW_KEY, label: "More effects" });

    const pinned = viewerGroupsFromGalleryRows({
      rows,
      allGroups: rows,
      pinnedSlug: "sv-18",
    });
    expect(pinned[0].items[pinned[0].items.length - 1]?.slug).toBe("sv-18");
    expect(pinned.map((entry) => entry.key)).toEqual(["symmetric-vision", "oracle-emissary"]);
  });
});
