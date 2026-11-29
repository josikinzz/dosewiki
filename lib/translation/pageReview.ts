import type { NarrativeOverlayDecision } from "./reviewTypes";

export type PageReviewState = {
  reviewed: number;
  total: number;
  latestApprovedAt: number | null;
  needsRecheck: number;
  machine: number;
  untranslated: number;
};

export type PageTranslationStatus = "human_reviewed" | "machine_translated" | "untranslated";

export function pageReviewState(
  decisions: readonly (NarrativeOverlayDecision | null)[],
  approvedAt: readonly (number | null)[],
  machineTranslated: readonly boolean[] = [],
): PageReviewState {
  let reviewed = 0;
  let needsRecheck = 0;
  let machine = 0;
  let latestApprovedAt: number | null = null;
  decisions.forEach((decision, index) => {
    if (decision === "apply-recheck") {
      needsRecheck += 1;
      return;
    }
    if (decision !== "apply") {
      if (machineTranslated[index]) machine += 1;
      return;
    }
    reviewed += 1;
    const at = approvedAt[index];
    if (at !== null && at !== undefined && (latestApprovedAt === null || at > latestApprovedAt)) latestApprovedAt = at;
  });
  const total = decisions.length;
  return { reviewed, total, latestApprovedAt, needsRecheck, machine, untranslated: total - reviewed - needsRecheck - machine };
}

export function isFullyReviewed(state: PageReviewState): boolean {
  return state.total > 0 && state.reviewed === state.total;
}

export function pageTranslationStatus(state: PageReviewState): PageTranslationStatus {
  if (isFullyReviewed(state)) return "human_reviewed";
  return state.reviewed + state.needsRecheck + state.machine > 0 ? "machine_translated" : "untranslated";
}
