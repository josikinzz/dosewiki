// Captures the public read surface in ONE read-only Postgres transaction so
// `next build` can prerender every public page without opening a database
// connection. scripts/deploy/vercel-build.mjs runs this before the app build
// and passes the file to it through DOSEWIKI_BUILD_CORPUS_SNAPSHOT.
//
//   bun --preload ./scripts/postgres/preload-server-only.ts \
//     scripts/build/snapshot-public-corpus.ts [--out FILE] [--molecules DIR | --no-molecules]
//
// Nothing here writes to the database: the transaction is
// REPEATABLE READ READ ONLY and the recording client refuses mutations.

import { createHash } from "node:crypto";
import { mkdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { getFunctionName, makeFunctionReference, type FunctionReference } from "../../lib/postgres/runtime/api";
import { setPostgresClientForCorpusCapture } from "../../lib/postgres/runtime/backend";
import {
  BUILD_CORPUS_SNAPSHOT_FORMAT,
  BUILD_CORPUS_SNAPSHOT_VERSION,
  DERIVED_SNAPSHOT_QUERIES,
  SNAPSHOT_DERIVED,
  snapshotLine,
  snapshotQueryKey,
  snapshotSqlKey,
  snapshotSqlRowsJson,
  type BuildCorpusSnapshotHeader,
  type SnapshotArtistTaxonomyRow,
  type SnapshotDomain,
  type SnapshotTripReportMatch,
} from "../../lib/postgres/runtime/buildCorpusSnapshot";
import { PostgresClient, type PostgresReadSnapshotSession, type PostgresRuntimeClient } from "../../lib/postgres/runtime/client";
import { resolveRuntimePostgresTarget } from "../../lib/postgres/runtime/target";
import { isConnectionLoss } from "../../lib/postgres/postgresErrors";
import { setPublicDataCacheBypassForCorpusCapture } from "../../lib/data/publicData.cache";
import { createDataPublicDataReadAdapter, type PublicDataReadAdapter } from "../../lib/data/publicData.reads";
import type { IndexLayoutType } from "../../lib/data/publicData.shared";
import { getPublicAboutData, getPublicTranslationCredits } from "../../lib/data/publicData.about";
import { getPublicContributorDirectory, getPublicContributorIdentitiesByLookupKeys } from "../../lib/data/publicData.contributors";
import { getPublicArticleHistory, getPublicRecentChanges } from "../../lib/data/publicData.changelog";
import { getPublicReplicationsByEffect } from "../../lib/data/publicData.effects";
import { CHANGELOG_ENTRY_SUMMARY_BATCH_LIMIT } from "../../server/changelog";
import { PUBLIC_LOCALES } from "../../src/i18n/localeRegistry.mjs";
import { glossaryLanguages } from "../../src/features/language-glossary/languageGlossary";
import { applyMoleculeColorway } from "../../src/data/mappings/moleculePalette";
import { staticMoleculeFileName, type StaticMoleculeEntry } from "../../src/data/mappings/moleculeOverrideUrl";
import { PUBLIC_SLUG_BATCH_LIMIT } from "../../server/lib/replicationReads";
import { readApprovedNarrativeRows } from "../../lib/translation/narrativeOverlay";
import { readApprovedTranslatorNoteRows } from "../../lib/translation/translatorNotes";
import { readLocaleTranslationRows, readRecordSegmentRows } from "../../lib/translation/segmentStore";
import { getPublicCommunityTranslationCredits, getPublicReviewerCredits } from "../../lib/translation/reviewerCredits";
import { readApprovedTitleEntries, type TitledKind } from "../../lib/translation/approvedTitles";
import { getLocalizedPublicArticles } from "../../lib/translation/localizedRecords";
import { readPublicGlossaryData } from "../../lib/translation/publicGlossaryData";
import {
  readPublicLanguageDirectory,
  readPublicLanguageGlossary,
  readPublicLanguageReadiness,
  readPublicReferenceGlossary,
} from "../../lib/translation/publicGlossary";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const DEFAULT_SNAPSHOT_PATH = path.join(REPO_ROOT, ".build-cache", "public-corpus-snapshot.jsonl");
export const DEFAULT_MOLECULE_DIRECTORY = path.join(REPO_ROOT, "public", "molecules");
const STATIC_MOLECULE_MANIFEST = "manifest.json";
const CAPTURE_ATTEMPTS = 2;

const INDEX_LAYOUT_TYPES: readonly IndexLayoutType[] = ["psychoactive", "chemical", "mechanism"];
const TITLED_KINDS: readonly TitledKind[] = ["effect", "report", "library", "replication"];
const PUBLICATION_KINDS = ["article", "blog"] as const;

type Options = { out: string; molecules: string | null };

function parseOptions(argv: readonly string[]): Options {
  const options: Options = { out: DEFAULT_SNAPSHOT_PATH, molecules: DEFAULT_MOLECULE_DIRECTORY };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === "--out") options.out = path.resolve(argv[++index] ?? "");
    else if (flag === "--molecules") options.molecules = path.resolve(argv[++index] ?? "");
    else if (flag === "--no-molecules") options.molecules = null;
    else throw new Error(`Unknown option ${flag}`);
  }
  return options;
}

