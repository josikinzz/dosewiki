import type { NarrativeOverlayDecision } from "./reviewTypes";
import type { TranslationRecordKind } from "./liveTranslation";

export function coveragePagePath(kind: TranslationRecordKind, slug: string): string {
  const prefix: Record<TranslationRecordKind, string> = {
    article: "", effect: "/effects", report: "/reports", library: "/articles", replication: "/replications", profile: "/contributors",
  };
  return `${prefix[kind]}/${encodeURIComponent(kind === "profile" ? slug.toLowerCase() : slug)}`;
}

export type PageReviewState = {
  reviewed: number;
  total: number;
  latestApprovedAt: number | null;
  sourceChanged?: number;
};

export type PageReviewStatus = "machine" | "partly-reviewed" | "human-reviewed";

export function pageReviewState(
  decisions: readonly (NarrativeOverlayDecision | null)[],
  approvedAt: readonly (number | null)[],
): PageReviewState {
  let reviewed = 0;
  let sourceChanged = 0;
  let latestApprovedAt: number | null = null;
  decisions.forEach((decision, index) => {
    if (decision === "apply-outdated" || decision === "stale") sourceChanged += 1;
    if (decision !== "apply") return;
    reviewed += 1;
    const at = approvedAt[index];
    if (at !== null && at !== undefined && (latestApprovedAt === null || at > latestApprovedAt)) latestApprovedAt = at;
  });
  return { reviewed, total: decisions.length, latestApprovedAt, sourceChanged };
}

export function isFullyReviewed(state: PageReviewState): boolean {
  return state.total > 0 && state.reviewed === state.total;
}

export function pageReviewStatus(state: PageReviewState | undefined): PageReviewStatus {
  if (!state || state.reviewed === 0) return "machine";
  return isFullyReviewed(state) ? "human-reviewed" : "partly-reviewed";
}
