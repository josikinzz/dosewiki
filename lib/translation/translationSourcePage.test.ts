import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fullArticleWithDosage } from "../../src/test/fixtures/articles";
import { migratedPGlite, pglitePool } from "../../src/test/pglite";
import { getPublicTranslationTextInputPage } from "../../server/substanceIndex";
import { api } from "../postgres/runtime/api";
import { PostgresClient } from "../postgres/runtime/client";
import type { QueryCtx } from "../postgres/runtime/server";
import { projectPublicArticle } from "../../src/data/projections/substanceReadProjections";

vi.setConfig({ testTimeout: 30_000 });

describe("bounded public translation source pages", () => {
  it("caps rows at 32 and preserves the public article projection and cursor", async () => {
    const document = { ...structuredClone(fullArticleWithDosage), _id: "private-id", _creationTime: 1, slug: "lsd", priority: "normal" as const };
    const paginate = vi.fn(async () => ({ page: [document], continueCursor: "next", isDone: false }));
    const ctx = { db: { query: vi.fn(() => ({ select: () => ({ paginate }) })) } } as unknown as QueryCtx;
    const page = await getPublicTranslationTextInputPage._handler(ctx, { cursor: "before", limit: 100 });
    expect(paginate).toHaveBeenCalledWith({ cursor: "before", numItems: 32 });
    expect(page).toEqual({ items: [projectPublicArticle(document)], cursor: "next", isDone: false });
    expect(page.items[0]).not.toHaveProperty("editorial_review");
  });
});

describe("public translation replication projection parity", () => {
  let db: PGlite;
  let client: PostgresClient;

  beforeAll(async () => {
    db = await migratedPGlite();
    client = new PostgresClient(pglitePool(db));
  }, 180_000);

  beforeEach(async () => {
    await db.exec('TRUNCATE "replications", "storageObjects", "documentIds"');
  });

  afterEach(() => vi.unstubAllEnvs());
  afterAll(async () => { await db?.close(); });

  it("matches getPublicGalleryPage publishability and URL resolution on tricky rows", async () => {
    const validR2 = `media/sha256/ab/ab${"0".repeat(62)}.jpg`;
    const badPrefixR2 = `media/sha256/ab/cd${"0".repeat(62)}.jpg`;
    await db.query(`INSERT INTO "storageObjects" ("storage_id", "url") VALUES ('st-valid', 'https://cdn.example.test/st-valid.jpg')`);
    const docId = (n: number) => `rep${String(n).padStart(29, "0")}`;
    const rows = [
      { id: docId(1), ct: 1, slug: "url-ok", title: "Direct URL", role: null, pub: null, status: "replication", type: "image", url: "https://cdn.example.test/1.jpg", r2: null, st: null },
      { id: docId(2), ct: 2, slug: "r2-ok", title: "Valid R2", role: "replication", pub: "published", status: "unclear", type: "video", url: null, r2: validR2, st: null },
      { id: docId(3), ct: 3, slug: "r2-bad-prefix", title: "Bad R2 prefix", role: "replication", pub: "published", status: "replication", type: "image", url: null, r2: badPrefixR2, st: null },
      { id: docId(4), ct: 4, slug: "storage-ok", title: "Storage URL", role: "replication", pub: "published", status: null, type: "audio", url: null, r2: null, st: "st-valid" },
      { id: docId(5), ct: 5, slug: "storage-missing", title: "Dangling storage", role: "replication", pub: "published", status: "replication", type: "image", url: null, r2: null, st: "st-missing" },
      { id: docId(6), ct: 6, slug: "storage-placeholder", title: "Placeholder storage", role: "replication", pub: "published", status: "replication", type: "image", url: null, r2: null, st: "placeholder-abc" },
      { id: docId(7), ct: 7, slug: "figure-excluded", title: "Figure", role: "figure", pub: "published", status: "replication", type: "image", url: "https://cdn.example.test/fig.jpg", r2: null, st: null },
      { id: docId(8), ct: 8, slug: "unpublished", title: "Unpublished", role: "replication", pub: "unpublished", status: "replication", type: "image", url: "https://cdn.example.test/unpub.jpg", r2: null, st: null },
      { id: docId(9), ct: 9, slug: "dup-suppressed", title: "Duplicate", role: "replication", pub: "duplicate-suppressed", status: "replication", type: "image", url: "https://cdn.example.test/dup.jpg", r2: null, st: null },
      { id: docId(10), ct: 10, slug: "not-rep", title: "Not a replication", role: "replication", pub: "published", status: "not-replication", type: "image", url: "https://cdn.example.test/not.jpg", r2: null, st: null },
    ];
    for (const r of rows) {
      await db.query(`INSERT INTO "documentIds" ("_id", "table") VALUES ($1, 'replications')`, [r.id]);
      await db.query(
        `INSERT INTO "replications" ("_id", "_creationTime", "slug", "title", "artist", "role", "publication_state", "replication_status", "type", "format", "created_at", "url", "r2_key", "storage_id")
         VALUES ($1, $2, $3, $4, 'Artist', $5, $6, $7, $8, 'jpg', '2026-01-01', $9, $10, $11)`,
        [r.id, r.ct, r.slug, r.title, r.role, r.pub, r.status, r.type, r.url, r.r2, r.st],
      );
    }

    const drainGallery = async () => {
      const items: Array<{ slug: string; title: string }> = [];
      let cursor: string | undefined;
      for (;;) {
        const page = await client.query(api.replications.getPublicGalleryPage, { cursor, limit: 3 });
        for (const item of page.items) items.push({ slug: item.slug, title: item.title });
        if (page.isDone) break;
        cursor = page.cursor;
      }
      return items;
    };

    vi.stubEnv("REPLICATION_MEDIA_BASE_URL", "https://media.example.test");
    const withBase = await client.query(api.replications.getPublicTranslationReplications, {});
    expect(withBase).toEqual(await drainGallery());
    expect(withBase.map((row) => row.slug)).toEqual(["url-ok", "r2-ok", "storage-ok"]);

    vi.stubEnv("REPLICATION_MEDIA_BASE_URL", "");
    const withoutBase = await client.query(api.replications.getPublicTranslationReplications, {});
    expect(withoutBase).toEqual(await drainGallery());
    expect(withoutBase.map((row) => row.slug)).toEqual(["url-ok", "storage-ok"]);
  });
});
