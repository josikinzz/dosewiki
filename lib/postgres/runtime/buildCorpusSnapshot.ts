import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { getFunctionName, type FunctionReference } from "./api";
import { buildCorpusSnapshotPath } from "./buildSnapshotMode";
import type { PostgresRuntimeClient } from "./client";

// The public corpus snapshot is a line-oriented file written once per release
// build by scripts/build/snapshot-public-corpus.ts. Each line is
// `<kind>\t<key>\t<json>`. Values stay as UTF-8 bytes until a page asks for
// them, so every static-generation worker holds one buffer instead of a parsed
// copy of the whole corpus, and every read returns a fresh object.

export const BUILD_CORPUS_SNAPSHOT_FORMAT = "dosewiki-public-corpus-snapshot";
export const BUILD_CORPUS_SNAPSHOT_VERSION = 1;

export type SnapshotLineKind = "h" | "q" | "e" | "s" | "d";

export type SnapshotQueryError = { name: string; message: string; data?: unknown };

export type BuildCorpusSnapshotHeader = {
  format: typeof BUILD_CORPUS_SNAPSHOT_FORMAT;
  version: typeof BUILD_CORPUS_SNAPSHOT_VERSION;
  capturedAt: string;
  captureMs: number;
  targetIdentity: string;
  locales: string[];
};

export type ApprovedNarrativeRow = { source_id: string; approved: unknown; approved_at: string | number };
export type TranslatorNoteRow = { source_id: string; approved: { target?: unknown } | null };
export type SnapshotDomain = { arg: string; values: string[] };

export const SNAPSHOT_DERIVED = {
  resolvedSubstanceSlugs: "resolved-substance-slugs",
  effectSummaries: "effect-summaries",
  replicationsBySlug: "replications-by-slug",
  replicationSlugBatchLimit: "replication-slug-batch-limit",
  moleculeSummaries: "molecule-summaries",
  tripReportsBySubstance: "trip-reports-by-substance",
  artistTaxonomy: "artist-taxonomy",
  changelogEntrySummaries: "changelog-entry-summaries",
  changelogEntrySummaryBatchLimit: "changelog-entry-summary-batch-limit",
  recordSegments: "record-segments",
  segments: (locale: string) => `segments:${locale}`,
  narratives: (locale: string) => `narratives:${locale}`,
  notes: (locale: string) => `notes:${locale}`,
  domain: (functionName: string) => `domain:${functionName}`,
} as const;

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map((item) => (item === undefined ? "null" : canonicalJson(item))).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
}

function digest(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 40);
}

export function snapshotQueryKey(name: string, args: unknown): string {
  return `${name}#${digest(`q\u0000${name}\u0000${canonicalJson(args ?? {})}`)}`;
}

export function snapshotSqlKey(text: string, values: readonly unknown[] = []): string {
  return digest(`s\u0000${text.replace(/\s+/g, " ").trim()}\u0000${canonicalJson(values)}`);
}

export function snapshotLine(kind: SnapshotLineKind, key: string, value: unknown): string {
  if (/[\t\n]/.test(key)) throw new Error(`Snapshot key ${JSON.stringify(key)} contains a separator`);
  return `${kind}\t${key}\t${JSON.stringify(value ?? null)}\n`;
}

const SNAPSHOT_DATE = "$snapshotDate";

// Raw SQL rows can carry Date values (timestamptz columns); JSON would turn
// them into strings, so the capture tags them and replay restores them.
export function snapshotSqlRowsJson(rows: unknown): unknown {
  const encode = (value: unknown): unknown => {
    if (value instanceof Date) return { [SNAPSHOT_DATE]: value.toISOString() };
    if (Array.isArray(value)) return value.map(encode);
    if (value && typeof value === "object" && !Buffer.isBuffer(value)) {
      return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, encode(item)]));
    }
    return value;
  };
  return encode(rows);
}

