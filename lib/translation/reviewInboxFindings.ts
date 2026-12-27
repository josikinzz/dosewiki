import "server-only";
import { createHash } from "node:crypto";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import { getPublicDataReadAdapter, type PublicDataReadAdapter } from "../data/publicData.reads";
import { afterEditorResponse, EDITOR_WARM_START_SECONDS, sharedEditorRead, sharedPackedEditorRead } from "./editorReadCache";
import { assertDataWritesNotFrozen } from "../runtime/dataWriteFreeze";
import { kindInContext, resolveLocale } from "../../scripts/translation/locales.mjs";
import { termFinder } from "../../scripts/translation/term-match.mjs";
import { carriesRendering, glossaryUseOf, termApplies, type GlossaryUse, type MatchCase } from "../../scripts/translation/glossary-use.mjs";
import { findLeftoverLatin } from "../../scripts/translation/validate.mjs";
import { segmentHash } from "../../scripts/translation/segment-manifest.mjs";
import { readGlossaryRows, type TranslationGlossaryRow } from "./glossary";
import { loadTranslationContext, readTranslationRecord, segmentsOf, type TranslationRecordKind } from "./liveTranslation";
import { resolvePageNarratives } from "./narrativeIdentity";
import { decodeReviewReason } from "./reviewReason";
import { narrativeOverlayApplies, type ReviewSnapshot, type ReviewState } from "./reviewTypes";
import { mutateReviewEntries, readReviewEntries, TranslationReviewConflictError, TranslationReviewError } from "./reviewStore";
import {
  glossaryTermHref,
  narrativeSegmentHref,
  qaExceptionKey,
  type InboxException,
  type InboxItem,
  type InboxReason,
  type QaFindingKind,
} from "./reviewInboxTypes";
import { readTranslationRejections } from "./segmentStore";
import { coveragePagePath } from "./pageReview";
import { readLinkedInventory } from "./linkedInventory";
import { readSegmentTermIndex } from "./segmentCurrency";
import { readPublicArticleSlugs } from "./publicRecordCensus";

const READ_BATCH = 1000;
const LINK_READS = 2;
const RECORDS_PER_FINDING = 5;

type FindingRecord = { kind: TranslationRecordKind; slug: string };
export type QaFinding = {
  reason: Extract<InboxReason, "segment-rejected" | "glossary-disagreement" | "leftover-latin">;
  hash: string;
  source: string;
  target: string | null;
  term?: string;
  rendering?: string;
  revision: string;
  defects?: string[];
  attempts?: number;
  records: FindingRecord[];
  pages: number;
  hydrate?: true;
};

export function glossaryRenderingRevision(row: Pick<TranslationGlossaryRow, "reviewed_at" | "updated_at">): string {
  return String(row.reviewed_at ?? row.updated_at);
}
export function storedTargetRevision(target: string): string {
  return createHash("sha256").update(target, "utf8").digest("hex").slice(0, 16);
}
export function glossaryFindingRevision(glossaryRevision: string, target: string): string {
  return `${glossaryRevision}:${storedTargetRevision(target)}`;
}
type ScanGlossaryTerm = { term: string; target: string; kind: string; revision: string; variants?: readonly string[]; labelOnly?: boolean; matchCase?: MatchCase };

function scanUse(term: Pick<ScanGlossaryTerm, "variants" | "labelOnly" | "matchCase">): GlossaryUse | undefined {
  if (!term.variants?.length && !term.labelOnly && !term.matchCase) return undefined;
  return {
    ...(term.variants?.length ? { variants: term.variants } : {}),
    ...(term.labelOnly ? { labelOnly: true } : {}),
    ...(term.matchCase ? { matchCase: term.matchCase } : {}),
  };
}
type ShownTarget = { target: string; glossaryExceptions: readonly string[] };
export type ArticleCorrection = { targets: ShownTarget[]; machineShown: boolean };

export type ScanRecord = { kind: TranslationRecordKind; slug: string; units: ReadonlyArray<{ hash: string; source: string }> };

