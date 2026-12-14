import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BUILD_CORPUS_SNAPSHOT_FORMAT,
  BUILD_CORPUS_SNAPSHOT_VERSION,
  BuildCorpusSnapshot,
  BuildCorpusSnapshotMissError,
  SNAPSHOT_DERIVED,
  snapshotLine,
  snapshotQueryKey,
  snapshotSqlKey,
  snapshotSqlRowsJson,
} from "./buildCorpusSnapshot";
import { BUILD_CORPUS_SNAPSHOT_ENV } from "./buildSnapshotMode";
import { PostgresClient } from "./client";
import { getPostgresClient } from "./backend";
import { getPublicDataReadAdapter } from "../../data/publicData.reads";
import { readTranslations } from "../../translation/segmentStore";
import { readPageApprovals } from "../../translation/narrativeOverlay";
import { coverageFromSnapshot } from "../../translation/pageIndexing";
import { narrativeIdentity } from "../../translation/narrativeIdentity";
import type { Segment } from "../../../scripts/translation/segment-manifest.mjs";

const SEGMENT = { hash: "h-title", source: "X", slug: "x", path: "name" } as unknown as Segment;

const header = {
  format: BUILD_CORPUS_SNAPSHOT_FORMAT,
  version: BUILD_CORPUS_SNAPSHOT_VERSION,
  capturedAt: "2026-12-14T00:00:00.000Z",
  captureMs: 1,
  targetIdentity: "test",
  locales: ["zh-Hans"],
};

const LOOKUP_PAGE = { functionName: "substanceIndex:getPublicLookupPage", limit: 200 };

function corpus(): string {
  return [
    snapshotLine("h", "header", header),
    snapshotLine("q", snapshotQueryKey("subjectiveEffects:getPublicBySlug", { slug: "euphoria" }), { slug: "euphoria", name: "Euphoria" }),
    snapshotLine("q", snapshotQueryKey(LOOKUP_PAGE.functionName, { limit: LOOKUP_PAGE.limit }), {
      items: [{ slug: "lsd", title: "LSD" }], cursor: "c1", isDone: false,
    }),
    snapshotLine("q", snapshotQueryKey(LOOKUP_PAGE.functionName, { cursor: "c1", limit: LOOKUP_PAGE.limit }), {
      items: [{ slug: "mdma", title: "MDMA" }], cursor: "", isDone: true,
    }),
    snapshotLine("e", snapshotQueryKey("substanceGalleries:getPublicGalleryBySubstance", { substance_slug: "lsd" }), {
      name: "Error", message: "not ready", data: { code: "SUBSTANCE_GALLERY_INDEX_NOT_READY" },
    }),
    snapshotLine("d", SNAPSHOT_DERIVED.domain("subjectiveEffects:getPublicBySlug"), { arg: "slug", values: ["euphoria"] }),
    snapshotLine("d", SNAPSHOT_DERIVED.resolvedSubstanceSlugs, ["mdma", "lsd", "dmt"]),
    snapshotLine("d", SNAPSHOT_DERIVED.replicationsBySlug, [["one", { slug: "one", url: "u1" }], ["two", { slug: "two", url: "u2" }]]),
    snapshotLine("d", SNAPSHOT_DERIVED.replicationSlugBatchLimit, 2),
    snapshotLine("d", SNAPSHOT_DERIVED.tripReportsBySubstance, [
      { names: ["lsd", "acid"], preview: { slug: "r1" } },
      { names: ["mdma"], preview: { slug: "r2" } },
    ]),
    snapshotLine("d", SNAPSHOT_DERIVED.changelogEntrySummaries, [["c1", { id: "c1" }], ["gone", null]]),
    snapshotLine("d", SNAPSHOT_DERIVED.changelogEntrySummaryBatchLimit, 3),
    snapshotLine("d", SNAPSHOT_DERIVED.artistTaxonomy, [{ key: "phosform", primary_type: "artist", artist_type_tags: [] }]),
    snapshotLine("q", snapshotQueryKey("copyBlocks:getAll", {}), [
      { _id: "b", _creationTime: 2, key: "late" },
      { _id: "a", _creationTime: 1, key: "early" },
      { _id: "c", _creationTime: 3, key: "unasked" },
    ]),
    snapshotLine("d", SNAPSHOT_DERIVED.segments("zh-Hans"), [["h-title", "标题"], ["h-body", "正文"]]),
    snapshotLine("d", SNAPSHOT_DERIVED.narratives("zh-Hans"), [
      { source_id: narrativeIdentity("effect", SEGMENT), approved: { target: "直接", context: "{}" }, approved_at: "5" },
      { source_id: "same-page", approved: { target: "按页", context: '{"kind":"effect","slug":"x","field":"name"}' }, approved_at: "6" },
      { source_id: "other-page", approved: { target: "别页", context: '{"kind":"effect","slug":"y","field":"name"}' }, approved_at: "7" },
    ]),
    snapshotLine("d", SNAPSHOT_DERIVED.recordSegments, [["effect/x", ["h-title", "h-body", "h-missing"]]]),
    snapshotLine("s", snapshotSqlKey('SELECT "at" FROM "t" WHERE "id" = $1', [1]), snapshotSqlRowsJson([{ at: new Date("2026-01-02T03:04:05.000Z") }])),
  ].join("");
}