function reviveSnapshotDates(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reviveSnapshotDates);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record);
    if (keys.length === 1 && keys[0] === SNAPSHOT_DATE && typeof record[SNAPSHOT_DATE] === "string") {
      return new Date(record[SNAPSHOT_DATE] as string);
    }
    for (const key of keys) record[key] = reviveSnapshotDates(record[key]);
  }
  return value;
}

export class BuildCorpusSnapshotMissError extends Error {
  constructor(what: string) {
    super(
      `[build-corpus-snapshot] ${what} is not in the public corpus snapshot. ` +
        "Capture it in scripts/build/snapshot-public-corpus.ts; next build may not open a database connection.",
    );
    this.name = "BuildCorpusSnapshotMissError";
  }
}

type ByteRange = readonly [start: number, end: number];

type DerivedQuery = (snapshot: BuildCorpusSnapshot, args: Record<string, unknown>) => unknown;

// Set-argument reads whose answer is a per-element filter of one captured
// superset, keyed by the derived data or whole-table query each one needs.
const DERIVED_QUERY_SOURCES: Readonly<Record<string, { derived: string } | { query: string }>> = {
  "substanceIndex:getPublicSlugsByCandidates": { derived: SNAPSHOT_DERIVED.resolvedSubstanceSlugs },
  "subjectiveEffects:getPublicSummariesBySlugs": { derived: SNAPSHOT_DERIVED.effectSummaries },
  "replications:getBySlugs": { derived: SNAPSHOT_DERIVED.replicationsBySlug },
  "moleculeOverrides:getMetadataBySlug": { derived: SNAPSHOT_DERIVED.moleculeSummaries },
  "copyBlocks:getByKeys": { query: "copyBlocks:getAll" },
  "tripReports:getBySubstanceNames": { derived: SNAPSHOT_DERIVED.tripReportsBySubstance },
  "replicationTaxonomy:getPublicArtistsByKeys": { derived: SNAPSHOT_DERIVED.artistTaxonomy },
  "changelog:getEntrySummaries": { derived: SNAPSHOT_DERIVED.changelogEntrySummaries },
};

type CopyBlockRow = { key: string; _creationTime: number; _id: string };
/** Every report preview the live read can return, in its order, with the lowercased names it matches on. */
export type SnapshotTripReportMatch = { names: string[]; preview: unknown };
export type SnapshotArtistTaxonomyRow = { key: string; primary_type: unknown; artist_type_tags: unknown };
export const ARTIST_TAXONOMY_KEY_LIMIT = 200;

