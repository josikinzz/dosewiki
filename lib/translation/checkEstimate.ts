export const ESTIMATE_PRICES_CHECKED_ON = "2026-11-28";

const PRICE_PER_MILLION: Readonly<Record<string, { prompt: number; completion: number }>> = {
  "z-ai/glm-5.3-flash": { prompt: 0.15, completion: 0.5 },
  "z-ai/glm-5.3": { prompt: 0.0699, completion: 1.4 },
  "z-ai/glm-4.7-flash": { prompt: 0.0605, completion: 0.4 },
};

const RETRANSLATION_TOKENS_PER_PARAGRAPH = { prompt: 810, completion: 145 };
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
  const price = Object.prototype.hasOwnProperty.call(PRICE_PER_MILLION, input.model) ? PRICE_PER_MILLION[input.model] : null;
  const promptTokens = input.kind === "retranslate"
    ? input.paragraphs * RETRANSLATION_TOKENS_PER_PARAGRAPH.prompt
    : Math.round(input.requests * (FLUENCY_SYSTEM_TOKENS + input.styleGuideChars / 1.5) + input.sourceChars / 4 + input.targetChars * 1.2);
  const completionTokens = input.paragraphs * (input.kind === "retranslate" ? RETRANSLATION_TOKENS_PER_PARAGRAPH.completion : FLUENCY_COMPLETION_TOKENS_PER_PARAGRAPH);
  const usd = price ? (promptTokens / 1e6) * price.prompt + (completionTokens / 1e6) * price.completion : null;
  return {
    model: input.model,
    paragraphs: input.paragraphs,
    requests: input.kind === "retranslate" ? input.paragraphs : input.requests,
    promptTokens,
    completionTokens,
    usd,
    pricesCheckedOn: ESTIMATE_PRICES_CHECKED_ON,
  };
}

export function usageCost(model: string, usage: { prompt: number; completion: number }): number | null {
  const price = Object.prototype.hasOwnProperty.call(PRICE_PER_MILLION, model) ? PRICE_PER_MILLION[model] : null;
  return price ? (usage.prompt / 1e6) * price.prompt + (usage.completion / 1e6) * price.completion : null;
}

export function formatEstimateUsd(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "unknown";
  return value < 1 ? `$${value.toFixed(3)}` : `$${value.toFixed(2)}`;
}
