import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_MODEL } from "../../scripts/translation/engine.mjs";
import type { ProviderBalance } from "./providerBalance";

vi.mock("./segmentStore", () => ({
  readMeasuredTokensPerSegment: vi.fn(async () => null),
  readActiveTranslationCreditStop: vi.fn(),
  readTranslationRunSpend: vi.fn(),
  readTranslationSpendSince: vi.fn(),
}));
vi.mock("./segmentDemand", () => ({ countSegmentsToSend: vi.fn() }));

const { checkBalanceForEstimate, gateAutomaticQueue, UNCHECKED_QUEUE_LIMIT_USD } = await import("./translationSpend");

const MODEL = DEFAULT_MODEL;
const balance = (availableUsd: number | null): ProviderBalance => ({
  availableUsd,
  limitedBy: availableUsd === null ? null : "account credits",
  readings: availableUsd === null ? [] : [{ source: "account credits", remainingUsd: availableUsd }],
  unavailable: availableUsd === null ? ["/credits answered HTTP 503"] : [],
});

describe("automatic retranslation queue gate", () => {
  const readBalance = vi.fn<(apiKey: string) => Promise<ProviderBalance>>();
  beforeEach(() => readBalance.mockReset());

  it("queues a small change without reading the balance", async () => {
    const gate = await gateAutomaticQueue({ model: MODEL, segments: 3, apiKey: undefined, readBalance });
    expect(gate.allowed).toBe(true);
    expect(gate.estimateUsd).toBeLessThan(UNCHECKED_QUEUE_LIMIT_USD);
    expect(readBalance).not.toHaveBeenCalled();
  });

  it("defers a large change when the balance is below the estimate", async () => {
    readBalance.mockResolvedValue(balance(0.5));
    const gate = await gateAutomaticQueue({ model: MODEL, segments: 500_000, apiKey: "test-key", readBalance });
    expect(gate).toMatchObject({ allowed: false, reason: "the provider balance is below the estimate" });
  });

  it("defers a large change when the balance cannot be read or no key is configured", async () => {
    readBalance.mockResolvedValue(balance(null));
    expect(await gateAutomaticQueue({ model: MODEL, segments: 500_000, apiKey: "test-key", readBalance })).toMatchObject({ allowed: false, reason: "the provider balance could not be read" });
    expect((await gateAutomaticQueue({ model: MODEL, segments: 500_000, apiKey: undefined, readBalance })).allowed).toBe(false);
  });

  it("defers when the model has no price, however small the change", async () => {
    const gate = await gateAutomaticQueue({ model: "unpriced/model", segments: 1, apiKey: "test-key", readBalance: async () => balance(1000) });
    expect(gate.allowed).toBe(false);
  });

  it("queues a large change the balance covers", async () => {
    readBalance.mockResolvedValue(balance(1_000_000));
    expect((await gateAutomaticQueue({ model: MODEL, segments: 500_000, apiKey: "test-key", readBalance })).allowed).toBe(true);
  });
});

describe("balance check before a priced start", () => {
  it("refuses below the estimate, and records an override as overridden", async () => {
    const readBalance = async () => balance(1);
    expect(await checkBalanceForEstimate({ estimateUsd: 4, apiKey: "test-key", allowLowBalance: false, readBalance })).toMatchObject({ allowed: false, overridden: false });
    expect(await checkBalanceForEstimate({ estimateUsd: 4, apiKey: "test-key", allowLowBalance: true, readBalance })).toMatchObject({ allowed: true, overridden: true });
    expect(await checkBalanceForEstimate({ estimateUsd: 0.5, apiKey: "test-key", allowLowBalance: false, readBalance })).toMatchObject({ allowed: true, overridden: false });
  });

  it("refuses when no key is configured", async () => {
    expect(await checkBalanceForEstimate({ estimateUsd: 0.01, apiKey: undefined, allowLowBalance: false })).toMatchObject({ allowed: false, reason: expect.stringContaining("OPENROUTER_API_KEY") });
  });
});
