import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { migratedPGlite, pglitePool } from "../src/test/pglite";
import { PostgresClient } from "../lib/postgres/runtime/client";
import { PostgresDatabaseWriter, serialExecutor } from "../lib/postgres/runtime/db";
import { api } from "../lib/postgres/runtime/api";
import { editor, SERVER_KEY, storedLsd } from "../lib/changeProposalReviewFixture";
import { articleDocument } from "./lib/articleLifecycleValidation";

vi.mock("server-only", () => ({}));
vi.mock("../lib/postgres/runtime/functions.generated", async () => ({
  functionModules: {
    warningBanners: await import("./warningBanners"),
    substanceIndex: await import("./substanceIndex"),
    substanceGalleries: await import("./substanceGalleries"),
    moleculeOverrides: await import("./moleculeOverrides"),
  },
}));

vi.setConfig({ testTimeout: 20_000 });

const auth = { apiKey: SERVER_KEY, actorEmail: String(editor.email) };
let database: PGlite;
let client: PostgresClient;

beforeAll(async () => {
  database = await migratedPGlite();
  client = new PostgresClient(pglitePool(database) as never);
}, 30_000);

afterAll(async () => {
  await database.close();
});

beforeEach(async () => {
  vi.stubEnv("DATA_WRITES_FROZEN", "0");
  vi.stubEnv("DATA_ADMIN_KEY", SERVER_KEY);
  const names = (
    await database.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public'",
    )
  ).rows.map((row) => `"${row.tablename}"`);
  await database.exec(`TRUNCATE ${names.join(", ")} CASCADE`);
  const pool = pglitePool(database);
  const writer = new PostgresDatabaseWriter(serialExecutor((await pool.connect()) as never), new Map());
  const { _id: _memberId, ...memberDoc } = editor;
  await writer.insert("memberships", memberDoc as never);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("projected editor reads on tricky rows", () => {
  it("preserves warning-banner classes, legacy pharmacology binding sites, pagination, and molecule override metadata", async () => {
    const pool = pglitePool(database);
    const writer = new PostgresDatabaseWriter(serialExecutor((await pool.connect()) as never), new Map());

    const legacyArticle = {
      ...articleDocument(storedLsd as never),
      id: 101,
      slug: "ketamine",
      title: "Ketamine",
      index_categories: ["Dissociative", "Anesthetic"],
      classification: {
        psychoactive_class: ["Dissociative"],
        chemical_class: ["Arylcyclohexylamine"],
      },
      pharmacology: {
        pharmacodynamics: "Long prose that must not affect binding_sites",
        receptor_profile: [{ receptor: "NMDA", tag: "NMDA receptor antagonist", efficacy: "antagonist" }],
        mechanism_of_action: ["NMDA receptor antagonist"],
        receptor_binding: { NMDA: "Ki 500 nM" },
      },
    };
    const canonicalArticle = {
      ...articleDocument(storedLsd as never),
      id: 102,
      slug: "lsd",
      title: "LSD",
      index_categories: ["Psychedelic"],
      classification: {
        psychoactive_class: ["Psychedelic"],
        chemical_class: ["Lysergamide"],
      },
      pharmacology: {
        pharmacodynamics: "Canonical article prose",
        binding_sites: [{ target: "5-HT2A", tag: "5-HT2A receptor agonist" }],
      },
    };
    const blankSlugArticle = {
      ...articleDocument(storedLsd as never),
      id: 103,
      slug: "   ",
      title: "Blank Slug Draft",
    };

    const pause = () => new Promise((resolve) => setTimeout(resolve, 2));
    await writer.insert("substanceIndex", legacyArticle as never);
    await pause();
    await writer.insert("substanceIndex", canonicalArticle as never);
    await pause();
    await writer.insert("substanceIndex", blankSlugArticle as never);

    await writer.insert("moleculeOverrides", {
      slug: "ketamine",
      svg: "<svg>heavy-payload</svg>",
      molblock: "MOL-KET",
      source: "editor",
      updatedAt: "2026-06-01T00:00:00.000Z",
    } as never);
    await pause();
    await writer.insert("moleculeOverrides", {
      slug: "lsd",
      svg: "<svg>heavy-payload-2</svg>",
      molblock: "MOL-LSD",
      updatedAt: "2026-06-02T00:00:00.000Z",
    } as never);

    const targetsPage1 = await client.query(api.warningBanners.listSubstanceTargetsPage, {
      ...auth,
      limit: 1,
    });
    const targetsPage2 = await client.query(api.warningBanners.listSubstanceTargetsPage, {
      ...auth,
      cursor: targetsPage1.cursor,
      limit: 10,
    });
    expect(targetsPage1.isDone).toBe(false);
    expect(targetsPage2.isDone).toBe(true);
    expect([...targetsPage1.items, ...targetsPage2.items]).toEqual([
      { slug: "ketamine", title: "Ketamine", classes: ["Dissociative", "Arylcyclohexylamine", "Anesthetic"] },
      { slug: "lsd", title: "LSD", classes: ["Psychedelic", "Lysergamide"] },
    ]);

    const tagsPage1 = await client.query(api.substanceIndex.getTagRegistryPage, {
      ...auth,
      paginationOpts: { numItems: 1, cursor: null },
    });
    const tagsPage2 = await client.query(api.substanceIndex.getTagRegistryPage, {
      ...auth,
      paginationOpts: { numItems: 10, cursor: tagsPage1.continueCursor },
    });
    const tags = [...tagsPage1.page, ...tagsPage2.page];
    expect(tags.map((entry) => entry.slug)).toEqual(["ketamine", "lsd", "   "]);
    expect(tags[0]?.pharmacology.binding_sites).toEqual([
      { target: "NMDA", tag: "NMDA receptor antagonist", efficacy: "antagonist" },
      { target: "NMDA", efficacy: "Ki 500 nM" },
    ]);
    expect(tags[1]?.pharmacology.binding_sites).toEqual([
      { target: "5-HT2A", tag: "5-HT2A receptor agonist" },
    ]);

    expect(await client.query(api.moleculeOverrides.listSlugs, {})).toEqual([
      { slug: "ketamine", updatedAt: "2026-06-01T00:00:00.000Z", source: "editor" },
      { slug: "lsd", updatedAt: "2026-06-02T00:00:00.000Z", source: undefined },
    ]);
    expect(await client.query(api.moleculeOverrides.getMetadataBySlug, { slug: "ketamine" })).toEqual({
      slug: "ketamine",
      updatedAt: "2026-06-01T00:00:00.000Z",
      source: "editor",
    });
    expect(await client.query(api.moleculeOverrides.getMetadataBySlug, { slug: "missing" })).toBeNull();
  });

  it("matches gallery curation candidates, earliest duplicate gallery rows, detail rows, and cursor pagination", async () => {
    const pool = pglitePool(database);
    const writer = new PostgresDatabaseWriter(serialExecutor((await pool.connect()) as never), new Map());

    const ketDoc = {
      ...articleDocument(storedLsd as never),
      id: 201,
      slug: "ketamine",
      title: "Ketamine",
      classification: { psychoactive_class: ["Dissociative"], chemical_class: ["Arylcyclohexylamine"] },
    };
    const lsdDoc = {
      ...articleDocument(storedLsd as never),
      id: 202,
      slug: "lsd",
      title: "LSD",
      classification: { psychoactive_class: ["Psychedelic"], chemical_class: ["Lysergamide"] },
    };
    const noSlugDoc = {
      ...articleDocument(storedLsd as never),
      id: 203,
      title: "No Slug",
    };
    delete (noSlugDoc as Record<string, unknown>).slug;

    const pause = () => new Promise((resolve) => setTimeout(resolve, 2));
    await writer.insert("substanceIndex", ketDoc as never);
    await pause();
    await writer.insert("substanceIndex", lsdDoc as never);
    await pause();
    await writer.insert("substanceIndex", noSlugDoc as never);

    await writer.insert("replications", {
      slug: "ket-visual",
      title: "Ketamine room distortion",
      artist: "Artist A",
      type: "image",
      format: "webp",
      created_at: "2026-06-01T00:00:00.000Z",
      effect_slug: "visual-disconnection",
      url: "https://media.example.com/ket.webp",
      title_drugs: [{ slug: "ketamine", name: "Ketamine", class: "dissociatives", matched_title_text: "Ketamine" }],
      replication_status: "replication",
      publication_state: "published",
    } as never);
    await writer.insert("replications", {
      slug: "excluded-work",
      title: "Ketamine excluded",
      artist: "Artist B",
      type: "image",
      format: "webp",
      created_at: "2026-06-01T00:00:00.000Z",
      showcase_excluded: true,
      title_drugs: [{ slug: "ketamine", name: "Ketamine", class: "dissociatives", matched_title_text: "Ketamine" }],
    } as never);
    await writer.insert("subjectiveEffects", {
      slug: "visual-disconnection",
      name: "Visual disconnection",
      tags: ["visual"],
      summary: "Summary",
      description_raw: "Long description text",
    } as never);

    // Insert two gallery rows for ketamine; earliest _creationTime must win (matching .first()).
    await writer.insert("substanceGalleries", {
      substance_slug: "ketamine",
      curated_slugs: ["ket-visual"],
      removed_slugs: [],
      updated_at: "2026-06-01T00:00:00.000Z",
    } as never);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await writer.insert("substanceGalleries", {
      substance_slug: "ketamine",
      curated_slugs: ["ket-visual", "extra-1"],
      removed_slugs: ["excluded-work"],
      updated_at: "2026-06-02T00:00:00.000Z",
    } as never);

    const digest = await client.query(api.substanceGalleries.getCurationMatchDigest, auth);
    const page1 = await client.query(api.substanceGalleries.listCurationCandidatesPage, {
      ...auth,
      digest,
      limit: 1,
    });
    const page2 = await client.query(api.substanceGalleries.listCurationCandidatesPage, {
      ...auth,
      digest,
      cursor: page1.cursor,
      limit: 10,
    });
    expect(page1.isDone).toBe(false);
    expect(page2.isDone).toBe(true);
    expect([...page1.items, ...page2.items]).toEqual([
      { slug: "ketamine", title: "Ketamine", match_count: 1, curated: true, curated_count: 1, removed_count: 0 },
      { slug: "lsd", title: "LSD", match_count: 0, curated: false, curated_count: 0, removed_count: 0 },
      { slug: undefined, title: "No Slug", match_count: 0, curated: false, curated_count: 0, removed_count: 0 },
    ]);

    await expect(
      client.query(api.substanceGalleries.listCurationCandidatesPage, {
        ...auth,
        digest,
        cursor: "not-a-valid-cursor",
      }),
    ).rejects.toThrow("Invalid pagination cursor");

    const detail = await client.query(api.substanceGalleries.getCurationDetail, {
      ...auth,
      substance_slug: "ketamine",
    });
    expect(detail).toMatchObject({
      substance: { slug: "ketamine", title: "Ketamine" },
      curation: { curated_slugs: ["ket-visual"], removed_slugs: [] },
      matches: [
        {
          replication: {
            slug: "ket-visual",
            effect_name: "Visual disconnection",
            url: "https://media.example.com/ket.webp",
          },
          provenance: { matchedVia: "specific_drug", effectName: "Ketamine" },
        },
      ],
    });
  });
});
