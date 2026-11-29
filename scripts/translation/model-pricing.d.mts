export type ModelPrice = { readonly prompt: number; readonly completion: number };
export type TokenUsage = { prompt?: number; completion?: number };
export const PRICES_CHECKED_ON: string;
export const MODEL_PRICING: Readonly<Record<string, ModelPrice>>;
export const MEASURED_TOKENS_PER_SEGMENT: Readonly<{ prompt: number; completion: number; measuredOn: string }>;
export function modelPrice(model: string): ModelPrice | null;
export function costUsd(model: string, usage: TokenUsage): number | null;
export function formatUsd(value: number | null | undefined): string;
export function formatTokens(value: number | null | undefined): string;
