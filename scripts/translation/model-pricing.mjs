export const PRICES_CHECKED_ON = "2026-11-28";

export const MODEL_PRICING = Object.freeze({
  "z-ai/glm-5.3-flash": Object.freeze({ prompt: 0.15, completion: 0.5 }),
  "z-ai/glm-5.3": Object.freeze({ prompt: 0.0699, completion: 1.4 }),
  "z-ai/glm-4.7-flash": Object.freeze({ prompt: 0.0605, completion: 0.4 }),
});

export const MEASURED_TOKENS_PER_SEGMENT = Object.freeze({ prompt: 810, completion: 145, measuredOn: "2026-11-28" });

export function modelPrice(model) {
  return Object.hasOwn(MODEL_PRICING, model) ? MODEL_PRICING[model] : null;
}

export function costUsd(model, usage) {
  const price = modelPrice(model);
  if (!price) return null;
  return (Number(usage.prompt ?? 0) / 1e6) * price.prompt + (Number(usage.completion ?? 0) / 1e6) * price.completion;
}

export function formatUsd(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "unknown";
  return value < 1 ? `$${value.toFixed(3)}` : `$${value.toFixed(2)}`;
}

export function formatTokens(value) {
  const number = Number(value ?? 0);
  if (number >= 1e6) return `${(number / 1e6).toFixed(2)}M`;
  if (number >= 1e3) return `${(number / 1e3).toFixed(1)}k`;
  return String(number);
}
