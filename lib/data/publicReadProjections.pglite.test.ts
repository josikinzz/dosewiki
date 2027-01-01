import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { migratedPGlite, pglitePool } from "../../src/test/pglite";
import { PostgresClient } from "../postgres/runtime/client";
import { PostgresDatabaseWriter, serialExecutor } from "../postgres/runtime/db";
import { makeFunctionReference } from "../postgres/runtime/api";
import { createDataPublicDataReadAdapter, setPublicDataReadAdapterForTest, getPublicDataReadAdapter } from "./publicData.reads";
import { buildArtistCreditLinks } from "../../src/features/effects/vcode/artistCreditLinks";
import { mapArtistPageKeysByProfile } from "../../src/features/replications/galleryFocus";
import { projectArticleNormalization } from "../../src/data/builders/articleNormalization";
import { buildGlossaryUsageIndex, getGlossaryUsage, queryGlossaryUsage } from "../translation/glossaryUsage";
import { fullArticleWithDosage, minimalArticle } from "../../src/test/fixtures/articles";

vi.mock("server-only", () => ({}));
vi.mock("react", () => ({
  cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
}));
vi.mock("next/cache", () => ({
  unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
}));

vi.setConfig({ testTimeout: 30_000 });

let database: PGlite;
let client: PostgresClient;
let originalAdapter: ReturnType<typeof getPublicDataReadAdapter>;

beforeAll(async () => {
  database = await migratedPGlite();
  client = new PostgresClient(pglitePool(database) as never);
  originalAdapter = getPublicDataReadAdapter();
}, 30_000);

afterAll(async () => {
  setPublicDataReadAdapterForTest(originalAdapter);
  await database.close();
});

beforeEach(async () => {
  vi.stubEnv("DATA_BACKEND", "postgres");
  vi.stubEnv("DATA_WRITES_FROZEN", "0");
  vi.stubEnv("POSTGRES_POOLED_URL", "postgres://localhost/dosewiki_pglite_test");
  vi.stubEnv("REPLICATION_MEDIA_BASE_URL", "https://media.example.com");
  await database.exec(
    'TRUNCATE "replications", "storageObjects", "substanceIndex", "subjectiveEffects", "effectIndexArticles" CASCADE',
  );
  const adapter = createDataPublicDataReadAdapter(async (name, args) =>
    client.query(makeFunctionReference<"query">(name), args ?? {}) as never);
  setPublicDataReadAdapterForTest(adapter);
});

afterEach(() => {
  setPublicDataReadAdapterForTest(originalAdapter);
  vi.unstubAllEnvs();
});

async function newWriter() {
  const pool = pglitePool(database);
  return new PostgresDatabaseWriter(serialExecutor(await pool.connect() as never), new Map());
}

