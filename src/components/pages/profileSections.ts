export const PROFILE_SECTION_IDS = {
  replications: "profile-replications",
  effectArticles: "profile-effect-articles",
  reviewedArticles: "profile-reviewed-articles",
  tripReports: "profile-trip-reports",
  history: "profile-edit-history",
} as const;

/** Anchored sections clear the sticky site header. */
export const PROFILE_SECTION_ANCHOR_CLASS = "scroll-mt-[calc(var(--site-header-height)+1rem)]";
