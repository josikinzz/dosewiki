import { expect, it, vi } from "vitest";
import type { GalleryBrowseIndex } from "./galleryBrowseIndex";
import { parseGalleryBrowseState } from "@/features/replications/galleryUrlState";
import type { PublicGalleryReplicationPreview } from "@/types/replications";

vi.mock("./galleryBrowseIndex", () => ({ hydrateGalleryPage: async (rows: unknown[]) => rows }));

const { getGalleryBrowsePage, StaleGalleryCursorError } = await import("./galleryBrowsePage");

function indexOf(artists: number, cacheIdentity: string): GalleryBrowseIndex {
  const rows = Array.from({ length: artists }, (_, n) => ({
    _id: `w${n}`, slug: `w${n}`, title: `Work ${n}`, artist: `Artist ${String(n).padStart(3, "0")}`, type: "image",
  })) as unknown as PublicGalleryReplicationPreview[];
  const canonical = { rows, effects: [], directory: [], translationHashes: [], contentRevision: cacheIdentity };
  return { ...canonical, canonical, cacheIdentity } as GalleryBrowseIndex;
}
const browse = parseGalleryBrowseState(new URLSearchParams());

it("keeps loading for a page opened before the collection changed", async () => {
  const first = await getGalleryBrowsePage(indexOf(60, "before"), "en", browse);
  expect(first.nextCursor).not.toBeNull();
  const next = await getGalleryBrowsePage(indexOf(59, "after"), "en", browse, null, first.nextCursor);
  expect(next.data.length).toBeGreaterThan(0);
  const shown = new Set(first.data.map((item) => item._id));
  expect(next.data.filter((item) => shown.has(item._id))).toEqual([]);
  expect(next.groupTotal).toBe(59);
});

it("still refuses a cursor from another selection", async () => {
  const first = await getGalleryBrowsePage(indexOf(60, "same"), "en", browse);
  const other = parseGalleryBrowseState(new URLSearchParams("sort=oldest&q=work"));
  await expect(getGalleryBrowsePage(indexOf(60, "same"), "en", other, null, first.nextCursor))
    .rejects.toBeInstanceOf(StaleGalleryCursorError);
});