export function scanInboxFindings(input: {
  records: Iterable<ScanRecord>;
  latinNames: readonly string[];
  stored: ReadonlyMap<string, string>;
  rejections: ReadonlyMap<string, { source: string; defects: string[]; attempts: number; last_tried_at: number }>;
  glossary: readonly ScanGlossaryTerm[];
  chinese: boolean;
  locale?: string;
  corrections?: ReadonlyMap<string, ReadonlyMap<string, ArticleCorrection>>;
  matched?: (hash: string) => readonly string[] | undefined;
}): QaFinding[] {
  const { records, latinNames, stored, rejections, glossary, chinese, corrections, matched, locale = null } = input;
  const finder: (text: string) => ScanGlossaryTerm[] = termFinder(
    glossary,
    (entry: ScanGlossaryTerm) => entry.term,
    (entry: ScanGlossaryTerm) => ({ labelOnly: entry.labelOnly === true, matchCase: entry.matchCase, kind: entry.kind }),
  );
  const byTerm = new Map(glossary.map((term) => [term.term, term]));
  const order = new Map(glossary.map((term, index) => [term.term, index]));
  const termsIn = (hash: string, text: string): ScanGlossaryTerm[] => {
    const known = matched?.(hash);
    if (!known) return finder(text);
    return known.flatMap((term) => (byTerm.has(term) ? [byTerm.get(term)!] : [])).sort((a, b) => order.get(a.term)! - order.get(b.term)!);
  };
  const glossaryMap = Object.fromEntries(glossary.map(({ term, target }) => [term, target]));
  const glossaryUses = Object.fromEntries(glossary.flatMap((term) => {
    const use = scanUse(term);
    return use ? [[term.term, use] as const] : [];
  }));
  const findings = new Map<string, QaFinding>();
  const note = (key: string, record: FindingRecord, create: () => Omit<QaFinding, "records" | "pages">) => {
    const existing = findings.get(key);
    if (existing) {
      existing.pages += 1;
      if (existing.records.length < RECORDS_PER_FINDING) existing.records.push(record);
      return;
    }
    findings.set(key, { ...create(), records: [record], pages: 1 });
  };
  const mentioned = new Map<string, ScanGlossaryTerm[]>();
  const leftover = new Map<string, string[]>();
  for (const record of records) {
    const where = { kind: record.kind, slug: record.slug };
    const kinds = new Set([record.kind]);
    for (const unit of record.units) {
      const target = stored.get(unit.hash)?.trim() ? stored.get(unit.hash)! : null;
      const correction = record.kind === "article" ? corrections?.get(record.slug)?.get(unit.hash) : undefined;
      const machineShown = !correction || correction.machineShown;
      const rejection = rejections.get(unit.hash);
      if (rejection && !target && machineShown) {
        note(`rejected\u0000${unit.hash}`, where, () => ({
          reason: "segment-rejected", hash: unit.hash, source: unit.source, target: null,
          revision: String(rejection.last_tried_at), defects: rejection.defects, attempts: rejection.attempts,
        }));
      }
      const shown: (ShownTarget & { machine: boolean })[] = [
        ...(correction?.targets ?? []).map((human) => ({ ...human, machine: false })),
        ...(machineShown && target ? [{ target, glossaryExceptions: [], machine: true }] : []),
      ];
      for (const { target: text, glossaryExceptions, machine } of shown) {
        let terms = machine ? mentioned.get(unit.hash) : undefined;
        if (!terms) {
          terms = termsIn(unit.hash, unit.source).filter((term) => !carriesRendering(text, term.target, glossaryUses[term.term], { foldCase: true, locale }));
          if (machine) mentioned.set(unit.hash, terms);
        }
        for (const term of terms) {
          if (!kindInContext(term.kind, kinds) || glossaryExceptions.includes(term.term)) continue;
          note(`glossary\u0000${unit.hash}\u0000${term.term}\u0000${text}`, where, () => ({
            reason: "glossary-disagreement", hash: unit.hash, source: unit.source, target: text,
            term: term.term, rendering: term.target, revision: glossaryFindingRevision(term.revision, text),
          }));
        }
        if (!chinese) continue;
        const words = (machine ? leftover.get(unit.hash) : undefined) ?? findLeftoverLatin({ source: unit.source, target: text, glossary: glossaryMap, glossaryUses, latinNames });
        if (machine) leftover.set(unit.hash, words);
        if (words.length) {
          note(`latin\u0000${unit.hash}\u0000${text}`, where, () => ({
            reason: "leftover-latin", hash: unit.hash, source: unit.source, target: text,
            term: words.join(" "), revision: storedTargetRevision(text),
          }));
        }
      }
    }
  }
  return [...findings.values()];
}

function approvedTerms(rows: readonly TranslationGlossaryRow[]): ScanGlossaryTerm[] {
  return rows
    .filter((row) => row.status === "approved")
    .map((row) => {
      const use = glossaryUseOf(row);
      return {
        term: row.term, target: row.target, kind: row.kind, revision: glossaryRenderingRevision(row),
        ...(use?.variants ? { variants: use.variants } : {}),
        ...(use?.labelOnly ? { labelOnly: true } : {}),
        ...(use?.matchCase ? { matchCase: use.matchCase } : {}),
      };
    })
    .sort((a, b) => a.term.localeCompare(b.term));
}

function articleApprovals(entries: Awaited<ReturnType<typeof readReviewEntries>>): Map<string, Map<string, ReviewSnapshot>> {
  const bySlug = new Map<string, Map<string, ReviewSnapshot>>();
  for (const entry of entries) {
    if (!entry.approved) continue;
    let context: unknown;
    try { context = JSON.parse(entry.approved.context); } catch { continue; }
    const { kind, slug } = (context && typeof context === "object" ? context : {}) as { kind?: unknown; slug?: unknown };
    if (kind !== "article" || typeof slug !== "string") continue;
    let approvals = bySlug.get(slug);
    if (!approvals) { approvals = new Map(); bySlug.set(slug, approvals); }
    approvals.set(entry.sourceId, entry.approved);
  }
  return bySlug;
}

