import type {
  PublicGalleryReplicationPreview,
  ReplicationArtistTypeTag,
  ReplicationContentFamily,
  ReplicationDrugClass,
  ReplicationViewingModeTag,
} from "@/types/replications";

export type GalleryMode = "artist" | "effect" | "year";
export type GalleryTypeFilter = "all" | "image" | "video" | "audio";
export type GalleryYearFilter = "all" | string;
export const UNDATED_YEAR_FILTER = "undated";
export type GalleryOrder = "curated" | "newest" | "oldest" | "alphabetical";
export type GalleryViewingFilter = "all" | ReplicationViewingModeTag;
export type GalleryArtistTypeFilter = "all" | ReplicationArtistTypeTag;
export type GalleryDrugFilter = "all" | string;
export type GalleryDrugClassFilter = "all" | ReplicationDrugClass;
export type GalleryContentFamilyFilter = "all" | ReplicationContentFamily;
export type GalleryEffectFilter = "all" | string;

export interface GalleryTaxonomyFilterState {
  viewing: GalleryViewingFilter;
  artistType: GalleryArtistTypeFilter;
  effect: GalleryEffectFilter;
  drug: GalleryDrugFilter;
  drugClass: GalleryDrugClassFilter;
  family: GalleryContentFamilyFilter;
}

export const DEFAULT_GALLERY_TAXONOMY_FILTERS: GalleryTaxonomyFilterState = {
  viewing: "all",
  artistType: "all",
  effect: "all",
  drug: "all",
  drugClass: "all",
  family: "all",
};

export function defaultGalleryOrder(mode: GalleryMode): GalleryOrder {
  return mode === "effect" ? "curated" : "newest";
}

/** Rails in the first server page. Keep it to about one screen of HTML. */
export const ARTIST_RAIL_INITIAL = 4;
/** Rails added by each later page. */
export const ARTIST_RAIL_PAGE = 16;
export const RAIL_PREVIEW_LIMIT = 8;

export interface GalleryGroup {
  key: string;
  label: string;
  href?: string;
  externalUrl?: string;
  count: number;
  imageCount: number;
  videoCount: number;
  audioCount: number;
  approvedReplicator?: boolean;
  creditKeys?: string[];
  items: PublicGalleryReplicationPreview[];
}

export interface GalleryCounts {
  total: number;
  artists: number;
  effects: number;
  images: number;
  videos: number;
}
