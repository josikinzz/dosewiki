import { costUsd, MEASURED_TOKENS_PER_SEGMENT, PRICES_CHECKED_ON } from "../../scripts/translation/model-pricing.mjs";
import { INSUFFICIENT_CREDITS_ERROR } from "./providerBalance";
import {
  readLatestTranslationLaneRuns,
  readMeasuredTokensPerSegment,
  readTranslationRunSpend,
  readTranslationSpendSince,
  type TranslationJobMode,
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

export type SpendFigure = { prompt: number; completion: number; requests: number; segments: number; costUsd: number | null };
export type TranslationSpendView =
  | {
      ok: true;
      model: string;
      pricesCheckedOn: string;
      run: SpendFigure | null;
      lastDay: SpendFigure & { runs: number };
      creditStop: { mode: TranslationJobMode; startedAt: number } | null;
    }
  | { ok: false; error: string };

const DAY_MS = 24 * 60 * 60 * 1000;

function figure(model: string, usage: { prompt: number; completion: number; requests: number; segments: number }): SpendFigure {
  return { prompt: usage.prompt, completion: usage.completion, requests: usage.requests, segments: usage.segments, costUsd: costUsd(model, usage) };
}

export async function readTranslationSpendView(model: string, runId: string | null, now: number = Date.now()): Promise<TranslationSpendView> {
  try {
    const [runs, day, lanes] = await Promise.all([
      runId ? readTranslationRunSpend({ runIds: [runId], limit: 1 }) : Promise.resolve([]),
      readTranslationSpendSince(now - DAY_MS),
      readLatestTranslationLaneRuns(),
    ]);
    const stopped = lanes.find((lane) => lane.firstError === INSUFFICIENT_CREDITS_ERROR && now - lane.startedAt < DAY_MS);
    return {
      ok: true,
      model,
      pricesCheckedOn: PRICES_CHECKED_ON,
      run: runs[0] ? figure(model, runs[0]) : null,
      lastDay: { ...figure(model, day), runs: day.runs },
      creditStop: stopped ? { mode: stopped.mode, startedAt: stopped.startedAt } : null,
    };
  } catch (error) {
    console.error("[translation-spend] read failed", { message: error instanceof Error ? error.message : String(error) });
    return { ok: false, error: "Spend figures could not be read. Apply migration 0030 before this release." };
  }
}
