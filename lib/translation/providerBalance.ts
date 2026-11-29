export const INSUFFICIENT_CREDITS_ERROR = "Stopped: the model provider reports insufficient credits (HTTP 402). Claimed jobs were released untouched.";

export function isInsufficientCredits(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const failure = current as { status?: unknown; providerStatus?: unknown };
    if (failure.status === 402 || failure.providerStatus === 402) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

const OPENROUTER_API = "https://openrouter.ai/api/v1";
const BALANCE_TIMEOUT_MS = 15_000;

export type ProviderBalanceSource = "account credits" | "key limit" | "key budget";

export type ProviderBalance = {
  availableUsd: number | null;
  limitedBy: ProviderBalanceSource | null;
  readings: Array<{ source: ProviderBalanceSource; remainingUsd: number }>;
  unavailable: string[];
};

type FetchLike = (input: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

function finite(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

type JsonRead = { body: unknown; reason?: undefined } | { body?: undefined; reason: string };

async function readJson(fetchImpl: FetchLike, apiKey: string, path: string): Promise<JsonRead> {
  try {
    const response = await fetchImpl(`${OPENROUTER_API}${path}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(BALANCE_TIMEOUT_MS),
    });
    if (!response.ok) return { reason: `${path} answered HTTP ${response.status}` };
    return { body: await response.json() };
  } catch (error) {
    return { reason: `${path} failed: ${error instanceof Error ? error.name : "request error"}` };
  }
}

export async function readProviderBalance(apiKey: string, fetchImpl: FetchLike = fetch as unknown as FetchLike): Promise<ProviderBalance> {
  const readings: ProviderBalance["readings"] = [];
  const unavailable: string[] = [];
  const [credits, key] = await Promise.all([readJson(fetchImpl, apiKey, "/credits"), readJson(fetchImpl, apiKey, "/key")]);
  if (credits.reason === undefined) {
    const data = (credits.body as { data?: { total_credits?: unknown; total_usage?: unknown } } | null)?.data;
    const total = finite(data?.total_credits);
    const used = finite(data?.total_usage);
    if (total !== null && used !== null) readings.push({ source: "account credits", remainingUsd: total - used });
    else unavailable.push("/credits returned no balance");
  } else unavailable.push(credits.reason);
  if (key.reason === undefined) {
    const data = (key.body as { data?: { limit_remaining?: unknown; effective_budget?: { remaining_usd?: unknown } | null } } | null)?.data;
    const limitRemaining = finite(data?.limit_remaining);
    if (limitRemaining !== null) readings.push({ source: "key limit", remainingUsd: limitRemaining });
    const budgetRemaining = finite(data?.effective_budget?.remaining_usd);
    if (budgetRemaining !== null) readings.push({ source: "key budget", remainingUsd: budgetRemaining });
  } else unavailable.push(key.reason);
  const lowest = readings.reduce<ProviderBalance["readings"][number] | null>((min, reading) => (min === null || reading.remainingUsd < min.remainingUsd ? reading : min), null);
  return { availableUsd: lowest?.remainingUsd ?? null, limitedBy: lowest?.source ?? null, readings, unavailable };
}

export type BalanceDecision = { allowed: boolean; reason: string };

export function decideBalance(estimateUsd: number | null, availableUsd: number | null, override: boolean): BalanceDecision {
  if (estimateUsd === null) return { allowed: override, reason: "the model has no price in scripts/translation/model-pricing.mjs" };
  if (availableUsd === null) return { allowed: override, reason: "the provider balance could not be read" };
  if (availableUsd < estimateUsd) return { allowed: override, reason: "the provider balance is below the estimate" };
  return { allowed: true, reason: "the provider balance covers the estimate" };
}