const DERIVED_QUERIES: Readonly<Record<string, DerivedQuery>> = {
  "substanceIndex:getPublicSlugsByCandidates": (snapshot, args) => {
    const candidates = new Set((args.candidates as string[]).filter(Boolean));
    return snapshot.derived<string[]>(SNAPSHOT_DERIVED.resolvedSubstanceSlugs).filter((slug) => candidates.has(slug));
  },
  "subjectiveEffects:getPublicSummariesBySlugs": (snapshot, args) => {
    const wanted = new Set(args.slugs as string[]);
    return snapshot.derived<Array<{ slug?: string }>>(SNAPSHOT_DERIVED.effectSummaries)
      .filter((row) => typeof row.slug === "string" && wanted.has(row.slug));
  },
  "replications:getBySlugs": (snapshot, args) => {
    const slugs = [...new Set(args.slugs as string[])];
    const limit = snapshot.derived<number>(SNAPSHOT_DERIVED.replicationSlugBatchLimit);
    if (slugs.length > limit) throw new Error(`getBySlugs accepts at most ${limit} slugs`);
    const bySlug = snapshot.replicationsBySlug();
    return slugs.flatMap((slug) => {
      const row = bySlug.get(slug);
      return row ? [structuredClone(row)] : [];
    });
  },
  "moleculeOverrides:getMetadataBySlug": (snapshot, args) =>
    snapshot.derived<Array<{ slug: string }>>(SNAPSHOT_DERIVED.moleculeSummaries).find((row) => row.slug === args.slug) ?? null,
  "copyBlocks:getByKeys": (snapshot, args) => {
    const keys = new Set(args.keys as string[]);
    return (snapshot.query("copyBlocks:getAll") as CopyBlockRow[])
      .filter((row) => keys.has(row.key))
      .sort((a, b) => a._creationTime - b._creationTime || (a._id < b._id ? -1 : a._id > b._id ? 1 : 0));
  },
  // Mirrors dbPublicReads.getPublicTripReportPreviewsBySubstanceNames.
  "tripReports:getBySubstanceNames": (snapshot, args) => {
    const names = args.substanceNames as string[];
    if (names.length === 0) return [];
    const wanted = new Set(names.map((name) => name.toLowerCase()));
    return snapshot.derived<SnapshotTripReportMatch[]>(SNAPSHOT_DERIVED.tripReportsBySubstance)
      .filter((entry) => entry.names.some((name) => wanted.has(name)))
      .map((entry) => entry.preview);
  },
  // Pages batch summary ids by render timing, so replay answers any batch
  // from the per-id answers every captured batch gave.
  "changelog:getEntrySummaries": (snapshot, args) => {
    const ids = args.ids as string[];
    const limit = snapshot.derived<number>(SNAPSHOT_DERIVED.changelogEntrySummaryBatchLimit);
    if (ids.length > limit) throw new Error(`changelog:getEntrySummaries accepts at most ${limit} ids`);
    const summaries = snapshot.changelogEntrySummaries();
    return ids.map((id) => {
      if (!summaries.has(id)) throw new BuildCorpusSnapshotMissError(`Changelog entry summary ${id}`);
      return summaries.get(id) ?? null;
    });
  },
  // Mirrors replicationTaxonomy:getPublicArtistsByKeys over the whole table.
  "replicationTaxonomy:getPublicArtistsByKeys": (snapshot, args) => {
    const keys = args.keys as string[];
    if (keys.length > ARTIST_TAXONOMY_KEY_LIMIT) {
      throw new Error(`Public artist taxonomy reads are limited to ${ARTIST_TAXONOMY_KEY_LIMIT} keys.`);
    }
    const requested = [...new Set(keys)].map((key) => key.trim().toLowerCase()).filter(Boolean);
    const byKey = new Map(snapshot.derived<SnapshotArtistTaxonomyRow[]>(SNAPSHOT_DERIVED.artistTaxonomy).map((row) => [row.key, row]));
    return requested.flatMap((key) => {
      const row = byKey.get(key);
      return row ? [{ key: row.key, primary_type: row.primary_type, artist_type_tags: row.artist_type_tags }] : [];
    });
  },
};

/** Reads replay answers from derived data, so capture keeps no exact copies of them. */
export const DERIVED_SNAPSHOT_QUERIES: ReadonlySet<string> = new Set(Object.keys(DERIVED_QUERIES));

export class BuildCorpusSnapshot {
  readonly header: BuildCorpusSnapshotHeader;
  private readonly lines = new Map<string, ByteRange>();
  private readonly parsedDerived = new Map<string, unknown>();
  private readonly segmentMaps = new Map<string, ReadonlyMap<string, string>>();
  private replicationMap: ReadonlyMap<string, unknown> | null = null;

