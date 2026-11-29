import "server-only";
import { createHash } from "node:crypto";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { assertDataWritesNotFrozen } from "../runtime/dataWriteFreeze";
import { kindInContext, resolveLocale } from "../../scripts/translation/locales.mjs";
import { termFinder } from "../../scripts/translation/term-match.mjs";
import { carriesRendering, glossaryUseOf, termApplies, type GlossaryUse, type MatchCase } from "../../scripts/translation/glossary-use.mjs";
import { findLeftoverLatin } from "../../scripts/translation/validate.mjs";
import { segmentHash } from "../../scripts/translation/segment-manifest.mjs";
import { readGlossaryRows, type TranslationGlossaryRow } from "./glossary";
import { readTranslationRecord, segmentsOf, type TranslationRecordKind } from "./liveTranslation";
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
import { readTranslationCoverageRows, readTranslationRejections } from "./segmentStore";
import { coveragePagePath, getCoverageInventory, type CoverageInventory } from "./translationCoverage";

const FINDINGS_TTL_MS = 5 * 60_000;
const READ_BATCH = 1000;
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

export function scanInboxFindings(input: {
  inventory: CoverageInventory;
  stored: ReadonlyMap<string, string>;
  rejections: ReadonlyMap<string, { source: string; defects: string[]; attempts: number; last_tried_at: number }>;
  glossary: readonly ScanGlossaryTerm[];
  chinese: boolean;
  corrections?: ReadonlyMap<string, ReadonlyMap<string, ArticleCorrection>>;
}): QaFinding[] {
  const { inventory, stored, rejections, glossary, chinese, corrections } = input;
  const termsIn: (text: string) => ScanGlossaryTerm[] = termFinder(
    glossary,
    (entry: ScanGlossaryTerm) => entry.term,
    (entry: ScanGlossaryTerm) => ({ labelOnly: entry.labelOnly === true, matchCase: entry.matchCase, kind: entry.kind }),
  );
  const glossaryMap = Object.fromEntries(glossary.map(({ term, target }) => [term, target]));
  const glossaryUses = Object.fromEntries(glossary.flatMap((term) => {
    const use = scanUse(term);
    return use ? [[term.term, use] as const] : [];
  }));
  const latinNames = inventory.records.filter((record) => record.kind === "article").map((record) => record.slug);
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
  for (const record of inventory.records) {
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
          terms = termsIn(unit.source).filter((term) => !carriesRendering(text, term.target, glossaryUses[term.term], { foldCase: true }));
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

type FindingsScan = { generatedAt: number; glossaryKey: string; findings: QaFinding[] };
const scanCache = new WeakMap<PublicDataReadAdapter, Map<string, { value?: FindingsScan; pending?: Promise<FindingsScan> }>>();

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

async function readArticleCorrections(reads: PublicDataReadAdapter, locale: string): Promise<Map<string, Map<string, ArticleCorrection>>> {
  const applied: { slug: string; hash: string; id: string; target: string }[] = [];
  const machineShown = new Set<string>();
  for (const [slug, approvals] of articleApprovals(await readReviewEntries(locale, "narrative"))) {
    const record = await readTranslationRecord(reads, "article", slug);
    if (!record) continue;
    const segments = segmentsOf({ ...record, slug }, "article");
    for (const { segment, id, decision, approved } of resolvePageNarratives("article", segments, approvals)) {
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
  return corrections;
}

async function buildFindingsScan(reads: PublicDataReadAdapter, locale: string, glossary: ScanGlossaryTerm[], glossaryKey: string): Promise<FindingsScan> {
  const inventory = await getCoverageInventory(reads);
  const hashes = [...new Set(inventory.records.flatMap((record) => record.units.map((unit) => unit.hash)))];
  const stored = new Map<string, string>();
  const rejections = new Map<string, { source: string; defects: string[]; attempts: number; last_tried_at: number }>();
  for (let start = 0; start < hashes.length; start += READ_BATCH) {
    const batch = hashes.slice(start, start + READ_BATCH);
    const [rows, rejected] = await Promise.all([readTranslationCoverageRows(locale, batch), readTranslationRejections(locale, batch)]);
    for (const row of rows) stored.set(row.hash, row.target);
    for (const [hash, row] of rejected) rejections.set(hash, row);
  }
  const chinese = resolveLocale(locale).scriptGate === "simplified";
  const corrections = await readArticleCorrections(reads, locale);
  return { generatedAt: Date.now(), glossaryKey, findings: scanInboxFindings({ inventory, stored, rejections, glossary, chinese, corrections }) };
}

export async function getInboxFindings(reads: PublicDataReadAdapter, locale: string): Promise<QaFinding[]> {
  const glossary = approvedTerms(await readGlossaryRows(locale, { status: "approved" }));
  const glossaryKey = createHash("sha256").update(JSON.stringify(glossary)).digest("hex");
  let byLocale = scanCache.get(reads);
  if (!byLocale) { byLocale = new Map(); scanCache.set(reads, byLocale); }
  let entry = byLocale.get(locale);
  if (!entry) { entry = {}; byLocale.set(locale, entry); }
  const cached = entry.value;
  if (cached && cached.glossaryKey === glossaryKey && Date.now() - cached.generatedAt < FINDINGS_TTL_MS) return cached.findings;
  if (!entry.pending) {
    const current = entry;
    current.pending = buildFindingsScan(reads, locale, glossary, glossaryKey)
      .then((value) => { current.value = value; return value; })
      .finally(() => { current.pending = undefined; });
  }
  const scan = await entry.pending!;
  return scan.glossaryKey === glossaryKey ? scan.findings : (await buildFindingsScan(reads, locale, glossary, glossaryKey)).findings;
}

export async function readQaExceptionKeys(locale: string): Promise<Set<string>> {
  return new Set((await readReviewEntries(locale, "qa-exception")).filter((entry) => entry.approved).map((entry) => entry.sourceId));
}

const KIND_LABEL: Record<TranslationRecordKind, string> = {
  article: "article", effect: "effect", report: "report", library: "library", replication: "replication", profile: "profile",
};
const articleOrigins = new WeakMap<InboxItem, { slug: string; hash: string }>();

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
  return item;
}

export function qaFindingItems(locale: string, findings: readonly QaFinding[], exceptions: ReadonlySet<string>): InboxItem[] {
  return findings
    .map((finding) => findingItem(locale, finding))
    .filter((item) => !item.exception || !exceptions.has(qaExceptionKey(item.exception)));
}

export async function resolveFindingLinks(reads: PublicDataReadAdapter, locale: string, items: readonly InboxItem[]): Promise<void> {
  const bySlug = new Map<string, Promise<ReturnType<typeof segmentsOf> | null>>();
  let approvals: Promise<Map<string, ReviewSnapshot>> | null = null;
  for (const item of items) {
    const origin = articleOrigins.get(item);
    if (!origin) continue;
    let segments = bySlug.get(origin.slug);
    if (!segments) {
      segments = readTranslationRecord(reads, "article", origin.slug).then((record) => (record ? segmentsOf({ ...record, slug: origin.slug }, "article") : null));
      bySlug.set(origin.slug, segments);
    }
    const all = await segments;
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
    if (!termApplies(row.source, term.term, use) || carriesRendering(row.target, term.target, use, { foldCase: true }))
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