describe("public Postgres projection reads parity", () => {
  it("deduplicates artist credits while preserving withheld artists, case/trim normalization, and media resolution", async () => {
    const writer = await newWriter();
    const validHash = "ab" + "0".repeat(62);
    const baseReplication = {
      title: "Work",
      type: "image" as const,
      role: "replication" as const,
      publication_state: "published" as const,
      format: "webp",
      created_at: "2026-01-01T00:00:00.000Z",
    };

    await database.query(
      'INSERT INTO "storageObjects" ("storage_id", "url") VALUES ($1, $2)',
      ["storage-valid", "https://storage.example.com/file.webp"],
    );

    // Mixed withheld + displayable artist with case/trim variants -> artist page wins
    await writer.insert("replications", {
      ...baseReplication,
      slug: "alice-withheld",
      artist: "  Alice ",
      artist_url: "https://alice-old.example",
      effect_slug: "unspeakable-horrors",
      url: "https://cdn.example/1.webp",
    } as never);
    await writer.insert("replications", {
      ...baseReplication,
      slug: "alice-displayable",
      artist: "alice",
      artist_url: "https://alice-new.example",
      effect_slug: "geometry",
      r2_key: `media/sha256/ab/${validHash}.webp`,
    } as never);

    // Withheld-only artist with two external URLs -> first non-empty artist_url by creation order
    await writer.insert("replications", {
      ...baseReplication,
      slug: "bob-1",
      artist: "Bob",
      artist_url: "  ",
      effect_slug: "unspeakable-horrors",
      url: "https://cdn.example/2.webp",
    } as never);
    await writer.insert("replications", {
      ...baseReplication,
      slug: "bob-2",
      artist: "bob",
      artist_url: "https://bob-first.example",
      effect_slug: "unspeakable-horrors",
      url: "https://cdn.example/3.webp",
    } as never);
    // Rows created in the same millisecond fall back to random ID order.
    await database.query('UPDATE "replications" SET "_creationTime" = "_creationTime" - 1000 WHERE "slug" = $1', ["bob-2"]);
    await writer.insert("replications", {
      ...baseReplication,
      slug: "bob-3",
      artist: "BOB",
      artist_url: "https://bob-second.example",
      effect_slug: "unspeakable-horrors",
      url: "https://cdn.example/4.webp",
    } as never);

    // Storage-object-only replication -> included
    await writer.insert("replications", {
      ...baseReplication,
      slug: "carol-storage",
      artist: "Carol",
      effect_slug: "drifting",
      storage_id: "storage-valid",
    } as never);

    // No resolvable URL -> excluded
    await writer.insert("replications", {
      ...baseReplication,
      slug: "dave-missing-url",
      artist: "Dave",
      artist_url: "https://dave.example",
      effect_slug: "drifting",
      storage_id: "placeholder-1",
    } as never);

    const rows = await getPublicDataReadAdapter().getPublicArtistCreditRows();
    const links = buildArtistCreditLinks(rows);
    expect(links.get("alice")).toEqual({ href: "/replications/artist/alice", external: false });
    expect(links.get("bob")).toEqual({ href: "https://bob-first.example", external: true });
    expect(links.get("carol")).toEqual({ href: "/replications/artist/carol", external: false });
    expect(links.has("dave")).toBe(false);

    const directory = [
      { key: "ALICE", displayName: "Alice", aliases: [] },
      { key: "BOB", displayName: "Bob", aliases: [] },
      { key: "CAROL", displayName: "Carol", aliases: [] },
    ];
    const artistMap = mapArtistPageKeysByProfile(rows, directory);
    expect([...artistMap.entries()].sort()).toEqual([
      ["ALICE", "alice"],
      ["CAROL", "carol"],
    ]);
  });

  it("paginates public substances with ICU collation parity and exact totals past end", async () => {
    const writer = await newWriter();
    const seeds = [
      { id: 1, title: "3,4-Dichloromethylphenidate", slug: "3-4-dichloromethylphenidate", priority: "low" as const },
      { id: 2, title: "3-4-CTMP", slug: "3-4-ctmp", priority: "hide_for_now" as const },
      { id: 3, title: "LSD", slug: "lsd", priority: "high" as const },
      { id: 4, title: "Amphetamine", slug: "amphetamine", priority: "high" as const },
      { id: 5, title: "Ketamine", slug: "ketamine", priority: "normal" as const },
    ];
    for (const seed of seeds) {
      await writer.insert("substanceIndex", {
        ...structuredClone(minimalArticle),
        ...seed,
      } as never);
    }

    const adapter = getPublicDataReadAdapter();
    const full = await adapter.getPublicSubstancePreviews();
    const first = await adapter.getPublicSubstancePreviewsOffsetPage(0, 3);
    const second = await adapter.getPublicSubstancePreviewsOffsetPage(3, 3);
    const atEnd = await adapter.getPublicSubstancePreviewsOffsetPage(5, 3);
    const pastEnd = await adapter.getPublicSubstancePreviewsOffsetPage(9, 3);

    expect(first.total).toBe(5);
    expect(second.total).toBe(5);
    expect(atEnd).toEqual({ items: [], total: 5 });
    expect(pastEnd).toEqual({ items: [], total: 5 });
    expect([...first.items, ...second.items]).toEqual(full);
    expect(second.items.map((item) => item.slug)).toEqual(["3-4-ctmp", "3-4-dichloromethylphenidate"]);
  });

  it("projects reagent testing and taxonomy rows without reading full articles", async () => {
    const writer = await newWriter();
    await writer.insert("substanceIndex", {
      ...structuredClone(fullArticleWithDosage),
      slug: "lsd",
      reagent_testing: { ehrlich: "Purple", hofmann: "Blue" },
    } as never);

    const adapter = getPublicDataReadAdapter();
    expect(await adapter.getPublicSubstanceReagentTestingBySlug("lsd")).toEqual({
      slug: "lsd",
      reagent_testing: { ehrlich: "Purple", hofmann: "Blue" },
    });
    expect(await adapter.getPublicSubstanceReagentTestingBySlug("missing")).toBeNull();

    const taxonomy = await adapter.getPublicSubstanceTaxonomyInput();
    const full = await adapter.getRawSubstances();
    const normTax = projectArticleNormalization(taxonomy);
    const normFull = projectArticleNormalization(full);
    expect(normTax.substanceRecords.map((r) => ({
      slug: r.slug,
      name: r.name,
      aliases: r.aliases,
      chemicalClasses: r.chemicalClasses,
      psychoactiveClasses: r.psychoactiveClasses,
      indexCategories: r.indexCategories,
    }))).toEqual(normFull.substanceRecords.map((r) => ({
      slug: r.slug,
      name: r.name,
      aliases: r.aliases,
      chemicalClasses: r.chemicalClasses,
      psychoactiveClasses: r.psychoactiveClasses,
      indexCategories: r.indexCategories,
    })));
  });

  it("matches full-corpus glossary usage on static headings and reagent prose", async () => {
    const writer = await newWriter();
    await writer.insert("substanceIndex", {
      ...structuredClone(fullArticleWithDosage),
      slug: "lsd",
      summary: "Classic lysergamide with notable geometry.",
      reagent_testing: { ehrlich: "Turns vivid magenta with Ehrlich reagent." },
    } as never);
    await writer.insert("subjectiveEffects", {
      slug: "geometry",
      name: "Geometry",
      tags: ["visual"],
      summary: "Structured visual patterns.",
      description_raw: "Visual patterns emerge across surfaces.",
      analysis_raw: "Often intensifies at higher doses.",
    } as never);
    await writer.insert("effectIndexArticles", {
      slug: "guide",
      title: "Harm Reduction Guide",
      tags: ["guide"],
      publication_status: "published",
      status: "published",
      kind: "article",
      body_raw: "Always verify reagents such as magenta Ehrlich reactions.",
    } as never);

    const adapter = getPublicDataReadAdapter();
    const fullIndex = await buildGlossaryUsageIndex({
      getPublicSubstanceDocuments: () => adapter.getPublicSubstanceDocuments(),
      getPublicEffectArticles: () => adapter.getPublicEffectArticles(),
      getPublishedEffectIndexArticles: () => adapter.getPublishedEffectIndexArticles(),
    });

    for (const term of ["tolerance", "onset", "analysis", "magenta", "geometry"]) {
      const actual = await getGlossaryUsage(term, 0, null);
      const expected = queryGlossaryUsage(fullIndex, term, 0, null);
      expect(actual).toEqual(expected);
      expect(actual.totalSourceNodes).toBeGreaterThan(0);
    }
  });
});