async function approvedWordingExceptions(locale: string, approved: ReadonlyMap<string, string>): Promise<Map<string, string[]>> {
  const ids = [...approved.keys()];
  const exceptions = new Map<string, string[]>();
  for (let start = 0; start < ids.length; start += READ_BATCH) {
    const rows = await getPostgresClient().sql<{ source_id: string; reason: string; after_state: ReviewState }>(
      `SELECT "source_id", "reason", "after_state" FROM "translationReviewHistory" WHERE "locale" = $1 AND "scope" = 'narrative' AND "action" = 'save' AND "source_id" = ANY($2::text[]) ORDER BY "revision" DESC`,
      [locale, ids.slice(start, start + READ_BATCH)],
    );
    for (const row of rows) {
      if (exceptions.has(row.source_id) || row.after_state?.draft?.target !== approved.get(row.source_id)) continue;
      exceptions.set(row.source_id, decodeReviewReason(row.reason).glossaryExceptions);
    }
  }
  return exceptions;
}

async function readArticleCorrections(reads: PublicDataReadAdapter, locale: string): Promise<{ corrections: Map<string, Map<string, ArticleCorrection>>; sources: Map<string, string> }> {
  const applied: { slug: string; hash: string; id: string; target: string }[] = [];
  const machineShown = new Set<string>();
  const sources = new Map<string, string>();
  for (const [slug, approvals] of articleApprovals(await readReviewEntries(locale, "narrative"))) {
    const record = await readTranslationRecord(reads, "article", slug);
    if (!record) continue;
    const segments = segmentsOf({ ...record, slug }, "article");
    for (const { segment, id, decision, approved } of resolvePageNarratives("article", segments, approvals)) {
      sources.set(segment.hash, segment.source);
      if (approved && narrativeOverlayApplies(decision)) applied.push({ slug, hash: segment.hash, id, target: approved.target });
      else machineShown.add(`${slug}\u0000${segment.hash}`);
    }
  }
  const exceptions = await approvedWordingExceptions(locale, new Map(applied.map(({ id, target }) => [id, target])));
  const corrections = new Map<string, Map<string, ArticleCorrection>>();
  for (const { slug, hash, id, target } of applied) {
    let bySlug = corrections.get(slug);
    if (!bySlug) { bySlug = new Map(); corrections.set(slug, bySlug); }
    let correction = bySlug.get(hash);
    if (!correction) { correction = { targets: [], machineShown: machineShown.has(`${slug}\u0000${hash}`) }; bySlug.set(hash, correction); }
    correction.targets.push({ target, glossaryExceptions: exceptions.get(id) ?? [] });
  }
  return { corrections, sources };
}

function compactFindings(findings: readonly QaFinding[], stored: ReadonlyMap<string, string>): QaFinding[] {
  return findings.map((finding) => {
    const machine = finding.reason === "segment-rejected" || (finding.target !== null && stored.get(finding.hash) === finding.target);
    return machine ? { ...finding, source: "", target: null, hydrate: true } : finding;
  });
}

async function scanFindings(reads: PublicDataReadAdapter, locale: string, glossary: ScanGlossaryTerm[], latinNames: readonly string[]): Promise<QaFinding[]> {
  const [linked, rejections, context, { corrections, sources }] = await Promise.all([
    readLinkedInventory(),
    readTranslationRejections(locale),
    loadTranslationContext(locale),
    readArticleCorrections(reads, locale),
  ]);
  const { matched, rows } = await readSegmentTermIndex(context);
  const stored = new Map<string, string>();
  const records: ScanRecord[] = [];
  for (const record of linked.records) {
    const units: { hash: string; source: string }[] = [];
    for (const hash of record.hashes) {
      const row = rows.get(hash);
      if (row) stored.set(hash, row.target);
      const source = row?.source ?? rejections.get(hash)?.source ?? sources.get(hash);
      if (source !== undefined) units.push({ hash, source });
    }
    records.push({ kind: record.kind, slug: record.slug, units });
  }
  const chinese = resolveLocale(locale).scriptGate === "simplified";
  const findings = scanInboxFindings({ records, latinNames, stored, rejections, glossary, chinese, locale, corrections, matched: (hash) => (stored.has(hash) ? matched.get(hash) : undefined) });
  return compactFindings(findings, stored);
}

