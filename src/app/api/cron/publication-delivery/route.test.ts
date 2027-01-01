import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TRANSLATION_LOCALE_CODES } from "@/i18n/localeRegistry.mjs";

const mocks = vi.hoisted(() => ({
  claimDue: vi.fn(),
  recordDelivery: vi.fn(async (_args: Record<string, unknown>) => undefined),
  dispatch: vi.fn(async () => [{ target: "https://dose.wiki", status: "accepted", attempts: 1, verification: "verified" }]),
  enqueue: vi.fn(async () => ({ queued: 14, skippedLocked: 0 })),
  publishPublicCache: vi.fn(async () => []),
  revalidatePath: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@server/postgres/runtime/backend", () => ({ getDataBackend: () => "postgres" }));
vi.mock("@server/data/serverWriteCapability", () => ({
  getServerDataWriteCapability: () => ({
    ok: true,
    capability: {
      client: {
        mutationAsService: async (_ref: unknown, args: Record<string, unknown>) => {
          if ("id" in args) return mocks.recordDelivery(args);
          return mocks.claimDue();
        },
      },
    },
  }),
}));
vi.mock("@server/next/publicationDispatch", () => ({
  dispatchPublicationSignal: mocks.dispatch,
}));
vi.mock("@server/next/publishPublicCache", () => ({
  publishPublicCache: mocks.publishPublicCache,
}));
vi.mock("@server/translation/segmentStore", () => ({
  enqueueTranslationJobs: mocks.enqueue,
}));

import { GET } from "./route";
import { publishReplicationRecords } from "../../dev/replications/publishReplicationRecord";
import { revalidateContributorSurfaces } from "../../dev/contributor-profile/contributorRevalidation";

describe("auto-enqueue translation hooks cover all translation locales", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("CRON_SECRET", "cron-fixture");
    vi.stubEnv("DATA_WRITES_FROZEN", "0");
    mocks.claimDue.mockResolvedValue([
      {
        _id: "pub-1",
        key: "{\"kind\":\"article\",\"slug\":\"lsd\"}",
        target: { kind: "article", slug: "lsd" },
        revision: "rev-1",
        generation: 2,
        pending: true,
        nextAttemptAt: 0,
        attempts: 1,
        receipts: [],
        committedAt: Date.now(),
      },
    ]);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("enqueues all 14 translation locales during publication delivery", async () => {
    const response = await GET(
      new Request("https://editor.dose.wiki/api/cron/publication-delivery", {
        headers: { authorization: "Bearer cron-fixture" },
      }),
    );

    expect(response.status).toBe(200);
    expect(TRANSLATION_LOCALE_CODES.length).toBe(14);
    expect(mocks.enqueue).toHaveBeenCalledWith(
      TRANSLATION_LOCALE_CODES,
      ["lsd"],
      { publication: { id: "pub-1", generation: 2 } },
    );
  });

  it("enqueues all 14 translation locales when publishing replications", async () => {
    await publishReplicationRecords(["drifting-example"], []);

    expect(mocks.enqueue).toHaveBeenCalledWith(
      TRANSLATION_LOCALE_CODES,
      ["replication/drifting-example"],
    );
  });

  it("enqueues all 14 translation locales when updating contributor profiles", async () => {
    await revalidateContributorSurfaces({
      contributorKeys: ["Ada_Lovelace"],
      scope: "profile",
    });

    expect(mocks.enqueue).toHaveBeenCalledWith(
      TRANSLATION_LOCALE_CODES,
      ["profile/ada_lovelace"],
    );
  });
});