describe("public corpus snapshot replay", () => {
  const snapshot = BuildCorpusSnapshot.fromText(corpus());

  it("returns recorded reads as fresh copies", () => {
    const first = snapshot.query("subjectiveEffects:getPublicBySlug", { slug: "euphoria" }) as { name: string };
    first.name = "mutated";
    expect(snapshot.query("subjectiveEffects:getPublicBySlug", { slug: "euphoria" })).toEqual({ slug: "euphoria", name: "Euphoria" });
  });

  it("answers keys outside a complete domain with null and refuses anything else it never saw", () => {
    expect(snapshot.query("subjectiveEffects:getPublicBySlug", { slug: "missing" })).toBeNull();
    expect(() => snapshot.query("tripReports:getBySlug", { slug: "anything" })).toThrow(BuildCorpusSnapshotMissError);
    expect(() => snapshot.sql("SELECT 1")).toThrow(BuildCorpusSnapshotMissError);
  });

  it("rethrows recorded failures with their data", () => {
    expect(() => snapshot.query("substanceGalleries:getPublicGalleryBySubstance", { substance_slug: "lsd" }))
      .toThrow(expect.objectContaining({ message: "not ready", data: { code: "SUBSTANCE_GALLERY_INDEX_NOT_READY" } }));
  });

  it("derives set-argument reads from one captured superset", () => {
    expect(snapshot.query("substanceIndex:getPublicSlugsByCandidates", { candidates: ["lsd", "", "nope", "mdma"] }))
      .toEqual(["mdma", "lsd"]);
    expect(snapshot.query("replications:getBySlugs", { slugs: ["two", "missing", "two"] })).toEqual([{ slug: "two", url: "u2" }]);
    expect(() => snapshot.query("replications:getBySlugs", { slugs: ["a", "b", "c"] })).toThrow("at most 2");
    expect(snapshot.query("tripReports:getBySubstanceNames", { substanceNames: ["Acid", "MDMA"] }))
      .toEqual([{ slug: "r1" }, { slug: "r2" }]);
    expect(snapshot.query("tripReports:getBySubstanceNames", { substanceNames: [] })).toEqual([]);
    expect(snapshot.query("replicationTaxonomy:getPublicArtistsByKeys", { keys: [" Phosform ", "unknown"] }))
      .toEqual([{ key: "phosform", primary_type: "artist", artist_type_tags: [] }]);
    expect(snapshot.query("changelog:getEntrySummaries", { ids: ["gone", "c1"] })).toEqual([null, { id: "c1" }]);
    expect(() => snapshot.query("changelog:getEntrySummaries", { ids: ["never-seen"] })).toThrow(BuildCorpusSnapshotMissError);
    expect(snapshot.query("copyBlocks:getByKeys", { keys: ["late", "early", "absent"] }))
      .toEqual([{ _id: "a", _creationTime: 1, key: "early" }, { _id: "b", _creationTime: 2, key: "late" }]);
  });

  it("restores Date values in raw SQL rows", () => {
    const [row] = snapshot.sql('SELECT  "at" FROM "t"\n WHERE "id" = $1', [1]);
    expect(row.at).toEqual(new Date("2026-01-02T03:04:05.000Z"));
  });

  it("matches the coverage SQL for mirror indexing", () => {
    expect(coverageFromSnapshot(snapshot, ["effect/x", "effect/none"], ["h-title", ""], ["zh-Hans"])).toEqual([
      { locale: "zh-Hans", jobSlug: "effect/x", total: 2, translated: 1, titleMissing: false },
    ]);
  });
});

describe("snapshot build mode", () => {
  const directory = mkdtempSync(path.join(tmpdir(), "corpus-snapshot-"));
  const file = path.join(directory, "snapshot.jsonl");
  writeFileSync(file, corpus());

  beforeEach(() => {
    process.env.NEXT_PHASE = "phase-production-build";
    process.env[BUILD_CORPUS_SNAPSHOT_ENV] = file;
  });
  afterEach(() => {
    delete process.env.NEXT_PHASE;
    delete process.env[BUILD_CORPUS_SNAPSHOT_ENV];
  });

  it("serves the public read adapter from the snapshot, including paginated drains", async () => {
    const reads = getPublicDataReadAdapter();
    expect(await reads.getPublicSubstanceLookup()).toEqual([{ slug: "lsd", title: "LSD" }, { slug: "mdma", title: "MDMA" }]);
    expect(await reads.getPublicSubstanceSlugsByCandidates(["dmt"])).toEqual(["dmt"]);
    expect(await reads.getPublicSubstanceGallery("lsd")).toBeNull();
  });
  afterAll(() => rmSync(directory, { recursive: true, force: true }));

  it("refuses every live Postgres connection", async () => {
    expect(() => PostgresClient.fromUrl("postgres://localhost/dosewiki")).toThrow(BUILD_CORPUS_SNAPSHOT_ENV);
    await expect(PostgresClient.readSnapshot("postgres://localhost/dosewiki", async () => 1)).rejects.toThrow(BUILD_CORPUS_SNAPSHOT_ENV);
  });

  it("routes runtime reads and translation lookups to the snapshot", async () => {
    expect(await getPostgresClient().sql('SELECT "at" FROM "t" WHERE "id" = $1', [1])).toEqual([{ at: new Date("2026-01-02T03:04:05.000Z") }]);
    const mutate = getPostgresClient().mutation as (reference: string) => Promise<unknown>;
    await expect(mutate("changelog:record")).rejects.toThrow("read-only");
    expect(await readTranslations("zh-Hans", ["h-body", "h-missing"])).toEqual(new Map([["h-body", "正文"]]));
  });

  it("selects approved narratives by id or page key like the SQL filter", async () => {
    const read = await readPageApprovals("zh-Hans", "effect", [SEGMENT]);
    expect([...read.approved.keys()].sort()).toEqual([narrativeIdentity("effect", SEGMENT), "same-page"].sort());
    expect(read.approvedTimes.get("same-page")).toBe(6);
  });
});
