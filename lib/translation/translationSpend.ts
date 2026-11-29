import { costUsd, MEASURED_TOKENS_PER_SEGMENT, PRICES_CHECKED_ON } from "../../scripts/translation/model-pricing.mjs";
import type { PublicDataReadAdapter } from "../data/publicData.reads";
import type { TranslationContext, TranslationRecordKind } from "./liveTranslation";
import { countSegmentsToSend, type LockedPagesRule, type SegmentDemand } from "./segmentDemand";
import { decideBalance, INSUFFICIENT_CREDITS_ERROR, readProviderBalance, type BalanceDecision, type ProviderBalance } from "./providerBalance";
import {
  readActiveTranslationCreditStop,
  readMeasuredTokensPerSegment,
  readTranslationRunSpend,
  readTranslationSpendSince,
  type TranslationCreditStop,
} from "./segmentStore";

export const SPEND_MEASUREMENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_MEASURED_SEGMENTS = 200;

export type TokensPerSegment = { prompt: number; completion: number; source: "measured" | "recorded default"; segments: number | null };

export async function readTokensPerSegment(now: number = Date.now()): Promise<TokensPerSegment> {
  const measured = await readMeasuredTokensPerSegment(now - SPEND_MEASUREMENT_WINDOW_MS);
  if (measured && measured.segments >= MIN_MEASURED_SEGMENTS) {
    return { prompt: measured.prompt, completion: measured.completion, source: "measured", segments: measured.segments };
  }
  return { prompt: MEASURED_TOKENS_PER_SEGMENT.prompt, completion: MEASURED_TOKENS_PER_SEGMENT.completion, source: "recorded default", segments: null };
}

export type SpendEstimate = { segments: number; prompt: number; completion: number; costUsd: number | null; perSegment: TokensPerSegment };

export function estimateSpend(model: string, segments: number, perSegment: TokensPerSegment): SpendEstimate {
  const prompt = Math.round(segments * perSegment.prompt);
  const completion = Math.round(segments * perSegment.completion);
  return { segments, prompt, completion, costUsd: costUsd(model, { prompt, completion }), perSegment };
}

export type QueueSpendCheck = {
  uniqueSegments: number;
  countedFrom: SegmentDemand["countedFrom"];
  estimate: SpendEstimate;
  everything: SpendEstimate;
  balance: ProviderBalance | null;
  decision: BalanceDecision;
  overridden: boolean;
};

export async function checkSpend(input: {
  model: string;
  demand: Pick<SegmentDemand, "machine" | "due" | "countedFrom">;
  apiKey: string | undefined;
  allowLowBalance: boolean;
  now?: number;
}): Promise<QueueSpendCheck> {
  const now = input.now ?? Date.now();
  const [perSegment, balance] = await Promise.all([
    readTokensPerSegment(now),
    input.apiKey ? readProviderBalance(input.apiKey) : Promise.resolve(null),
  ]);
  const estimate = estimateSpend(input.model, input.demand.due, perSegment);
  const decision = decideBalance(estimate.costUsd, balance?.availableUsd ?? null, input.allowLowBalance);
  const covered = decideBalance(estimate.costUsd, balance?.availableUsd ?? null, false).allowed;
  return {
    uniqueSegments: input.demand.machine,
    countedFrom: input.demand.countedFrom,
    estimate,
    everything: estimateSpend(input.model, input.demand.machine, perSegment),
    balance,
    decision,
    overridden: decision.allowed && !covered,
  };
}

export type BalanceCheck = { allowed: boolean; overridden: boolean; reason: string; availableUsd: number | null; limitedBy: ProviderBalance["limitedBy"] };

type BalanceReader = (apiKey: string) => Promise<ProviderBalance>;

export async function checkBalanceForEstimate(input: {
  estimateUsd: number | null;
  apiKey: string | undefined;
  allowLowBalance: boolean;
  readBalance?: BalanceReader;
}): Promise<BalanceCheck> {
  const balance = input.apiKey ? await (input.readBalance ?? readProviderBalance)(input.apiKey) : null;
  const available = balance?.availableUsd ?? null;
  const decision = decideBalance(input.estimateUsd, available, input.allowLowBalance);
  const covered = decideBalance(input.estimateUsd, available, false).allowed;
  return {
    allowed: decision.allowed,
    overridden: decision.allowed && !covered,
    reason: balance ? decision.reason : "the server has no OPENROUTER_API_KEY to read the provider balance",
    availableUsd: available,
    limitedBy: balance?.limitedBy ?? null,
  };
}

export const UNCHECKED_QUEUE_LIMIT_USD = 1;

export type AutomaticQueueGate = { allowed: boolean; estimateUsd: number | null; balanceChecked: boolean; reason: string };