const ENTRY_SUMMARIES = "changelog:getEntrySummaries";

class CorpusRecorder {
  readonly lines = new Map<string, string>();
  /** Every changelog entry summary any read returned, by id. */
  readonly entrySummaries = new Map<string, unknown>();
  queries = 0;
  statements = 0;

  private put(kind: "q" | "e" | "s" | "d", key: string, value: unknown): void {
    const id = `${kind}\t${key}`;
    if (!this.lines.has(id)) this.lines.set(id, snapshotLine(kind, key, value));
  }

  derived(name: string, value: unknown): void {
    this.put("d", name, value);
  }

  client(session: PostgresReadSnapshotSession): PostgresRuntimeClient {
    const recordRows = (text: string, values: readonly unknown[], rows: unknown) => {
      this.statements += 1;
      this.put("s", snapshotSqlKey(text, values), snapshotSqlRowsJson(rows));
    };
    return {
      query: (async (reference: FunctionReference<"query">, ...rest: unknown[]) => {
        const name = getFunctionName(reference);
        const args = (rest[0] ?? {}) as Record<string, unknown>;
        const key = snapshotQueryKey(name, args);
        this.queries += 1;
        if (DERIVED_SNAPSHOT_QUERIES.has(name)) {
          const result = await session.query(reference, args as never);
          if (name === ENTRY_SUMMARIES) {
            (args.ids as string[]).forEach((id, index) => this.entrySummaries.set(id, (result as unknown[])[index] ?? null));
          }
          return result;
        }
        try {
          const result = await session.query(reference, args as never);
          this.put("q", key, result);
          return result;
        } catch (error) {
          if (isConnectionLoss(error)) throw error;
          const failure = error as { name?: unknown; message?: unknown; data?: unknown };
          this.put("e", key, {
            name: typeof failure.name === "string" ? failure.name : "Error",
            message: typeof failure.message === "string" ? failure.message : String(error),
            ...(failure.data === undefined ? {} : { data: failure.data }),
          });
          throw error;
        }
      }) as PostgresRuntimeClient["query"],
      mutation: (async (reference: FunctionReference<"mutation">) => {
        throw new Error(`Corpus capture is read-only; refused ${getFunctionName(reference)}`);
      }) as PostgresRuntimeClient["mutation"],
      action: (async (reference: FunctionReference<"action">) => {
        throw new Error(`Corpus capture is read-only; refused ${getFunctionName(reference)}`);
      }) as PostgresRuntimeClient["action"],
      sql: (async (text: string, values: unknown[] = []) => {
        const rows = await session.sql(text, values);
        recordRows(text, values, rows);
        return rows;
      }) as PostgresRuntimeClient["sql"],
      sqlTransaction: (async (operation: (client: { query: (text: string, values?: unknown[]) => Promise<unknown> }) => Promise<unknown>) =>
        session.sqlTransaction((client) => operation({
          query: async (text: string, values: unknown[] = []) => {
            const result = await client.query(text, values) as { rows: unknown[] };
            recordRows(text, values, result.rows);
            return result;
          },
        }))) as unknown as PostgresRuntimeClient["sqlTransaction"],
      end: async () => {},
    };
  }
}

async function tolerate<T>(read: () => Promise<T>): Promise<T | undefined> {
  try {
    return await read();
  } catch (error) {
    // A lost connection invalidates the whole transaction; anything else is a
    // read failure the recorder stored, and replay rethrows it for the page
    // that asks, exactly as the live read would have failed.
    if (isConnectionLoss(error)) throw error;
    return undefined;
  }
}