export const FINDINGS_STATE_CTES = `"inboxRejections" AS (
       SELECT COUNT(*) || ':' || COALESCE(SUM(hashtextextended(j::text, 0)), 0) AS "v" FROM "translationRejections" j WHERE j."locale" = $1),
     "inboxRecordLinks" AS (
       SELECT COUNT(*) || ':' || COALESCE(SUM(hashtextextended("slug" || chr(31) || "hash", 0)), 0) AS "v" FROM "translationRecordSegments"),
     "inboxSegments" AS (
       SELECT
         COALESCE((SELECT string_agg("prompt_version" || '=' || "c"::text, ',' ORDER BY "prompt_version" COLLATE "C")
           FROM (SELECT "prompt_version", COUNT(*) AS "c" FROM "translationSegments" WHERE "locale" = $1 GROUP BY "prompt_version") p), '')
         || ':' || (SELECT COUNT(*) FROM "translationSegments" WHERE "locale" = $1 AND "segment_version" IS NULL)
         || ':' || COALESCE((SELECT MAX("id") FROM "translationSegmentHistory" WHERE "locale" = $1), 0) AS "v")`;
export const FINDINGS_STATE_COLUMNS = `concat_ws('|',
       (SELECT COUNT(*) || ':' || COALESCE(SUM(hashtextextended(g::text, 0)), 0) FROM "translationGlossary" g WHERE g."locale" = $1 AND g."status" = 'approved'),
       (SELECT "v" FROM "inboxRejections"),
       (SELECT "v" FROM "inboxRecordLinks"),
       (SELECT COUNT(*) || ':' || COALESCE(SUM("revision"), 0) || ':' || COALESCE(MAX("updated_at"), 0) FROM "translationReviewEntries" WHERE "locale" = $1 AND "scope" = 'narrative')
     ) AS "findings", (SELECT "v" FROM "inboxSegments") AS "segments"`;

export type FindingsState = { findings: string; segments: string };

async function readFindingsState(locale: string): Promise<FindingsState> {
  const [row] = await getPostgresClient().sql<FindingsState>(`WITH ${FINDINGS_STATE_CTES} SELECT ${FINDINGS_STATE_COLUMNS}`, [locale]);
  return { findings: row?.findings ?? "", segments: row?.segments ?? "" };
}

const FINDINGS_REFRESH_MS = 120_000;
const FINDINGS_SAFETY_MS = 60 * 60_000;
const REFRESH_RETRY_MS = 45_000;
const REFRESH_ABANDON_MS = 10 * 60_000;
const LOOKUP_MS = 10_000;
const POINTER_MINUTES = 5;

type FindingsInputs = { key: string; latinNames: string[]; segments: string };
export type InboxFindings = { key: string; scannedAt: number; segments: string; findings: QaFinding[] };
type ScanPointer = { key: string; segments: string; scannedAt: number };
type FindingsEntry = {
  value?: InboxFindings;
  loadedAt: number;
  lookedAt: number;
  pending?: { id: string; load: Promise<InboxFindings> };
  refreshing?: { at: number };
  again?: boolean;
  retryAt: number;
};
const findingsCache = new WeakMap<PublicDataReadAdapter, Map<string, FindingsEntry>>();
const publishedScans = new Map<string, ScanPointer>();

const scanId = ({ key, segments }: { key: string; segments: string }) => `${key}|${segments}`;
const isPublicReads = (reads: PublicDataReadAdapter) => reads === getPublicDataReadAdapter();
const pointerMinute = () => Math.floor(Date.now() / 60_000);

async function readFindingsInputs(reads: PublicDataReadAdapter, locale: string, state: FindingsState): Promise<FindingsInputs> {
  const latinNames = await readPublicArticleSlugs(reads);
  return { key: createHash("sha256").update(JSON.stringify([state.findings, latinNames])).digest("hex"), latinNames, segments: state.segments };
}

async function scanWithGlossary(reads: PublicDataReadAdapter, locale: string, latinNames: readonly string[]): Promise<QaFinding[]> {
  return scanFindings(reads, locale, approvedTerms(await readGlossaryRows(locale, { status: "approved" })), latinNames);
}

const sharedScan = sharedPackedEditorRead(
  async (locale: string, _key: string, segments: string, latinNames: string[]) => {
    const scannedAt = Date.now();
    return { scannedAt, segments, findings: await scanWithGlossary(getPublicDataReadAdapter(), locale, latinNames) };
  },
  ["dev-translation-inbox-findings-v4"],
  false,
);

const sharedLatestScan = sharedPackedEditorRead(
  async (locale: string, _minute: number): Promise<ScanPointer> => {
    const pointer = publishedScans.get(locale);
    if (!pointer) throw new Error(`No published inbox findings scan for ${locale}.`);
    return pointer;
  },
  ["dev-translation-inbox-findings-latest-v1"],
  false,
);

function findingsEntry(reads: PublicDataReadAdapter, locale: string): FindingsEntry {
  let byLocale = findingsCache.get(reads);
  if (!byLocale) { byLocale = new Map(); findingsCache.set(reads, byLocale); }
  let entry = byLocale.get(locale);
  if (!entry) { entry = { loadedAt: 0, lookedAt: 0, retryAt: 0 }; byLocale.set(locale, entry); }
  return entry;
}

