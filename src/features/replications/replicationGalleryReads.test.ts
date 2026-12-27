import { describe, expect, it, vi } from "vitest";

import type { QueryCtx } from "@server/postgres/runtime/server";
import { PublicProjectionReader } from "@server/postgres/runtime/dbPublicReads";
import { documentToRow } from "@server/postgres/documentCodec";
import {
  getPublicGalleryPageHandler,
  getPublicReplicationSortRowsHandler,
} from "../../../server/lib/replicationGalleryReads";
import { resolveArtistViewerRawArtists } from "@server/next/artistViewerCollection";
import { migratedPGlite, pglitePool } from "@/test/pglite";

vi.mock("server-only", () => ({}));

describe("public replication gallery pagination", () => {
  it("returns one slim publishable page and advances the opaque Postgres cursor", async () => {
    const paginate = vi.fn().mockResolvedValue({
      page: [
        {
          _id: "work-id",
          _creationTime: 1,
          slug: "work",
          title: "Work",
          artist: "Artist",
          type: "image",
          format: "webp",
          storage_id: "storage-work",
          created_at: "2026-01-01",
        },
        {
          _id: "figure-id",
          _creationTime: 2,
          slug: "figure",
          title: "Figure",
          artist: "Artist",
          role: "figure",
          type: "image",
          format: "webp",
          storage_id: "storage-figure",
          created_at: "2026-01-02",
        },
        {
          _id: "duplicate-id",
          _creationTime: 3,
          slug: "duplicate",
          title: "Duplicate",
          artist: "Artist",
          publication_state: "duplicate-suppressed",
          duplicate_of_replication_id: "work-id",
          type: "image",
          format: "webp",
          storage_id: "storage-duplicate",
          created_at: "2026-01-03",
        },
        {
          _id: "unpublished-id",
          _creationTime: 4,
          slug: "unpublished-upload",
          title: "Unpublished upload",
          artist: "Artist",
          publication_state: "unpublished",
          type: "image",
          format: "webp",
          storage_id: "storage-unpublished",
          created_at: "2026-01-04",
        },
      ],
      continueCursor: "opaque-next",
      isDone: false,
    });
    const ctx = {
      db: {
        query: vi.fn(() => ({ select: () => ({ paginate }) })),
      },
      storage: {
        getUrl: vi.fn(async (storageId: string) => `https://media.example/${storageId}`),
      },
    } as unknown as QueryCtx;

    await expect(
      getPublicGalleryPageHandler(ctx, { cursor: "opaque-current", limit: 5_000 }),
    ).resolves.toEqual({
      items: [
        {
          _id: "work-id",
          slug: "work",
          title: "Work",
          artist: "Artist",
          type: "image",
          format: "webp",
          url: "https://media.example/storage-work",
          created_at: "2026-01-01",
        },
      ],
      cursor: "opaque-next",
      isDone: false,
    });
    expect(paginate).toHaveBeenCalledWith({
      cursor: "opaque-current",
      numItems: 64,
    });
  });

  it("keeps effect-visible works regardless of artist display policy and withholds unavailable media", async () => {
    const work = (slug: string, overrides = {}) => ({
      _id: slug, _creationTime: 1, slug, title: slug, artist: "Excluded Artist",
      type: "image", format: "webp", storage_id: slug, created_at: "2026-01-01",
      effect_slug: "drifting", ...overrides,
    });
    const ctx = {
      db: {
        getPublicEffectReplicationPage: async () => ({
          page: [
            work("owner"), work("tagged", { effect_slug: "geometry", effect_tags: ["drifting"] }),
            work("figure", { role: "figure" }),
            work("suppressed", { publication_state: "duplicate-suppressed" }),
            work("unpublished-upload", { publication_state: "unpublished" }),
            work("non-replication", { replication_status: "not-replication" }),
            work("unsupported", { type: "document" }), work("missing-media"),
          ],
          continueCursor: "scoped-next", isDone: false,
        }),
        getPublicEffectGalleryPositions: async () => [
          { effect_slug: "drifting", slug: "tagged", position: 0 },
          { effect_slug: "drifting", slug: "owner", position: 1 },
          { effect_slug: "geometry", slug: "tagged", position: 0 },
        ],
      },
      storage: {
        getUrl: async (id: string) => id === "missing-media" ? null : `https://media.example/${id}`,
      },
    } as unknown as QueryCtx;
    const result = await getPublicGalleryPageHandler(ctx, { limit: 64, effectSlug: "drifting" });
    expect(result.items.map((item) => item.slug)).toEqual(["owner", "tagged"]);
    expect(result.items.map((item) => item.effect_order_index?.drifting)).toEqual([1, 0]);
    expect(result.isDone).toBe(false);
  });

  it("gives the public API order the same works as the page reader", async () => {
    const work = (slug: string, overrides = {}) => ({
      _id: slug, _creationTime: 1, slug, title: slug, artist: "Excluded Artist",
      type: "image", format: "webp", storage_id: slug, created_at: "2026-01-01",
      effect_slug: "drifting", ...overrides,
    });
    const rows = [
      work("placed"), work("unplaced"), work("no-effect", { effect_slug: undefined }),
      work("figure", { role: "figure" }),
      work("suppressed", { publication_state: "duplicate-suppressed" }),
      work("unpublished-upload", { publication_state: "unpublished" }),
      work("non-replication", { replication_status: "not-replication" }),
      work("missing-media"),
    ];
    const ctx = {
      db: {
        getPublicGalleryMembershipRows: async () => rows,
        getPublicEffectReplicationPage: async () => ({ page: rows, continueCursor: "", isDone: true }),
        getPublicEffectGalleryPositions: async () => [{ effect_slug: "drifting", slug: "placed", position: 0 }],
      },
      storage: {
        getUrl: async (id: string) => id === "missing-media" ? null : `https://media.example/${id}`,
      },
    } as unknown as QueryCtx;
    const sortRows = await getPublicReplicationSortRowsHandler(ctx);
    const page = await getPublicGalleryPageHandler(ctx, { limit: 64, effectSlug: "drifting" });
    expect(sortRows.map((row) => row.slug)).toEqual(["placed", "unplaced", "no-effect"]);
    expect(sortRows.map((row) => row.slug)).toEqual(page.items.map((item) => item.slug));
    expect(sortRows.map((row) => row.position)).toEqual([0, undefined, undefined]);
  });
});