  constructor(private readonly buffer: Buffer) {
    let header: BuildCorpusSnapshotHeader | null = null;
    let start = 0;
    while (start < buffer.length) {
      let end = buffer.indexOf(0x0a, start);
      if (end === -1) end = buffer.length;
      const kindEnd = buffer.indexOf(0x09, start);
      const keyEnd = kindEnd === -1 ? -1 : buffer.indexOf(0x09, kindEnd + 1);
      if (kindEnd === -1 || keyEnd === -1 || keyEnd > end) throw new Error("Malformed public corpus snapshot line");
      const kind = buffer.toString("latin1", start, kindEnd);
      const key = buffer.toString("latin1", kindEnd + 1, keyEnd);
      if (kind === "h") header = JSON.parse(buffer.toString("utf8", keyEnd + 1, end)) as BuildCorpusSnapshotHeader;
      else this.lines.set(`${kind}\t${key}`, [keyEnd + 1, end]);
      start = end + 1;
    }
    if (!header || header.format !== BUILD_CORPUS_SNAPSHOT_FORMAT || header.version !== BUILD_CORPUS_SNAPSHOT_VERSION) {
      throw new Error("Public corpus snapshot has an unknown format or version; rerun scripts/build/snapshot-public-corpus.ts");
    }
    this.header = header;
  }

  static fromText(text: string): BuildCorpusSnapshot {
    return new BuildCorpusSnapshot(Buffer.from(text, "utf8"));
  }

  private read(kind: SnapshotLineKind, key: string): { found: true; value: unknown } | { found: false } {
    const range = this.lines.get(`${kind}\t${key}`);
    if (!range) return { found: false };
    return { found: true, value: JSON.parse(this.buffer.toString("utf8", range[0], range[1])) };
  }

  derived<T>(name: string): T {
    if (!this.parsedDerived.has(name)) {
      const entry = this.read("d", name);
      if (!entry.found) throw new BuildCorpusSnapshotMissError(`Derived snapshot data "${name}"`);
      this.parsedDerived.set(name, entry.value);
    }
    return this.parsedDerived.get(name) as T;
  }

  hasDerived(name: string): boolean {
    return this.lines.has(`d\t${name}`);
  }

  query(name: string, args: Record<string, unknown> = {}): unknown {
    const key = snapshotQueryKey(name, args);
    const exact = this.read("q", key);
    if (exact.found) return exact.value;
    const failed = this.read("e", key);
    if (failed.found) {
      const recorded = failed.value as SnapshotQueryError;
      throw Object.assign(new Error(recorded.message), { name: recorded.name, ...(recorded.data === undefined ? {} : { data: recorded.data }) });
    }
    const derive = DERIVED_QUERIES[name];
    if (derive && this.canDerive(name)) return structuredClone(derive(this, args));
    const domainName = SNAPSHOT_DERIVED.domain(name);
    if (this.hasDerived(domainName)) {
      const domain = this.derived<SnapshotDomain>(domainName);
      const value = args[domain.arg];
      if (typeof value === "string" && !this.domainValues(domainName, domain).has(value)) return null;
    }
    throw new BuildCorpusSnapshotMissError(`Query ${name}(${canonicalJson(args)})`);
  }

  private readonly domainSets = new Map<string, ReadonlySet<string>>();

  private domainValues(name: string, domain: SnapshotDomain): ReadonlySet<string> {
    let values = this.domainSets.get(name);
    if (!values) {
      values = new Set(domain.values);
      this.domainSets.set(name, values);
    }
    return values;
  }

  private canDerive(name: string): boolean {
    const source = DERIVED_QUERY_SOURCES[name];
    if (source === undefined) return false;
    return "derived" in source ? this.hasDerived(source.derived) : this.lines.has(`q\t${snapshotQueryKey(source.query, {})}`);
  }

  sql(text: string, values: readonly unknown[] = []): Record<string, unknown>[] {
    const entry = this.read("s", snapshotSqlKey(text, values));
    if (!entry.found) {
      throw new BuildCorpusSnapshotMissError(`SQL ${text.replace(/\s+/g, " ").trim().slice(0, 160)} with ${canonicalJson(values).slice(0, 200)}`);
    }
    return reviveSnapshotDates(entry.value) as Record<string, unknown>[];
  }

  private changelogSummaryMap: ReadonlyMap<string, unknown> | null = null;

