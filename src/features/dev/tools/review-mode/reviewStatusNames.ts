import type { ReviewState } from "@/schema/substance/editorial";

export type QueueStatus = ReviewState | "unverified";

export const REVIEW_STATUS_NAMES: Record<QueueStatus, string> = {
  unverified: "Review unverified",
  needed: "Not reviewed",
  in_progress: "On hold",
  completed: "Reviewed",
  stale: "Changed since review",
};
