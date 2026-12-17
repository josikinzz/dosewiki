import { WRITE_FREEZE_CODE } from "../../components/writeFreeze";
import { REVIEW_STATUS_NAMES, type QueueStatus } from "./reviewStatusNames";

export const REVIEW_FREEZE_COPY = "Writes are paused, so that was not saved.";

export type ReviewRefusalKind = "frozen" | "expired" | "forbidden" | "failed";

export interface ReviewRefusal {
  kind: ReviewRefusalKind;
  message: string;
}

export function describeReviewRefusal(status: number, payload: unknown, fallback: string): ReviewRefusal {
  const body = payload && typeof payload === "object" ? (payload as { error?: unknown; code?: unknown }) : null;
  if (status === 503 && body?.code === WRITE_FREEZE_CODE) return { kind: "frozen", message: REVIEW_FREEZE_COPY };
  if (status === 401) {
    return { kind: "expired", message: "Your sign-in has lapsed, so that was not saved. Sign in again in a new tab, then try again here." };
  }
  if (status === 403) {
    return { kind: "forbidden", message: typeof body?.error === "string" && body.error !== "Admin access required." ? body.error : "Only admins can mark an article reviewed." };
  }
  return { kind: "failed", message: typeof body?.error === "string" && body.error ? body.error : fallback };
}

export class ReviewWriteRefusal extends Error {
  readonly kind: ReviewRefusalKind;
  constructor(refusal: ReviewRefusal) {
    super(refusal.message);
    this.name = "ReviewWriteRefusal";
    this.kind = refusal.kind;
  }
}

export const REVIEW_STATE_TONE: Record<QueueStatus, "success" | "info" | "warning" | "neutral"> = {
  unverified: "neutral",
  completed: "success",
  stale: "info",
  in_progress: "warning",
  needed: "neutral",
};

export function reviewStateLabel(state: QueueStatus): string {
  return REVIEW_STATUS_NAMES[state];
}

export function describeProgress(reviewed: number, total: number): string {
  if (total > 0 && reviewed >= total) return `All ${total.toLocaleString()} reviewed`;
  return `${reviewed.toLocaleString()} of ${total.toLocaleString()} reviewed, ${(total - reviewed).toLocaleString()} to go`;
}

export type RecommendationState = "none" | "pending" | "stale" | null;

export interface ReviewAction {
  kind: "compare" | "recommend" | "sign" | "reviewed" | "pending" | "saving" | "unavailable";
  label: string;
  compact?: string;
  disabled?: boolean;
}

export function reviewAction({
  status, canSignOff, recommendation, available, saving,
}: {
  status: QueueStatus | undefined;
  canSignOff: boolean;
  recommendation: RecommendationState;
  available: boolean;
  saving: boolean;
}): ReviewAction {
  if (status === "completed") {
    const enabled = canSignOff && available && !saving;
    return { kind: "reviewed", label: enabled ? "Reviewed. Mark not reviewed" : "Reviewed", disabled: !enabled };
  }
  if (recommendation === "pending") return { kind: "pending", label: "Recommended", disabled: true };
  if (saving) return { kind: "saving", label: "Saving", disabled: true };
  if (!available || (!canSignOff && !recommendation)) return { kind: "unavailable", label: "Review unavailable", disabled: true };
  if (canSignOff) return { kind: "sign", label: status === "stale" ? "Confirm reviewed" : "Mark as reviewed" };
  return { kind: "recommend", label: recommendation === "stale" ? "Recommend again" : "Recommend as reviewed", compact: "Recommend" };
}

export function describeReviewRole(recommendation: RecommendationState, author?: string, email?: string | null): string | null {
  if (!recommendation) return null;
  if (recommendation === "pending") {
    const mine = email?.trim() && author?.trim().toLowerCase() === email.trim().toLowerCase();
    return mine ? "You recommended this version. Awaiting admin approval." : "Awaiting admin approval.";
  }
  if (recommendation === "stale") return "The article changed after the last recommendation. Recommending again covers this version.";
  return "An admin approves recommendations in Change Review.";
}

export function describeStatusChange(status: "completed" | "needed" | "in_progress", name: string): string {
  if (status === "completed") return `Marked ${name} reviewed.`;
  if (status === "in_progress") return `Held ${name}.`;
  return `Marked ${name} not reviewed.`;
}

export interface BatchSignOffCandidate {
  slug: string;
  name: string;
  status: QueueStatus;
  publishedRevision?: string;
}

export function batchSignOffCandidates<T extends BatchSignOffCandidate>(entries: readonly T[]): Array<T & { publishedRevision: string }> {
  return entries.filter((entry): entry is T & { publishedRevision: string } =>
    Boolean(entry.publishedRevision) && (entry.status === "stale" || entry.status === "needed" || entry.status === "unverified"));
}

export const BATCH_SIGN_OFF_CHUNK = 50;

export function offerBatchSignOff({ canSignOff, candidates, visible, total }: {
  canSignOff: boolean;
  candidates: number;
  visible: number;
  total: number;
}): boolean {
  if (!canSignOff || candidates === 0) return false;
  return visible < total || candidates <= BATCH_SIGN_OFF_CHUNK;
}

export function describeBatchSignOffResult(signed: number, skipped: number): string {
  const head = signed === 0 ? "No articles were confirmed." : `Confirmed ${signed.toLocaleString()} ${signed === 1 ? "article" : "articles"} reviewed.`;
  return skipped === 0 ? head : `${head} Skipped ${skipped.toLocaleString()}.`;
}