function refreshDue(entry: FindingsEntry, segments: string | undefined): boolean {
  const now = Date.now();
  const value = entry.value;
  if (!value) return true;
  return now - entry.loadedAt >= FINDINGS_SAFETY_MS || (now - value.scannedAt >= FINDINGS_REFRESH_MS && segments !== undefined && segments !== value.segments);
}

async function loadFindings(reads: PublicDataReadAdapter, locale: string, { key, latinNames, segments }: FindingsInputs, direct: boolean): Promise<InboxFindings> {
  if (!direct && isPublicReads(reads)) return { key, ...(await sharedScan(locale, key, segments, latinNames)) };
  const scannedAt = Date.now();
  return { key, scannedAt, segments, findings: await scanWithGlossary(reads, locale, latinNames) };
}

function settleFindings(entry: FindingsEntry, reads: PublicDataReadAdapter, locale: string, inputs: FindingsInputs, direct = false): Promise<InboxFindings> {
  const id = scanId(inputs);
  if (entry.pending?.id !== id) {
    const load: Promise<InboxFindings> = loadFindings(reads, locale, inputs, direct)
      .then((value) => {
        const newer = entry.value?.key === value.key && entry.value.scannedAt > value.scannedAt;
        if (entry.pending?.load === load && !newer) {
          entry.value = value;
          entry.loadedAt = Date.now();
        }
        return value;
      })
      .finally(() => {
        if (entry.pending?.load === load) entry.pending = undefined;
      });
    entry.pending = { id, load };
  }
  return entry.pending!.load;
}

async function findStoredScan(locale: string, inputs: FindingsInputs, known?: InboxFindings): Promise<InboxFindings | undefined> {
  const exact = await sharedScan.peek(locale, inputs.key, inputs.segments, inputs.latinNames);
  if (exact) return { key: inputs.key, ...exact };
  const minute = pointerMinute();
  const pointers = await Promise.all(Array.from({ length: POINTER_MINUTES }, (_, back) => sharedLatestScan.peek(locale, minute - back)));
  const latest = pointers.find((pointer) => pointer !== undefined);
  if (!latest || latest.key !== inputs.key) return undefined;
  if (known?.key === latest.key && (latest.scannedAt <= known.scannedAt || latest.segments === known.segments)) return undefined;
  const stored = await sharedScan.peek(locale, latest.key, latest.segments, inputs.latinNames);
  return stored && { key: inputs.key, ...stored };
}

async function lookUpStoredScan(entry: FindingsEntry, locale: string, inputs: FindingsInputs): Promise<void> {
  entry.lookedAt = Date.now();
  const before = entry.value;
  const stored = await findStoredScan(locale, inputs, before);
  const known = entry.value;
  if (!stored) return;
  if (known !== before && known?.key !== inputs.key) return;
  if (known?.key === inputs.key && stored.scannedAt <= known.scannedAt) return;
  entry.value = stored;
  entry.loadedAt = stored.scannedAt;
}

function refreshFindings(entry: FindingsEntry, reads: PublicDataReadAdapter, locale: string): void {
  const now = Date.now();
  if (entry.refreshing && now - entry.refreshing.at < REFRESH_ABANDON_MS) {
    entry.again = true;
    return;
  }
  const refreshing = { at: now };
  entry.refreshing = refreshing;
  afterEditorResponse("Review inbox findings refresh", async () => {
    try {
      do {
        entry.again = false;
        await entry.pending?.load.catch(() => undefined);
        const inputs = await readFindingsInputs(reads, locale, await readFindingsState(locale));
        if (entry.value?.key === inputs.key && !refreshDue(entry, inputs.segments)) continue;
        if (isPublicReads(reads)) await lookUpStoredScan(entry, locale, inputs);
        const known = entry.value?.key === inputs.key;
        if (known && !refreshDue(entry, inputs.segments)) continue;
        await settleFindings(entry, reads, locale, inputs, known && entry.value!.segments === inputs.segments);
      } while (entry.again);
    } catch (error) {
      entry.retryAt = Date.now() + REFRESH_RETRY_MS;
      throw error;
    } finally {
      if (entry.refreshing === refreshing) entry.refreshing = undefined;
    }
  });
}

export function peekInboxFindings(reads: PublicDataReadAdapter, locale: string, segments?: string): InboxFindings | undefined {
  const entry = findingsEntry(reads, locale);
  if (entry.value && Date.now() >= entry.retryAt && refreshDue(entry, segments)) refreshFindings(entry, reads, locale);
  return entry.value;
}

export async function catchUpInboxFindings(reads: PublicDataReadAdapter, locale: string, state: FindingsState): Promise<InboxFindings | undefined> {
  const entry = findingsEntry(reads, locale);
  const known = entry.value;
  if (known && known.segments !== state.segments && isPublicReads(reads) && Date.now() - entry.lookedAt >= LOOKUP_MS) {
    entry.lookedAt = Date.now();
    const inputs = await readFindingsInputs(reads, locale, state);
    if (inputs.key === known.key) await lookUpStoredScan(entry, locale, inputs);
  }
  return peekInboxFindings(reads, locale, state.segments);
}

