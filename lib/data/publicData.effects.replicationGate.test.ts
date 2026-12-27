import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GalleryReplication } from "../../src/types/replications";
import type { PublicDataReadAdapter } from "./publicData.reads";

let effects: typeof import("./publicData.effects");
beforeEach(async () => {
  vi.stubEnv("DATA_BACKEND", "postgres");
  vi.stubEnv("POSTGRES_POOLED_URL", "postgres://localhost/dosewiki_test");
  vi.stubEnv("POSTGRES_DIRECT_URL", undefined);
  vi.stubEnv("TARGET_POSTGRES_URL", undefined);
  vi.resetModules();
  const reads = await import("./publicData.reads");
  const rows = [
    row({ slug: "live-work" }),
    row({ slug: "fresh-upload", publication_state: "unpublished", rights_status: "unknown" }),
    row({ slug: "published-upload", publication_state: "published", source_url: "https://artist.test/work" }),
  ];
  reads.setPublicDataReadAdapterForTest({
    getPublicGalleryReplicationPage: async () => ({ items: rows, cursor: "done", isDone: true }),
    getPublicReplicationsBySlugs: async (slugs: string[]) => rows.filter((item) => slugs.includes(item.slug)),
  } as unknown as PublicDataReadAdapter);
  effects = await import("./publicData.effects");
});
afterEach(() => vi.unstubAllEnvs());

vi.mock("server-only", () => ({}));
vi.mock("react", () => ({
  cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
}));
vi.mock("next/cache", () => ({
  unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
}));

let seq = 0;

function row(overrides: Partial<GalleryReplication> = {}): GalleryReplication {
  seq += 1;
  return {
    _id: `id-${seq}`,
    _creationTime: seq,
    slug: `slug-${seq}`,
    title: `Work ${seq}`,
    artist: "Josie Kins",
    type: "image",
    storage_id: `storage-${seq}`,
    effect_slug: "geometry",
    format: "jpg",
    created_at: "2024-01-01T00:00:00.000Z",
    url: `https://cdn.test/${seq}.jpg`,
    ...overrides,
  };
}

describe("the replication publication gate", () => {
  it("withholds an unpublished studio upload until its provenance is complete and it publishes", async () => {
    expect((await effects.getPublicReplications()).map((item) => item.slug)).toEqual(["live-work", "published-upload"]);
    expect((await effects.getPublicReplicationsByEffect("geometry")).map((item) => item.slug)).toEqual([
      "live-work",
      "published-upload",
    ]);
  });
});
