import type { CostEstimate } from "./checkEstimate";
import type { TranslationRecordKind } from "./liveTranslation";
import type { StyleCheck, StyleCheckKind } from "./styleChecks";

export const CHECK_FINDINGS_PAGE_SIZE = 50;
export const CHECK_SELECTION_MAX = 2000;
export const CHECK_DISMISS_MAX = 200;

export type CheckScope =
  | { kind: "record"; recordKind: TranslationRecordKind; slug: string }
  | { kind: "kind"; recordKind: TranslationRecordKind }
  | { kind: "all" };
export type CheckRunKind = "mechanical" | "model";
export type CheckRunStatus = "queued" | "running" | "done" | "cancelled" | "failed" | "stopped";
export type CheckStopReason = "credits" | "rate-limited" | "ceiling";
export const CHECK_SPEND_CEILING = 1.25;
export type CheckRunTrigger = "style-guide-approval" | "manual";
export type CheckRule = StyleCheck & { digest: string };
export type CheckLayer = "machine" | "approved";
export type FindingRecord = { kind: TranslationRecordKind; slug: string };
export type CheckResume = { runId: string; reviewed: number };

export type CheckRun = {
  id: string;
  locale: string;
  check: CheckRunKind;
  scope: CheckScope;
  trigger: CheckRunTrigger;
  status: CheckRunStatus;
  rulesDigest: string;
  rules: number;
  total: number;
  processed: number;
  checked: number;
  found: number;
  estimate: CostEstimate | null;
  usage: { prompt: number; completion: number; requests: number } | null;
  requestedBy: string;
  requestedAt: number;
  startedAt: number | null;
  updatedAt: number;
  finishedAt: number | null;
  cancelledBy: string | null;
  error: string | null;
  skipped: number;
  stopReason: CheckStopReason | null;
};

export type CheckFindingView = {
  key: string;
  ruleId: string;
  layer: CheckLayer;
  english: string;
  target: string;
  message: string;
  fixed?: string;
  where: string;
  pages: number;
  href: string;
  current: boolean;
  locked: boolean;
  section: string | null;
  safety: boolean;
  reopened: boolean;
  action: "apply" | "suggestion";
  why?: string;
};

export type CheckGroup = {
  ruleId: string;
  label: string;
  kind: StyleCheckKind;
  rule?: number;
  digest: string;
  count: number;
  machine: number;
  approved: number;
  safety: number;
  reopened: number;
  safetyKind: boolean;
  sample: Array<Pick<CheckFindingView, "key" | "english" | "target" | "message" | "layer" | "section" | "safety" | "reopened">>;
  checkedAt: number | null;
};

export type ModelCheckEstimate = CostEstimate & { digest: string; pages: number; scope: CheckScope; resume?: CheckResume; ceiling: { requests: number; usd: number | null } };

export type ApplyEstimate = {
  digest: string;
  applicable: string[];
  refused: Array<{ key: string; why: string }>;
  paragraphs: number;
  pages: number;
  estimate: CostEstimate;
};

export type ApplyOutcome = { runId: string | null; applied: number; paragraphs: number; pages: number; refused: ApplyEstimate["refused"] };

export type CheckRunsResponse = { ok: true; locale: string; runs: CheckRun[]; rules: number };
export type CheckFindingsResponse = { ok: true; locale: string; ruleId: string; items: CheckFindingView[]; total: number; offset: number; pageSize: number };