export async function getInboxFindings(reads: PublicDataReadAdapter, locale: string, state?: FindingsState): Promise<InboxFindings> {
  const entry = findingsEntry(reads, locale);
  const current = state ?? await readFindingsState(locale);
  const inputs = await readFindingsInputs(reads, locale, current);
  const known = entry.value;
  const exact = known !== undefined && scanId(known) === scanId(inputs);
  const throttled = known?.key === inputs.key && Date.now() - entry.lookedAt < LOOKUP_MS;
  if (!exact && !throttled && isPublicReads(reads)) await lookUpStoredScan(entry, locale, inputs);
  const value = entry.value?.key === inputs.key ? entry.value : await settleFindings(entry, reads, locale, inputs);
  peekInboxFindings(reads, locale, current.segments);
  return value;
}

export async function inboxFindingsKey(reads: PublicDataReadAdapter, locale: string, state: FindingsState): Promise<string> {
  return (await readFindingsInputs(reads, locale, state)).key;
}

export async function publishInboxFindings(locale: string, state: FindingsState): Promise<{ scanned: boolean }> {
  const reads = getPublicDataReadAdapter();
  const started = Date.now();
  const inputs = await readFindingsInputs(reads, locale, state);
  const value = await settleFindings(findingsEntry(reads, locale), reads, locale, inputs);
  publishedScans.set(locale, { key: value.key, segments: value.segments, scannedAt: value.scannedAt });
  return { scanned: value.scannedAt >= started };
}

export async function publishLatestInboxFindings(locale: string): Promise<void> {
  if (publishedScans.has(locale)) await sharedLatestScan(locale, pointerMinute());
}

export function warmInboxFindings(locale: string): void {
  const reads = getPublicDataReadAdapter();
  refreshFindings(findingsEntry(reads, locale), reads, locale);
}

export async function readQaExceptionKeys(locale: string): Promise<Set<string>> {
  return new Set((await readReviewEntries(locale, "qa-exception")).filter((entry) => entry.approved).map((entry) => entry.sourceId));
}

const KIND_LABEL: Record<TranslationRecordKind, string> = {
  article: "article", effect: "effect", report: "report", library: "library", replication: "replication", profile: "profile",
};
const articleOrigins = new WeakMap<InboxItem, { slug: string; hash: string }>();
type TextOrigin = { hash: string; machine: boolean; revision: string };
const textOrigins = new WeakMap<InboxItem, TextOrigin>();

function scannedTextRevision(finding: QaFinding): string {
  if (finding.reason !== "glossary-disagreement") return finding.revision;
  return finding.revision.slice(finding.revision.lastIndexOf(":") + 1);
}

function findingItem(locale: string, finding: QaFinding): InboxItem {
  const record = finding.records.find((candidate) => candidate.kind === "article") ?? finding.records[0];
  const more = finding.pages > 1 ? ` (and ${finding.pages - 1} more ${finding.pages === 2 ? "page" : "pages"})` : "";
  const where = `${KIND_LABEL[record.kind]} · ${record.slug}${more}`;
  const page = coveragePagePath(record.kind, record.slug);
  const exception = (kind: QaFindingKind): InboxException => ({ finding: kind, hash: finding.hash, term: finding.term!, revision: finding.revision });
  let item: InboxItem;
  switch (finding.reason) {
    case "segment-rejected": {
      const attempts = finding.attempts ?? 1;
      item = {
        scope: "segment", id: finding.hash, reason: finding.reason, english: finding.source, live: null,
        detail: `Rejected after ${attempts} ${attempts === 1 ? "try" : "tries"}: ${finding.defects?.join(", ") || "no defect recorded"}`,
        where, revision: finding.revision, href: page, accept: null,
      };
      break;
    }
    case "glossary-disagreement":
      item = {
        scope: "segment", id: `${finding.hash}:${finding.term}`, reason: finding.reason, english: finding.source, live: finding.target,
        detail: `Glossary: ${finding.term} → ${finding.rendering}`,
        where, revision: finding.revision, href: glossaryTermHref(locale, finding.term!), accept: null,
        exception: exception("glossary-disagreement"),
      };
      break;
    case "leftover-latin":
      item = {
        scope: "segment", id: `${finding.hash}:latin`, reason: finding.reason, english: finding.source, live: finding.target,
        detail: `English left in: ${finding.term!.split(" ").join(", ")}`,
        where, revision: finding.revision, href: page, accept: null,
        exception: exception("leftover-latin"),
      };
      break;
  }
  if (record.kind === "article") articleOrigins.set(item, { slug: record.slug, hash: finding.hash });
  if (finding.hydrate) textOrigins.set(item, { hash: finding.hash, machine: finding.reason !== "segment-rejected", revision: scannedTextRevision(finding) });
  return item;
}