async function eachSequential<T>(items: readonly T[], visit: (item: T) => Promise<unknown>): Promise<void> {
  for (const item of items) await visit(item);
}

async function distinctColumn(session: PostgresReadSnapshotSession, table: string, column: string): Promise<string[]> {
  const rows = await session.sql<{ value: string }>(
    `SELECT DISTINCT "${column}"::text AS "value" FROM "${table}" WHERE "${column}" IS NOT NULL AND "${column}"::text <> '' ORDER BY 1`,
  );
  return rows.map((row) => row.value);
}

type MoleculeSource = { slug: string; updatedAt: string; svg: string };

type TripReportPreview = { slug: string; substances: Array<{ name: string }> };

// tripReports:getBySubstanceNames filters on the tripReportSubstances index
// once it is ready and on each report's own substance names before that.
// One read with every name returns every report it can, in its order.
async function captureTripReportsBySubstance(session: PostgresReadSnapshotSession): Promise<SnapshotTripReportMatch[]> {
  const [{ ready }] = await session.sql<{ ready: boolean }>(
    `SELECT count(*) = 1 AND COALESCE(bool_and("version" = 1 AND "ready"), false) AS "ready"
     FROM (SELECT "version", "ready" FROM "publicReadIndexState" WHERE "name" = $1 ORDER BY "_creationTime" ASC LIMIT 2) candidates`,
    ["tripReports"],
  );
  let indexed: Map<string, string[]> | null = null;
  let names: string[];
  if (ready) {
    const rows = await session.sql<{ slug: string; names: string[] }>(
      `SELECT r."slug", array_agg(DISTINCT s."name_lower") AS "names"
       FROM "tripReports" r JOIN "tripReportSubstances" s ON s."report_id" = r."_id"
       GROUP BY r."_id", r."slug"`,
    );
    indexed = new Map(rows.map((row) => [row.slug, row.names]));
    names = [...new Set(rows.flatMap((row) => row.names))];
  } else {
    const rows = await session.sql<{ name: string }>(
      `SELECT DISTINCT lower(substance->>'name') AS "name"
       FROM "tripReports", jsonb_array_elements(COALESCE("substances", '[]'::jsonb)) AS substance
       WHERE substance->>'name' IS NOT NULL`,
    );
    names = rows.map((row) => row.name);
  }
  if (names.length === 0) return [];
  const previews = await session.query(
    makeFunctionReference<"query", { substanceNames: string[] }, TripReportPreview[]>("tripReports:getBySubstanceNames"),
    { substanceNames: names },
  ) as TripReportPreview[];
  return previews.map((preview) => {
    const matched = indexed ? indexed.get(preview.slug) : preview.substances.map((substance) => substance.name.toLowerCase());
    if (!matched) throw new Error(`Trip report ${preview.slug} matched by substance has no index rows`);
    return { names: matched, preview };
  });
}