export async function gateAutomaticQueue(input: {
  model: string;
  segments: number;
  apiKey: string | undefined;
  now?: number;
  readBalance?: BalanceReader;
}): Promise<AutomaticQueueGate> {
  const small = `the estimate is under ${UNCHECKED_QUEUE_LIMIT_USD} US dollar`;
  if (input.segments <= 0) return { allowed: true, estimateUsd: 0, balanceChecked: false, reason: small };
  const estimate = estimateSpend(input.model, input.segments, await readTokensPerSegment(input.now ?? Date.now()));
  if (estimate.costUsd !== null && estimate.costUsd < UNCHECKED_QUEUE_LIMIT_USD) return { allowed: true, estimateUsd: estimate.costUsd, balanceChecked: false, reason: small };
  const check = await checkBalanceForEstimate({ estimateUsd: estimate.costUsd, apiKey: input.apiKey, allowLowBalance: false, readBalance: input.readBalance });
  return { allowed: check.allowed, estimateUsd: estimate.costUsd, balanceChecked: true, reason: check.reason };
}

export async function checkQueueSpend(input: {
  reads: PublicDataReadAdapter;
  context: TranslationContext;
  kinds: readonly TranslationRecordKind[];
  slugs: readonly string[];
  outdated?: readonly string[];
  lockedPages: LockedPagesRule;
  forced?: boolean;
  model: string;
  apiKey: string | undefined;
  allowLowBalance: boolean;
  now?: number;
}): Promise<QueueSpendCheck> {
  const demand = await countSegmentsToSend({
    reads: input.reads, context: input.context, kinds: input.kinds, slugs: input.slugs, outdated: input.outdated,
    lockedPages: input.lockedPages, forced: input.forced === true, now: input.now,
  });
  return checkSpend({ model: input.model, demand, apiKey: input.apiKey, allowLowBalance: input.allowLowBalance, now: input.now });
}

export type QueueSpendCheckView = {
  model: string;
  pricesCheckedOn: string;
  segments: { unique: number; due: number; countedFrom: SegmentDemand["countedFrom"] };
  estimateUsd: number | null;
  everythingUsd: number | null;
  perSegment: { prompt: number; completion: number; source: TokensPerSegment["source"] };
  balance: { availableUsd: number | null; limitedBy: ProviderBalance["limitedBy"]; unavailable: string[] } | null;
  allowed: boolean;
  overridden: boolean;
  reason: string;
};

export function queueSpendCheckView(model: string, check: QueueSpendCheck): QueueSpendCheckView {
  return {
    model,
    pricesCheckedOn: PRICES_CHECKED_ON,
    segments: { unique: check.uniqueSegments, due: check.estimate.segments, countedFrom: check.countedFrom },
    estimateUsd: check.estimate.costUsd,
    everythingUsd: check.everything.costUsd,
    perSegment: { prompt: Math.round(check.estimate.perSegment.prompt), completion: Math.round(check.estimate.perSegment.completion), source: check.estimate.perSegment.source },
    balance: check.balance ? { availableUsd: check.balance.availableUsd, limitedBy: check.balance.limitedBy, unavailable: check.balance.unavailable } : null,
    allowed: check.decision.allowed,
    overridden: check.overridden,
    reason: check.balance ? check.decision.reason : "the server has no OPENROUTER_API_KEY to read the provider balance",
  };
}

export type SpendFigure = { prompt: number; completion: number; requests: number; segments: number; costUsd: number | null };
export type TranslationSpendView =
  | {
      ok: true;
      model: string;
      pricesCheckedOn: string;
      run: SpendFigure | null;
      lastDay: SpendFigure & { runs: number };
      creditStop: TranslationCreditStop | null;
    }
  | { ok: false; error: string };

const DAY_MS = 24 * 60 * 60 * 1000;

function figure(model: string, usage: { prompt: number; completion: number; requests: number; segments: number }): SpendFigure {
  return { prompt: usage.prompt, completion: usage.completion, requests: usage.requests, segments: usage.segments, costUsd: costUsd(model, usage) };
}

export async function readTranslationSpendView(model: string, runId: string | null, now: number = Date.now()): Promise<TranslationSpendView> {
  try {
    const [runs, day, creditStop] = await Promise.all([
      runId ? readTranslationRunSpend({ runIds: [runId], limit: 1 }) : Promise.resolve([]),
      readTranslationSpendSince(now - DAY_MS),
      readActiveTranslationCreditStop(INSUFFICIENT_CREDITS_ERROR),
    ]);
    return {
      ok: true,
      model,
      pricesCheckedOn: PRICES_CHECKED_ON,
      run: runs[0] ? figure(model, runs[0]) : null,
      lastDay: { ...figure(model, day), runs: day.runs },
      creditStop,
    };
  } catch (error) {
    console.error("[translation-spend] read failed", { message: error instanceof Error ? error.message : String(error) });
    return { ok: false, error: "Spend figures could not be read. Apply migration 0034 before this release." };
  }
}