export async function hydrateFindingTexts(locale: string, items: readonly InboxItem[]): Promise<InboxItem[]> {
  const pending = items.flatMap((item) => {
    const origin = textOrigins.get(item);
    return origin ? [{ item, ...origin }] : [];
  });
  if (!pending.length) return [...items];
  const rows = await getPostgresClient().sql<{ hash: string; source: string | null; target: string | null; rejected: string | null; tried: string | null }>(
    `SELECT h AS "hash", s."source", s."target", r."source" AS "rejected", r."last_tried_at"::text AS "tried"
       FROM UNNEST($2::text[]) AS h
       LEFT JOIN "translationSegments" s ON s."locale" = $1 AND s."hash" = h
       LEFT JOIN "translationRejections" r ON r."locale" = $1 AND r."hash" = h`,
    [locale, [...new Set(pending.map(({ hash }) => hash))]],
  );
  const byHash = new Map(rows.map((row) => [row.hash, row]));
  const outdated = new Set<InboxItem>();
  for (const { item, hash, machine, revision } of pending) {
    const row = byHash.get(hash);
    const current = machine
      ? typeof row?.target === "string" && storedTargetRevision(row.target) === revision
      : row?.rejected != null && row.tried === revision && !row.target?.trim();
    if (!current) {
      outdated.add(item);
      continue;
    }
    item.english = row?.source ?? row?.rejected ?? "";
    item.live = machine ? row?.target ?? null : null;
  }
  return items.filter((item) => !outdated.has(item));
}

export function qaFindingItems(locale: string, findings: readonly QaFinding[], exceptions: ReadonlySet<string>): InboxItem[] {
  return findings
    .map((finding) => findingItem(locale, finding))
    .filter((item) => !item.exception || !exceptions.has(qaExceptionKey(item.exception)));
}

type ArticleSegments = ReturnType<typeof segmentsOf> | null;
type CachedArticleSegments = { version: string; at: number; segments: ArticleSegments };
const ARTICLE_SEGMENTS_REFRESH_SECONDS = 300;
const articleSegmentCache = new WeakMap<PublicDataReadAdapter, Map<string, CachedArticleSegments>>();

async function readArticleVersions(slugs: readonly string[]): Promise<Map<string, string>> {
  const rows = await getPostgresClient().sql<{ slug: string; version: string }>(
    `SELECT s."slug", string_agg(md5(s::text), ',' ORDER BY s."_id") AS "version"
       FROM "substanceIndex" s WHERE s."slug" = ANY($1::text[]) GROUP BY s."slug"`,
    [slugs],
  );
  const versions = new Map(slugs.map((slug) => [slug, ""]));
  for (const row of rows) versions.set(row.slug, row.version);
  return versions;
}

async function readArticleSegmentsOf(reads: PublicDataReadAdapter, slug: string): Promise<ArticleSegments> {
  const record = await readTranslationRecord(reads, "article", slug);
  return record ? segmentsOf({ ...record, slug }, "article") : null;
}

const sharedArticleSegments = sharedEditorRead(
  async (slug: string, _version: string) => readArticleSegmentsOf(getPublicDataReadAdapter(), slug),
  ["dev-translation-inbox-article-segments-v1"],
  EDITOR_WARM_START_SECONDS,
);

async function readArticleSegments(reads: PublicDataReadAdapter, slugs: readonly string[]): Promise<Map<string, ArticleSegments>> {
  const bySlug = new Map<string, ArticleSegments>();
  if (!slugs.length) return bySlug;
  let cache = articleSegmentCache.get(reads);
  if (!cache) { cache = new Map(); articleSegmentCache.set(reads, cache); }
  const known = cache;
  const versioned = reads === getPublicDataReadAdapter();
  const versions = versioned ? await readArticleVersions(slugs) : new Map<string, string>();
  const read = (slug: string) => (versioned ? sharedArticleSegments(slug, versions.get(slug)!) : readArticleSegmentsOf(reads, slug));
  const now = Date.now();
  const stale: string[] = [];
  const missing = slugs.filter((slug) => {
    const cached = known.get(slug);
    if (!cached || cached.version !== versions.get(slug)) return true;
    if (now - cached.at >= ARTICLE_SEGMENTS_REFRESH_SECONDS * 1000) {
      cached.at = now;
      stale.push(slug);
    }
    bySlug.set(slug, cached.segments);
    return false;
  });
  if (stale.length) {
    afterEditorResponse("Review inbox article segments refresh", async () => {
      for (const slug of stale) {
        const version = versions.get(slug)!;
        const segments = await readArticleSegmentsOf(reads, slug);
        if (known.get(slug)?.version === version) known.set(slug, { version, at: Date.now(), segments });
      }
    });
  }
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(LINK_READS, missing.length) }, async () => {
    while (cursor < missing.length) {
      const slug = missing[cursor++];
      const segments = await read(slug);
      bySlug.set(slug, segments);
      const version = versions.get(slug);
      if (version !== undefined) known.set(slug, { version, at: now, segments });
    }
  }));
  return bySlug;
}