async function captureCorpus(session: PostgresReadSnapshotSession, recorder: CorpusRecorder) {
  const reads: PublicDataReadAdapter = createDataPublicDataReadAdapter();
  const query = <Result>(name: string, args: Record<string, unknown>) =>
    session.query(makeFunctionReference<"query", Record<string, unknown>, Result>(name), args) as Promise<Result>;

  const [{ captured_at: capturedAt }] = await session.sql<{ captured_at: string }>(
    `SELECT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "captured_at"`,
  );

  const domains = {
    substances: await distinctColumn(session, "substanceIndex", "slug"),
    effects: await distinctColumn(session, "subjectiveEffects", "slug"),
    reports: await distinctColumn(session, "tripReports", "slug"),
    articles: await distinctColumn(session, "effectIndexArticles", "slug"),
    molecules: await distinctColumn(session, "moleculeOverrides", "slug"),
    galleries: await distinctColumn(session, "substanceGalleries", "substance_slug"),
    reagents: await distinctColumn(session, "reagentTests", "slug"),
    replications: await distinctColumn(session, "replications", "slug"),
  };
  const domain = (name: string, value: SnapshotDomain) => recorder.derived(SNAPSHOT_DERIVED.domain(name), value);
  domain("substanceIndex:getPublicBySlug", { arg: "slug", values: domains.substances });
  domain("subjectiveEffects:getPublicBySlug", { arg: "slug", values: domains.effects });
  domain("tripReports:getBySlug", { arg: "slug", values: domains.reports });
  domain("effectIndexArticles:getBySlug", { arg: "slug", values: domains.articles });
  domain("moleculeOverrides:getBySlug", { arg: "slug", values: domains.molecules });
  domain("substanceGalleries:getBySubstance", { arg: "substance_slug", values: domains.galleries });
  domain("reagentTests:getBySlug", { arg: "slug", values: domains.reagents });

  // Bulk and paginated public reads, recorded with the exact cursors the
  // adapter walks.
  const lookup = await reads.getPublicSubstanceLookup();
  const publicSubstanceSlugs = await reads.getPublicSubstanceSlugs();
  const effects = await reads.getPublicEffects();
  const effectSlugs = await reads.getPublicEffectSlugs();
  const reports = await reads.getPublicTripReportRecords();
  const articles = await reads.getPublicEffectIndexArticles();
  const posts = await reads.getPublicEffectIndexPosts();
  const moleculeSummaries = await reads.getPublicMoleculeOverrideSummaries();
  await eachSequential([
    () => reads.getPublicOverviewCounts(),
    () => reads.getRawSubstances(),
    () => reads.getPublicEffectMembershipInput(),
    () => reads.getPublicCoverageSubstances(),
    () => reads.getPublicSubstanceDocuments(),
    () => reads.getPublicTranslationSubstanceDocuments?.(),
    () => reads.getPublicMechanismRouteInput(),
    () => reads.getPublicAboutPreviewSubstances(),
    () => reads.getPublicCategoryLayout(),
    () => reads.getPublicSubstancePreviews(),
    () => reads.getPublicSubstanceSearchSummaries(),
    () => reads.getPublicReviewedArticleCredits(),
    () => reads.getPublicEffectIndex(),
    () => reads.getPublicEffectArticles(),
    () => reads.getPublicEffectAudioIndex(),
    () => reads.getPublicEffectContributorCredits(),
    () => reads.getPublishedEffectIndexArticles(),
    () => reads.getPublicArtistCreditRows(),
    () => reads.getPublicReplications(),
    () => reads.getPublicGalleryMembershipRows(),
    () => reads.getPublicTripReportPreviews(),
    () => reads.getPublicReportSearchSummaries(),
    () => reads.getPublicContributorProfiles(),
    () => reads.getPublicContributorIdentities(),
    () => reads.getPublicAboutConfig(),
    () => reads.getPublicFeaturedReplicationSlugs(),
    () => reads.getPublicCopyBlocks(),
    () => reads.getPublicWarningBannerPresets(),
    () => reads.getPublicBannerDisplayConfig(),
    ...PUBLICATION_KINDS.map((kind) => () => reads.getPublishedPublicationIndex(kind)),
    ...INDEX_LAYOUT_TYPES.map((type) => () => reads.getPublicIndexLayoutByType(type)),
  ], (read) => tolerate(read));

  // Per-record detail reads. Each domain is every stored key, so a replay
  // miss outside it is an authoritative null.
  const substanceSlugs = [...new Set([...domains.substances, ...publicSubstanceSlugs, ...lookup.map((entry) => entry.slug)])].sort();
  await eachSequential(substanceSlugs, async (slug) => {
    await tolerate(() => reads.getPublicSubstanceBySlug(slug));
    await tolerate(() => reads.getPublicSubstanceGallery(slug));
    await tolerate(() => reads.getPublicSubstanceGalleryCuration(slug));
  });
  await eachSequential([...new Set([...domains.effects, ...effectSlugs])], (slug) => tolerate(() => reads.getPublicEffectBySlug(slug)));
  await eachSequential([...new Set([...domains.reports, ...reports.map((report) => report.slug)])], (slug) =>
    tolerate(() => reads.getPublicTripReportBySlug(slug)));
  await eachSequential([...new Set([...domains.articles, ...articles.map((article) => article.slug)])], (slug) =>
    tolerate(() => reads.getPublicEffectIndexArticleBySlug(slug)));
  await eachSequential(posts.map((post) => post.slug).filter(Boolean), (slug) => tolerate(() => reads.getPublicEffectIndexPostBySlug(slug)));
  await eachSequential(domains.reagents, (slug) => tolerate(() => reads.getPublicReagentTestBySlug(slug)));

  const molecules: MoleculeSource[] = [];
  await eachSequential(domains.molecules, async (slug) => {
    const molecule = await tolerate(() => reads.getPublicMoleculeBySlug(slug));
    if (molecule?.svg && molecule.updatedAt) molecules.push({ slug, updatedAt: molecule.updatedAt, svg: molecule.svg });
  });

  // Set-argument reads are answered at replay by filtering one superset.
  const slugCandidates = [...new Set([...substanceSlugs, ...publicSubstanceSlugs])];
  recorder.derived(
    SNAPSHOT_DERIVED.resolvedSubstanceSlugs,
    await query<string[]>("substanceIndex:getPublicSlugsByCandidates", { candidates: slugCandidates }),
  );
  recorder.derived(
    SNAPSHOT_DERIVED.effectSummaries,
    await query<unknown[]>("subjectiveEffects:getPublicSummariesBySlugs", {
      slugs: [...new Set([...domains.effects, ...effects.map((effect) => effect.slug)])],
    }),
  );
  const replicationsBySlug: Array<[string, unknown]> = [];
  for (let start = 0; start < domains.replications.length; start += PUBLIC_SLUG_BATCH_LIMIT) {
    const batch = domains.replications.slice(start, start + PUBLIC_SLUG_BATCH_LIMIT);
    for (const row of await query<Array<{ slug: string }>>("replications:getBySlugs", { slugs: batch })) {
      replicationsBySlug.push([row.slug, row]);
    }
  }
  recorder.derived(SNAPSHOT_DERIVED.replicationsBySlug, replicationsBySlug);
  recorder.derived(SNAPSHOT_DERIVED.replicationSlugBatchLimit, PUBLIC_SLUG_BATCH_LIMIT);
  recorder.derived(SNAPSHOT_DERIVED.moleculeSummaries, moleculeSummaries);
  recorder.derived(SNAPSHOT_DERIVED.tripReportsBySubstance, await captureTripReportsBySubstance(session));
  recorder.derived(
    SNAPSHOT_DERIVED.artistTaxonomy,
    await session.sql<SnapshotArtistTaxonomyRow>('SELECT "key", "primary_type", "artist_type_tags" FROM "replicationArtistTaxonomy"'),
  );

  // Keyed reads whose keys come from other records: run the same readers the
  // pages run so the recorder keeps the exact arguments.
  await eachSequential([...new Set([...domains.effects, ...effectSlugs])], (slug) =>
    tolerate(() => getPublicReplicationsByEffect(slug)));
  const directory = getPublicContributorDirectory();
  await eachSequential(substanceSlugs, (slug) => tolerate(() => getPublicArticleHistory(slug, directory)));
  await tolerate(() => getPublicRecentChanges(directory));
  recorder.derived(SNAPSHOT_DERIVED.changelogEntrySummaries, [...recorder.entrySummaries]);
  recorder.derived(SNAPSHOT_DERIVED.changelogEntrySummaryBatchLimit, CHANGELOG_ENTRY_SUMMARY_BATCH_LIMIT);
  const bylineKeys = [...articles, ...posts]
    .map((item) => (item as { authorProfileKeys?: string[] }).authorProfileKeys ?? [])
    .filter((keys) => keys.length > 0);
  await eachSequential(bylineKeys, (keys) => tolerate(() => getPublicContributorIdentitiesByLookupKeys(keys)));
  await tolerate(() => getPublicAboutData());
  await tolerate(() => reads.getPublicFullSubstanceDocuments());

  // Mirror translation stores. Hash-set lookups replay from these tables.
  const locales: string[] = PUBLIC_LOCALES.map((locale) => locale.code);
  for (const locale of locales) {
    recorder.derived(SNAPSHOT_DERIVED.segments(locale), await readLocaleTranslationRows(locale, session));
    recorder.derived(SNAPSHOT_DERIVED.narratives(locale), await readApprovedNarrativeRows(locale, session));
    recorder.derived(SNAPSHOT_DERIVED.notes(locale), await readApprovedTranslatorNoteRows(locale, session));
  }
  recorder.derived(SNAPSHOT_DERIVED.recordSegments, await readRecordSegmentRows(session));

  // Fixed-argument translation and glossary reads replay from recorded SQL.
  for (const locale of ["en", ...locales]) await tolerate(() => getPublicTranslationCredits(locale));
  for (const locale of locales) {
    await tolerate(() => getPublicReviewerCredits(locale));
    await tolerate(() => getPublicCommunityTranslationCredits(locale));
    for (const kind of TITLED_KINDS) await tolerate(() => readApprovedTitleEntries(locale, kind));
    await tolerate(() => getLocalizedPublicArticles(locale));
  }
  await tolerate(() => readPublicGlossaryData());
  await tolerate(() => readPublicReferenceGlossary());
  await tolerate(() => readPublicLanguageDirectory());
  for (const { code } of glossaryLanguages) {
    await tolerate(() => readPublicLanguageReadiness(code));
    await tolerate(() => readPublicLanguageGlossary(code, { examples: false }));
  }

  return { capturedAt, locales, molecules };
}

