export const DATE_REPAIR_OPERATION: "repair-scrambled-dates";
export const DATE_REPAIR_OUTCOMES: Readonly<{
  REPAIRED: "repaired";
  HELD_APPROVED: "held-approved";
  HELD_LOCKED: "held-locked";
  NO_SINGLE_DATE: "no-single-date";
  PARTLY_REPAIRABLE: "partly-repairable";
  NEW_DEFECT: "new-defect";
}>;
export type DateRepairOutcome = (typeof DATE_REPAIR_OUTCOMES)[keyof typeof DATE_REPAIR_OUTCOMES];
export type DateRepairHold = "approved" | "locked";
export type DateRepairVerdict = {
  outcome: DateRepairOutcome;
  found: string[];
  left?: string[];
  added?: string[];
  to?: string;
  edits?: Array<{ from: string; to: string }>;
};
export type DateRepair = { hash: string; from: string; to: string; edits: Array<{ from: string; to: string }> };
export type DateRepairPlan = {
  locale: string;
  scanned: number;
  defective: number;
  counts: Record<DateRepairOutcome, number>;
  repairs: DateRepair[];
  remaining: Array<{ hash: string; outcome: DateRepairOutcome; found: string[] }>;
};
export function judgeDateRepair(input: { locale: string; source: string; target: string; held?: DateRepairHold | null }): DateRepairVerdict | null;
export function planDateRepairs(input: {
  locale: string;
  rows: ReadonlyArray<{ hash: string; source: string; target: string }>;
  held?: ReadonlyMap<string, DateRepairHold>;
}): DateRepairPlan;
export function dateRepairPlanDigest(input: { deployment: string; plans: readonly DateRepairPlan[] }): string;
export const DATE_RETRANSLATE_OPERATION: "retranslate-scrambled-dates";
export function retranslationCandidates(plan: DateRepairPlan): DateRepairPlan["remaining"];
export type DateRetranslatePlan = { locale: string; paragraphs: ReadonlyArray<{ hash: string; target: string }>; records: readonly string[]; sent: readonly string[] };
export function dateRetranslatePlanDigest(input: { deployment: string; plans: readonly DateRetranslatePlan[] }): string;