  changelogEntrySummaries(): ReadonlyMap<string, unknown> {
    this.changelogSummaryMap ??= new Map(this.derived<Array<[string, unknown]>>(SNAPSHOT_DERIVED.changelogEntrySummaries));
    return this.changelogSummaryMap;
  }

  replicationsBySlug(): ReadonlyMap<string, unknown> {
    this.replicationMap ??= new Map(this.derived<Array<[string, unknown]>>(SNAPSHOT_DERIVED.replicationsBySlug));
    return this.replicationMap;
  }

  segments(locale: string): ReadonlyMap<string, string> {
    let map = this.segmentMaps.get(locale);
    if (!map) {
      map = new Map(this.derived<Array<[string, string]>>(SNAPSHOT_DERIVED.segments(locale)));
      this.segmentMaps.set(locale, map);
    }
    return map;
  }

  lookupTranslations(locale: string, hashes: readonly string[]): Map<string, string> {
    const segments = this.segments(locale);
    const found = new Map<string, string>();
    for (const hash of hashes) {
      const target = segments.get(hash);
      if (target !== undefined) found.set(hash, target);
    }
    return found;
  }

  approvedNarratives(locale: string): readonly ApprovedNarrativeRow[] {
    return this.derived<ApprovedNarrativeRow[]>(SNAPSHOT_DERIVED.narratives(locale));
  }

  approvedTranslatorNotes(locale: string): readonly TranslatorNoteRow[] {
    return this.derived<TranslatorNoteRow[]>(SNAPSHOT_DERIVED.notes(locale));
  }

  recordSegments(): ReadonlyMap<string, readonly string[]> {
    const name = SNAPSHOT_DERIVED.recordSegments;
    const cached = this.parsedDerived.get(`${name}:map`);
    if (cached) return cached as ReadonlyMap<string, readonly string[]>;
    const map = new Map(this.derived<Array<[string, string[]]>>(name));
    this.parsedDerived.set(`${name}:map`, map);
    return map;
  }
}

let loaded: { path: string; snapshot: BuildCorpusSnapshot } | null = null;

export function activeBuildCorpusSnapshot(env: Record<string, string | undefined> = process.env): BuildCorpusSnapshot | null {
  const path = buildCorpusSnapshotPath(env);
  if (!path) return null;
  if (loaded?.path !== path) {
    loaded = { path, snapshot: new BuildCorpusSnapshot(readFileSync(path)) };
  }
  return loaded.snapshot;
}

export function createBuildCorpusSnapshotClient(snapshot: BuildCorpusSnapshot): PostgresRuntimeClient {
  const sqlClient = {
    query: async (text: string, values: unknown[] = []) => {
      const rows = snapshot.sql(text, values);
      return { rows, rowCount: rows.length };
    },
  };
  return {
    query: (async (reference: FunctionReference<"query">, ...rest: unknown[]) =>
      snapshot.query(getFunctionName(reference), (rest[0] ?? {}) as Record<string, unknown>)) as PostgresRuntimeClient["query"],
    mutation: (async (reference: FunctionReference<"mutation">) => {
      throw new Error(`[build-corpus-snapshot] ${getFunctionName(reference)} is a mutation; next build is read-only.`);
    }) as PostgresRuntimeClient["mutation"],
    action: (async (reference: FunctionReference<"action">) => {
      throw new Error(`[build-corpus-snapshot] ${getFunctionName(reference)} is an action; next build is read-only.`);
    }) as PostgresRuntimeClient["action"],
    sql: (async (text: string, values: unknown[] = []) => snapshot.sql(text, values)) as PostgresRuntimeClient["sql"],
    sqlTransaction: (async (operation: (client: typeof sqlClient) => Promise<unknown>) =>
      operation(sqlClient)) as unknown as PostgresRuntimeClient["sqlTransaction"],
    end: async () => {},
  };
}