export async function resolveFindingLinks(reads: PublicDataReadAdapter, locale: string, items: readonly InboxItem[]): Promise<void> {
  const slugs = [...new Set(items.flatMap((item) => {
    const origin = articleOrigins.get(item);
    return origin ? [origin.slug] : [];
  }))];
  const bySlug = await readArticleSegments(reads, slugs);
  let approvals: Promise<Map<string, ReviewSnapshot>> | null = null;
  for (const item of items) {
    const origin = articleOrigins.get(item);
    if (!origin) continue;
    const all = bySlug.get(origin.slug) ?? null;
    const segment = all?.find((candidate) => candidate.hash === origin.hash);
    if (!all || !segment) continue;
    approvals ??= readReviewEntries(locale, "narrative").then((entries) => new Map(entries.flatMap((entry) => (entry.approved ? [[entry.sourceId, entry.approved] as const] : []))));
    item.href = narrativeSegmentHref(locale, origin.slug, resolvePageNarratives("article", all, await approvals)[all.indexOf(segment)].id);
    item.where = `${item.where} · ${segment.path}`;
  }
}

export type ReaderSuggestionRow = {
  id: string;
  locale: string;
  term: string;
  target: string;
  details: string;
  alternative: string;
  status: string;
  created_at: string;
};
export function readerSuggestionItems(locale: string, rows: readonly ReaderSuggestionRow[]): InboxItem[] {
  return rows
    .filter((row) => row.locale === locale && (row.status === "new" || row.status === "reviewing"))
    .map((row) => ({
      scope: "feedback",
      id: row.id,
      reason: "reader-suggestion",
      english: row.term,
      live: row.target || null,
      ...(row.alternative.trim() ? { suggestion: row.alternative.trim() } : {}),
      ...(row.details.trim() ? { detail: `Reader: ${row.details.trim()}` } : {}),
      where: `Public glossary · ${row.created_at.slice(0, 10)}`,
      revision: row.status,
      href: glossaryTermHref(locale, row.term),
      accept: { kind: "feedback-resolve", id: row.id },
    }));
}

export async function recordQaException(locale: string, exception: InboxException, actor: string): Promise<void> {
  assertDataWritesNotFrozen("recordQaException");
  const [machine] = await getPostgresClient().sql<{ source: string; target: string }>(
    'SELECT "source", "target" FROM "translationSegments" WHERE "locale" = $1 AND "hash" = $2',
    [locale, exception.hash],
  );
  const shown = [
    ...(machine?.target.trim() ? [machine] : []),
    ...(await readReviewEntries(locale, "narrative")).flatMap((entry) => (entry.approved?.target.trim() && segmentHash(entry.approved.source) === exception.hash ? [entry.approved] : [])),
  ];
  if (!shown.length) throw new TranslationReviewError("This translation is no longer stored. Reload the inbox.", 409, "QA_FINDING_GONE");
  const digest = exception.finding === "glossary-disagreement" ? exception.revision.slice(exception.revision.lastIndexOf(":") + 1) : exception.revision;
  const row = shown.find((candidate) => storedTargetRevision(candidate.target) === digest);
  if (!row) throw new TranslationReviewConflictError();
  let context: Record<string, string>;
  if (exception.finding === "glossary-disagreement") {
    const term = (await readGlossaryRows(locale, { status: "approved" })).find((candidate) => candidate.term === exception.term);
    if (!term || glossaryFindingRevision(glossaryRenderingRevision(term), row.target) !== exception.revision) throw new TranslationReviewConflictError();
    const use = glossaryUseOf(term);
    if (!termApplies(row.source, term.term, use, term.kind) || carriesRendering(row.target, term.target, use, { foldCase: true, locale }))
      throw new TranslationReviewError("This translation no longer disagrees with the glossary. Reload the inbox.", 409, "QA_FINDING_GONE");
    context = { finding: exception.finding, hash: exception.hash, term: term.term, rendering: term.target, glossaryRevision: glossaryRenderingRevision(term), targetRevision: digest };
  } else {
    context = { finding: exception.finding, hash: exception.hash, words: exception.term, targetRevision: exception.revision };
  }
  const base = {
    locale, scope: "qa-exception" as const, sourceId: qaExceptionKey(exception), source: row.source,
    context: JSON.stringify(context), actor, reason: "Fine here",
  };
  try {
    await mutateReviewEntries([
      { ...base, action: "save", expectedRevision: 0, target: row.target },
      { ...base, action: "approve", expectedRevision: 1 },
    ]);
  } catch (error) {
    if (error instanceof TranslationReviewConflictError && (await readQaExceptionKeys(locale)).has(base.sourceId)) return;
    throw error;
  }
}
