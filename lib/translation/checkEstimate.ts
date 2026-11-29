import { costUsd, MEASURED_TOKENS_PER_SEGMENT, PRICES_CHECKED_ON } from "../../scripts/translation/model-pricing.mjs";

const FLUENCY_SYSTEM_TOKENS = 700;
const FLUENCY_COMPLETION_TOKENS_PER_PARAGRAPH = 30;

export type CostEstimate = {
  model: string;
  paragraphs: number;
  requests: number;
  promptTokens: number;
  completionTokens: number;
  usd: number | null;
  pricesCheckedOn: string;
};

export type EstimateInput =
  | { kind: "retranslate"; model: string; paragraphs: number }
  | { kind: "fluency"; model: string; paragraphs: number; requests: number; sourceChars: number; targetChars: number; styleGuideChars: number };

export function estimateModelCost(input: EstimateInput): CostEstimate {
  const promptTokens = input.kind === "retranslate"
    ? input.paragraphs * MEASURED_TOKENS_PER_SEGMENT.prompt
    : Math.round(input.requests * (FLUENCY_SYSTEM_TOKENS + input.styleGuideChars / 1.5) + input.sourceChars / 4 + input.targetChars * 1.2);
  const completionTokens = input.paragraphs * (input.kind === "retranslate" ? MEASURED_TOKENS_PER_SEGMENT.completion : FLUENCY_COMPLETION_TOKENS_PER_PARAGRAPH);
  const usd = costUsd(input.model, { prompt: promptTokens, completion: completionTokens });
  return {
    model: input.model,
    paragraphs: input.paragraphs,
    requests: input.kind === "retranslate" ? input.paragraphs : input.requests,
    promptTokens,
    completionTokens,
    usd,
    pricesCheckedOn: PRICES_CHECKED_ON,
  };
}
