import type { ReviewReason } from "./reviewReason";
import type { GlossaryDetails } from "./glossaryDetails";
export type ReviewScope = "ui" | "glossary" | "narrative" | "qa-exception" | "note" | "model-suggestion" | "style-guide";
export type ApprovedGlossaryTerm = { digest: string; target: string };
export type ApprovedGlossaryTerms = Readonly<Record<string, ApprovedGlossaryTerm>>;
export type ReviewSnapshot = { source: string; target: string; context: string; provenance?: "compiled" | "human"; glossary?: GlossaryDetails; terms?: ApprovedGlossaryTerms };
export type ReviewState = { revision: number; draft: ReviewSnapshot | null; approved: ReviewSnapshot | null };
export type ReviewEntry = ReviewState & { locale: string; scope: ReviewScope; sourceId: string; updatedAt: number };
export type ReviewAction = "save" | "approve" | "restore";
export type ReviewHistoryAction = ReviewAction | "page-approve";
export type NarrativeOverlayDecision = "apply" | "apply-recheck" | "apply-outdated" | "stale";
export function narrativeOverlayApplies(decision: NarrativeOverlayDecision | null | undefined): decision is "apply" | "apply-recheck" | "apply-outdated" {
  return decision === "apply" || decision === "apply-recheck" || decision === "apply-outdated";
}
export type NarrativeRowStatus = "unreviewed" | "draft" | "approved" | "recheck" | "terms" | "outdated" | "stale";
export type ReviewHistoryEntry = {
  revision: number;
  action: ReviewHistoryAction;
  before: ReviewState;
  after: ReviewState;
  actor: string;
  reason: ReviewReason;
  glossaryExceptions: string[];
  createdAt: number;
};
export type ReviewMutation = {
  locale: string;
  scope: ReviewScope;
  sourceId: string;
  expectedRevision: number;
  action: ReviewAction;
  source: string;
  context: string;
  target?: string;
  glossary?: GlossaryDetails;
  restoreRevision?: number;
  actor: string;
  reason: ReviewReason | string;
  glossaryExceptions?: readonly string[];
};