function writeStaticMolecules(directory: string, molecules: readonly MoleculeSource[]): number {
  rmSync(directory, { recursive: true, force: true });
  const manifest: Record<string, StaticMoleculeEntry> = {};
  for (const molecule of molecules) {
    const dark = applyMoleculeColorway(molecule.svg, "pro-dark");
    const light = applyMoleculeColorway(molecule.svg, "pro-light");
    const hash = createHash("sha256").update(dark).update("\u0000").update(light).digest("hex").slice(0, 16);
    for (const [scheme, svg] of [["dark", dark], ["light", light]] as const) {
      const file = path.join(directory, staticMoleculeFileName(molecule.slug, hash, scheme));
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, svg);
    }
    manifest[molecule.slug] = { v: molecule.updatedAt, h: hash };
  }
  mkdirSync(directory, { recursive: true });
  writeFileSync(path.join(directory, STATIC_MOLECULE_MANIFEST), `${JSON.stringify({ version: 1, molecules: manifest })}\n`);
  return molecules.length;
}

async function main() {
  const options = parseOptions(process.argv.slice(2));
  const target = resolveRuntimePostgresTarget();
  const startedAt = performance.now();

  // A dropped connection loses the transaction, so the capture restarts from
  // scratch in a new one rather than mixing two snapshots.
  let recorder = new CorpusRecorder();
  let captured: Awaited<ReturnType<typeof captureCorpus>> | undefined;
  setPublicDataCacheBypassForCorpusCapture(true);
  for (let attempt = 1; !captured; attempt += 1) {
    recorder = new CorpusRecorder();
    try {
      captured = await PostgresClient.readSnapshot(target.url, async (session) => {
        setPostgresClientForCorpusCapture(recorder.client(session));
        try {
          return await captureCorpus(session, recorder);
        } finally {
          setPostgresClientForCorpusCapture(null);
        }
      });
    } catch (error) {
      if (!isConnectionLoss(error) || attempt >= CAPTURE_ATTEMPTS) throw error;
      console.warn(`[corpus-snapshot] connection lost during capture attempt ${attempt}; restarting in a new transaction`);
    }
  }
  setPublicDataCacheBypassForCorpusCapture(false);

  const captureMs = Math.round(performance.now() - startedAt);
  const header: BuildCorpusSnapshotHeader = {
    format: BUILD_CORPUS_SNAPSHOT_FORMAT,
    version: BUILD_CORPUS_SNAPSHOT_VERSION,
    capturedAt: captured.capturedAt,
    captureMs,
    targetIdentity: createHash("sha256").update(target.identity).digest("hex").slice(0, 16),
    locales: captured.locales,
  };
  const body = [snapshotLine("h", "header", header), ...recorder.lines.values()].join("");
  mkdirSync(path.dirname(options.out), { recursive: true });
  const temporary = `${options.out}.${process.pid}.tmp`;
  writeFileSync(temporary, body);
  renameSync(temporary, options.out);

  const moleculeCount = options.molecules ? writeStaticMolecules(options.molecules, captured.molecules) : 0;
  console.log(
    `[corpus-snapshot] ${recorder.lines.size} entries (${recorder.queries} function reads, ${recorder.statements} SQL reads), ` +
      `${(Buffer.byteLength(body) / 1_048_576).toFixed(1)} MiB, captured at ${captured.capturedAt} in ${(captureMs / 1000).toFixed(1)}s` +
      (options.molecules ? `; ${moleculeCount} static molecules in ${path.relative(REPO_ROOT, options.molecules)}` : ""),
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  main().catch((error) => {
    console.error(`[corpus-snapshot] failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    process.exit(1);
  });
}
