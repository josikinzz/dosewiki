import { costUsd, MEASURED_TOKENS_PER_SEGMENT, PRICES_CHECKED_ON } from "../../scripts/translation/model-pricing.mjs";
import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { publicRecords, segmentsOf, workUnitsOf, type TranslationRecordKind } from "./liveTranslation";
import { decideBalance, INSUFFICIENT_CREDITS_ERROR, readProviderBalance, type BalanceDecision, type ProviderBalance } from "./providerBalance";
import {
  pendingTranslationHashes,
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

const CORPUS_MEMO_MS = 10 * 60 * 1000;
const corpusMemo = new Map<string, { at: number; hashes: Promise<string[]> }>();

async function corpusHashes(reads: PublicDataReadAdapter, kinds: readonly TranslationRecordKind[], now: number): Promise<string[]> {
  const key = [...kinds].sort().join(",");
  const memo = corpusMemo.get(key);
  if (memo && now - memo.at < CORPUS_MEMO_MS) return memo.hashes;
  const hashes = (async () => {
    const unique = new Set<string>();
    for (const kind of kinds) {
      for (const record of await publicRecords(reads, kind)) {
        for (const unit of workUnitsOf(segmentsOf(record, kind), kind)) unique.add(unit.hash);
      }
    }
    return [...unique];
  })();
  corpusMemo.set(key, { at: now, hashes });
  hashes.catch(() => corpusMemo.delete(key));
  return hashes;
}

export type QueueSpendCheck = {
  uniqueSegments: number;
  estimate: SpendEstimate;
  everything: SpendEstimate;
  balance: ProviderBalance | null;
  decision: BalanceDecision;
  overridden: boolean;
};

export async function checkQueueSpend(input: {
  reads: PublicDataReadAdapter;
  locale: string;
  promptVersion: string;
  kinds: readonly TranslationRecordKind[];
  model: string;
  apiKey: string | undefined;
  allowLowBalance: boolean;
  now?: number;
}): Promise<QueueSpendCheck> {
  const now = input.now ?? Date.now();
  const [hashes, perSegment, balance] = await Promise.all([
    corpusHashes(input.reads, input.kinds, now),
    readTokensPerSegment(now),
    input.apiKey ? readProviderBalance(input.apiKey) : Promise.resolve(null),
  ]);
  const due = (await pendingTranslationHashes(input.locale, hashes, input.promptVersion)).length;
  const estimate = estimateSpend(input.model, due, perSegment);
  const decision = decideBalance(estimate.costUsd, balance?.availableUsd ?? null, input.allowLowBalance);
  const covered = decideBalance(estimate.costUsd, balance?.availableUsd ?? null, false).allowed;
  return {
    uniqueSegments: hashes.length,
    estimate,
    everything: estimateSpend(input.model, hashes.length, perSegment),
    balance,
    decision,
    overridden: decision.allowed && !covered,
  };
}

export type QueueSpendCheckView = {
  model: string;
  pricesCheckedOn: string;
  segments: { unique: number; due: number };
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
    segments: { unique: check.uniqueSegments, due: check.estimate.segments },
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
    return { ok: false, error: "Spend figures could not be read. Apply migration 0030 before this release." };
  }
}
