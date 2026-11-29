import { describe, expect, it } from "vitest";

import { TranslationTransportError } from "../../scripts/translation/engine.mjs";
import { FluencyProviderError } from "./fluencyReview";
import { decideBalance, isInsufficientCredits, readProviderBalance } from "./providerBalance";

const KEY = "sk-or-v1-test-key-that-must-not-leak";

function responder(routes: Record<string, { status: number; body?: unknown } | Error>) {
  const calls: Array<{ url: string; authorization: string }> = [];
  const fetchImpl = async (url: string, init: { headers: Record<string, string> }) => {
    calls.push({ url, authorization: init.headers.Authorization });
    const route = routes[new URL(url).pathname.replace("/api/v1", "")];
    if (route instanceof Error) throw route;
    if (!route) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: route.status < 400, status: route.status, json: async () => route.body };
  };
  return { fetchImpl, calls };
}

describe("decideBalance", () => {
  it("queues when the balance covers the estimate", () => {
    expect(decideBalance(5, 12, false)).toEqual({ allowed: true, reason: "the provider balance covers the estimate" });
  });

  it("refuses when the balance is below the estimate unless overridden", () => {
    expect(decideBalance(7.4, 2, false).allowed).toBe(false);
    expect(decideBalance(7.4, 2, true).allowed).toBe(true);
  });

  it("refuses when the balance or the price is unknown unless overridden", () => {
    expect(decideBalance(7.4, null, false)).toMatchObject({ allowed: false, reason: "the provider balance could not be read" });
    expect(decideBalance(null, 50, false).allowed).toBe(false);
    expect(decideBalance(7.4, null, true).allowed).toBe(true);
  });
});

describe("readProviderBalance", () => {
  it("takes the lowest of account credits, key limit and key budget", async () => {
    const { fetchImpl } = responder({
      "/credits": { status: 200, body: { data: { total_credits: 100, total_usage: 90 } } },
      "/key": { status: 200, body: { data: { limit_remaining: 25, effective_budget: { remaining_usd: 4 } } } },
    });
    const balance = await readProviderBalance(KEY, fetchImpl);
    expect(balance.availableUsd).toBe(4);
    expect(balance.limitedBy).toBe("key budget");
  });

  it("returns an unknown balance when neither endpoint answers, without the key in any message", async () => {
    const { fetchImpl, calls } = responder({ "/credits": { status: 403 }, "/key": new Error(`network failed for ${KEY}`) });
    const balance = await readProviderBalance(KEY, fetchImpl);
    expect(balance.availableUsd).toBeNull();
    expect(decideBalance(1, balance.availableUsd, false).allowed).toBe(false);
    expect(JSON.stringify(balance)).not.toContain(KEY);
    expect(calls.every((call) => call.url.startsWith("https://openrouter.ai/api/v1/") && !call.url.includes(KEY))).toBe(true);
  });
});

describe("isInsufficientCredits", () => {
  it("finds a 402 on the error or its causes", () => {
    expect(isInsufficientCredits(Object.assign(new Error("Provider request failed"), { status: 402 }))).toBe(true);
    expect(isInsufficientCredits(Object.assign(new Error("wrapped"), { cause: Object.assign(new Error("inner"), { status: 402 }) }))).toBe(true);
    expect(isInsufficientCredits(Object.assign(new Error("rate limited"), { status: 429 }))).toBe(false);
  });

  it("is the one test the translation worker, the operator run loop and the model check share", () => {
    const provider = Object.assign(new Error("Payment required"), { status: 402 });
    expect(isInsufficientCredits(new TranslationTransportError(provider))).toBe(true);
    expect(isInsufficientCredits(new FluencyProviderError("The model request failed", 402))).toBe(true);
    expect(new FluencyProviderError("The model request failed", 402).code).toBe("FLUENCY_PROVIDER_CREDITS");
    expect(isInsufficientCredits(new FluencyProviderError("The model request failed", 429))).toBe(false);
    expect(isInsufficientCredits(new FluencyProviderError("The model request failed", null))).toBe(false);
  });
});