describe("focused replication projection readers on Postgres (PGlite)", () => {
  it("enforces publishability, audio, playlist, sitemap, effect, and artist boundaries on tricky rows", async () => {
    const db = await migratedPGlite();
    try {
      const pool = pglitePool(db);
      const conn = await pool.connect();
      const reader = new PublicProjectionReader({
        query: (sql, params) => conn.query(sql, params as unknown[]),
        statements: 0,
      });

      const insertReplication = async (doc: Record<string, unknown>) => {
        const { row } = documentToRow("replications", {
          _creationTime: 1,
          title: "Untitled",
          artist: "Artist A",
          type: "image",
          format: "webp",
          created_at: "2026-01-01T00:00:00.000Z",
          url: "https://media.example/work.webp",
          ...doc,
        });
        const cols = Object.keys(row);
        const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(", ");
        await conn.query(
          `INSERT INTO "replications" (${cols.map((c) => `"${c}"`).join(", ")}) VALUES (${placeholders})`,
          cols.map((c) => row[c]),
        );
      };

      await insertReplication({
        _id: "r1",
        _creationTime: 10,
        slug: "drifting-primary",
        title: "Drifting Waves",
        artist: "/u/Hyperactive_Filly",
        effect_slug: "drifting",
        created_at: "2026-03-01T00:00:00.000Z",
      });
      await insertReplication({
        _id: "r2",
        _creationTime: 20,
        slug: "geometry-tagged-drifting",
        title: "Geometry Drift",
        artist: "/u/Hyperactive Filly",
        type: "video",
        format: "mp4",
        effect_slug: "geometry",
        effect_tags: ["drifting"],
        created_at: "2026-04-01T00:00:00.000Z",
      });
      await insertReplication({
        _id: "r3",
        _creationTime: 30,
        slug: "audio-clip",
        title: "Audio Clip",
        artist: "Sound Artist",
        type: "audio",
        format: "ogg",
        effect_slug: "auditory-distortion",
        created_at: "2026-05-01T00:00:00.000Z",
      });
      await insertReplication({
        _id: "r4",
        _creationTime: 40,
        slug: "withheld-horror",
        title: "Horror Work",
        artist: "Horror Artist",
        effect_slug: "unspeakable-horrors",
        created_at: "2026-02-01T00:00:00.000Z",
      });
      await insertReplication({
        _id: "r5",
        _creationTime: 50,
        slug: "excluded-from-showcase",
        title: "Excluded Showcase",
        artist: "Artist A",
        effect_slug: "drifting",
        showcase_excluded: true,
        created_at: "2026-06-01T00:00:00.000Z",
      });
      await insertReplication({
        _id: "r6",
        _creationTime: 60,
        slug: "unpublished-work",
        title: "Unpublished",
        artist: "Artist A",
        effect_slug: "drifting",
        publication_state: "unpublished",
      });
      await insertReplication({
        _id: "r7",
        _creationTime: 70,
        slug: "suppressed-dup",
        title: "Suppressed",
        artist: "Artist A",
        effect_slug: "drifting",
        publication_state: "duplicate-suppressed",
      });
      await insertReplication({
        _id: "r8",
        _creationTime: 80,
        slug: "figure-work",
        title: "Figure",
        artist: "Artist A",
        effect_slug: "drifting",
        role: "figure",
      });
      await insertReplication({
        _id: "r9",
        _creationTime: 90,
        slug: "not-a-replication",
        title: "Not Replication",
        artist: "Artist A",
        effect_slug: "drifting",
        replication_status: "not-replication",
      });
      await insertReplication({
        _id: "r10",
        _creationTime: 100,
        slug: "hidden-artist-work",
        title: "Hidden Artist Work",
        artist: "Opted Out Alias",
        effect_slug: "geometry",
      });

      const audio = await reader.getPublicAudioReplicationRows();
      expect(audio.map((r) => r.slug)).toEqual(["audio-clip"]);

      const playlistSearch = await reader.searchPublicPlaylistCandidateRows({
        words: ["drift"],
        limit: 24,
        offset: 0,
      });
      expect(playlistSearch.map((r) => r.slug)).toEqual([
        "geometry-tagged-drifting",
        "drifting-primary",
      ]);

      const playlistBySlugs = await reader.getPublicPlaylistCandidateRowsBySlugs([
        "audio-clip",
        "excluded-from-showcase",
        "unpublished-work",
        "drifting-primary",
      ]);
      expect(playlistBySlugs.map((r) => r.slug)).toEqual(["drifting-primary"]);

      const sitemapRows = await reader.getPublicSitemapReplicationRows();
      expect(sitemapRows.map((r) => r.slug)).toEqual([
        "drifting-primary",
        "geometry-tagged-drifting",
        "audio-clip",
        "withheld-horror",
        "excluded-from-showcase",
        "hidden-artist-work",
      ]);

      const byEffect = await reader.getPublicReplicationsByEffect("drifting");
      expect(byEffect.map((r) => r.slug)).toEqual([
        "drifting-primary",
        "geometry-tagged-drifting",
        "excluded-from-showcase",
      ]);

      const byEffects = await reader.getPublicEffectShowcaseReplicationRows(["drifting", "geometry"]);
      expect(byEffects.map((r) => r.slug)).toEqual([
        "drifting-primary",
        "geometry-tagged-drifting",
        "excluded-from-showcase",
        "hidden-artist-work",
      ]);

      const distinctArtists = await reader.getPublicDisplayableArtistNames();
      expect(distinctArtists).not.toContain("Horror Artist");
      expect(distinctArtists).toContain("/u/Hyperactive_Filly");
      expect(distinctArtists).toContain("/u/Hyperactive Filly");

      // Colliding artist URL keys flag disambiguation so groupByArtist rules apply identically.
      const resolvedCollision = resolveArtistViewerRawArtists(
        "u-hyperactive-filly",
        distinctArtists,
        [{ displayName: "Opted Out", aliases: ["Opted Out Alias"], exclude_from_gallery: true }],
      );
      expect(resolvedCollision).toEqual({
        canonicalKey: "u-hyperactive-filly",
        rawArtists: ["/u/Hyperactive Filly", "/u/Hyperactive_Filly"],
        needsFocusDisambiguation: true,
      });
      expect(
        resolveArtistViewerRawArtists(
          "opted-out",
          distinctArtists,
          [{ displayName: "Opted Out", aliases: ["Opted Out Alias"], exclude_from_gallery: true }],
        ),
      ).toBeNull();

      const artistWorks = await reader.getPublicArtistGalleryRows(["/u/Hyperactive_Filly"]);
      expect(artistWorks.map((r) => r.slug)).toEqual(["drifting-primary"]);
    } finally {
      await db.close();
    }
  }, 30_000);
});
