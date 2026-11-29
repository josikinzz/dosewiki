import "server-only";
import { createHash } from "node:crypto";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { assertDataWritesNotFrozen } from "../runtime/dataWriteFreeze";
import { loadTranslationContext, readTranslationRecord, segmentsOf, type TranslationContext, type TranslationRecordKind } from "./liveTranslation";
import { narrativeContext, narrativeOverlayDecision, narrativeSourceVersion, resolvePageNarratives } from "./narrativeIdentity";
import { readSegmentGlossaryTerms, readTranslationCoverageRows } from "./segmentStore";
import { getTranslationHashUsages } from "./translationCoverage";
import { approveShownInTransaction, mutateReviewEntry, mutateReviewEntryInTransaction, readReviewEntries, readReviewHistory, TranslationReviewConflictError, TranslationReviewError, type ReviewMutationOptions, type ReviewTransaction } from "./reviewStore";
import { narrativeOverlayApplies, type NarrativeOverlayDecision, type NarrativeRowStatus, type ReviewAction, type ReviewEntry, type ReviewMutation, type ReviewSnapshot } from "./reviewTypes";
import type { ReviewReason } from "./reviewReason";
import { assertCorrectionKeepsGlossary, glossaryMentionsFor, readGlossaryMentionIndex } from "./glossaryConflictCheck";
import { approvedTermsFor, movedTerms, recordedTerms, type TermMove } from "./approvedTerms";
import { mutatePageLockInTransaction, readPageLock, readPageReviewHistory, type PageLock, type PageReviewHistoryEntry } from "./pageReviewStore";
import { recordApprovalChangeInTransaction } from "./approvalChanges";
import { enqueuePublications } from "../postgres/publicationOutboxStore";
import type { PublicationTarget } from "../next/publicationWire";
import type { SqlClient } from "../postgres/documentStore";
import { resolveLocale } from "../../scripts/translation/locales.mjs";
import { validateSegment, BLOCKING_DEFECTS } from "../../scripts/translation/validate.mjs";
import type { Segment } from "../../scripts/translation/segment-manifest.mjs";

async function sourceRecord(reads: PublicDataReadAdapter, kind: TranslationRecordKind, slug: string) {
    const record = await readTranslationRecord(reads, kind, slug);
    if (!record)
        throw new TranslationReviewError("No public source record exists at this location.", 404);
    const canonicalSlug = "slug" in record && typeof record.slug === "string" ? record.slug : slug;
    const segments = segmentsOf({ ...record, slug: canonicalSlug }, kind);
    return { segments, slug: canonicalSlug, sourceVersion: narrativeSourceVersion(segments) };
}

function rowStatus(decision: NarrativeOverlayDecision | null, draft: NarrativeOverlayDecision | null, hasDraft: boolean, moved: readonly TermMove[]): NarrativeRowStatus {
    if (draft === "stale") return "stale";
    if (hasDraft) return "draft";
    if (decision === "stale") return "stale";
    if (decision === "apply-recheck") return "recheck";
    if (decision === "apply") return moved.length > 0 ? "terms" : "approved";
    return "unreviewed";
}

type ReviewRowPlan = {
    id: string;
    segment: Segment;
    context: string;
    revision: number;
    draft: ReviewSnapshot | null;
    approved: ReviewSnapshot | null;
    overlay: NarrativeOverlayDecision | null;
    status: NarrativeRowStatus;
    machine: Awaited<ReturnType<typeof readTranslationCoverageRows>>[number] | null;
    shown: string | null;
    moved: TermMove[];
    matched: [string, string, string][];
};

function approvedEntries(entries: Iterable<Pick<ReviewEntry, "sourceId" | "approved">>): Map<string, ReviewSnapshot> {
    const approved = new Map<string, ReviewSnapshot>();
    for (const e of entries) if (e.approved && typeof e.approved === "object") approved.set(e.sourceId, e.approved);
    return approved;
}

async function planRows(locale: string, kind: TranslationRecordKind, segments: readonly Segment[], context: TranslationContext): Promise<ReviewRowPlan[]> {
    const all = await readReviewEntries(locale, "narrative");
    const entries = new Map(all.map((e) => [e.sourceId, e]));
    const hashes = [...new Set(segments.map((s) => s.hash))];
    const [machineRows, machineTerms] = await Promise.all([readTranslationCoverageRows(locale, hashes), readSegmentGlossaryTerms(locale, hashes)]);
    const machine = new Map(machineRows.map((s) => [s.hash, s]));
    return resolvePageNarratives(kind, segments, approvedEntries(all)).map(({ segment: s, id, decision, approved }) => {
        const e = entries.get(id);
        const overlay = decision;
        const draftDecision = e?.draft ? narrativeOverlayDecision(kind, segments, s, e.draft) : null;
        const moved = approved && overlay !== "stale" ? movedTerms(recordedTerms(approved.terms, machineTerms.get(s.hash)), context, s.source) : [];
        const row = machine.get(s.hash) ?? null;
        const shown = approved && narrativeOverlayApplies(overlay) ? approved.target : row?.target?.trim() ? row.target : null;
        const matched = Object.entries(approvedTermsFor(context, s.source)).map(([term, { digest, target }]): [string, string, string] => [term, digest, target]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        return {
            id, segment: s, context: narrativeContext(kind, s, segments), revision: e?.revision ?? 0, draft: e?.draft ?? null, approved,
            overlay, status: rowStatus(overlay, draftDecision, Boolean(e?.draft), moved), machine: row, shown, moved, matched,
        };
    });
}

function segmentForRow(kind: TranslationRecordKind, segments: readonly Segment[], id: string, approved: Iterable<Pick<ReviewEntry, "sourceId" | "approved">>): Segment | null {
    return resolvePageNarratives(kind, segments, approvedEntries(approved)).find((row) => row.id === id)?.segment ?? null;
}

async function approvedInTransaction(tx: ReviewTransaction, locale: string): Promise<Pick<ReviewEntry, "sourceId" | "approved">[]> {
    const rows = await tx.query('SELECT "source_id", "approved" FROM "translationReviewEntries" WHERE "locale" = $1 AND "scope" = \'narrative\' AND "approved" IS NOT NULL', [locale]);
    return (rows.rows as { source_id: string; approved: ReviewSnapshot | null }[]).map((row) => ({ sourceId: row.source_id, approved: row.approved }));
}

export function pageVersionOf(rows: readonly Pick<ReviewRowPlan, "id" | "revision" | "shown" | "segment" | "matched">[]): string {
    return createHash("sha256").update(JSON.stringify(rows.map((r) => [r.id, r.revision, r.segment.source, r.shown, r.matched]))).digest("hex");
}

export type PageReviewPacket = {
    lock: PageLock;
    history: PageReviewHistoryEntry[];
    version: string;
    blockers: { untranslated: number };
};

export async function readNarrativeReview(reads: PublicDataReadAdapter, locale: string, kind: TranslationRecordKind, slug: string) {
    resolveLocale(locale);
    const { segments, sourceVersion, slug: canonicalSlug } = await sourceRecord(reads, kind, slug);
    const context = await loadTranslationContext(locale);
    const [plans, usages, glossary, lock, pageHistory] = await Promise.all([
        planRows(locale, kind, segments, context),
        getTranslationHashUsages(reads, [...new Set(segments.map((s) => s.hash))].slice(0, 200), 50),
        readGlossaryMentionIndex(locale),
        readPageLock(locale, kind, canonicalSlug),
        readPageReviewHistory(locale, kind, canonicalSlug),
    ]);
    const rows = plans.map((p) => ({
        id: p.id, hash: p.segment.hash, field: p.segment.path, source: p.segment.source, context: p.context, safety: p.segment.contextClass === "safety", markup: p.segment.markup,
        machine: p.machine, revision: p.revision, draft: p.draft, approved: p.approved, overlay: p.overlay, status: p.status,
        shown: p.shown, terms: p.moved, usages: usages[p.segment.hash] ?? null, glossary: glossaryMentionsFor(p.segment.source, glossary),
    }));
    const tally = { humanApproved: rows.filter((r) => r.overlay === "apply").length, total: rows.length };
    const page: PageReviewPacket = {
        lock, history: pageHistory, version: pageVersionOf(plans),
        blockers: { untranslated: plans.filter((p) => p.shown === null).length },
    };
    return { locale, kind, slug: canonicalSlug, sourceVersion, rows, tally, page };
}

export type ReviewRowState = {
    id: string;
    field: string;
    source: string;
    shown: string | null;
    revision: number;
    safety: boolean;
    markup: boolean;
    status: NarrativeRowStatus;
};

export async function readReviewRows(reads: PublicDataReadAdapter, locale: string, kind: TranslationRecordKind, slug: string, context?: TranslationContext): Promise<{ slug: string; sourceVersion: string; rows: ReviewRowState[] }> {
    const code = resolveLocale(locale).code;
    const current = await sourceRecord(reads, kind, slug);
    const plans = await planRows(code, kind, current.segments, context ?? await loadTranslationContext(code));
    return {
        slug: current.slug,
        sourceVersion: current.sourceVersion,
        rows: plans.map((p) => ({ id: p.id, field: p.segment.path, source: p.segment.source, shown: p.shown, revision: p.revision, safety: p.segment.contextClass === "safety", markup: p.segment.markup, status: p.status })),
    };
}

export type NarrativeMutation = {
    locale: string;
    kind: TranslationRecordKind;
    slug: string;
    id: string;
    sourceVersion: string;
    expectedRevision: number;
    action: ReviewAction;
    target?: string;
    restoreRevision?: number;
    actor: string;
    reason: ReviewReason | string;
    glossaryExceptions?: string[];
};
export type ReviewPublication = { publications?: (canonicalSlug: string) => readonly PublicationTarget[] };
async function schedulePublication(tx: SqlClient, targets: readonly PublicationTarget[]) {
    if (targets.length > 0)
        await enqueuePublications(tx, targets.map((target) => ({ target })), { now: Date.now(), origin: "translation" });
}
export async function writeNarrativeReview(reads: PublicDataReadAdapter, input: NarrativeMutation, publish: ReviewPublication = {}) {
    const plan = await planNarrativeReview(reads, input);
    const targets = input.action === "approve" ? publish.publications?.(plan.slug) ?? [] : [];
    if (targets.length === 0)
        return mutateReviewEntry(plan.mutation, plan.options);
    return getPostgresClient().sqlTransaction(async (tx) => {
        const entry = await mutateReviewEntryInTransaction(tx, plan.mutation, plan.options);
        await schedulePublication(tx, targets);
        return entry;
    });
}
export async function planNarrativeReview(reads: PublicDataReadAdapter, input: NarrativeMutation): Promise<{ mutation: ReviewMutation; options: ReviewMutationOptions; slug: string }> {
    const locale = resolveLocale(input.locale);
    const current = await sourceRecord(reads, input.kind, input.slug);
    if (current.sourceVersion !== input.sourceVersion)
        throw new TranslationReviewError("Source context changed. Reload before reviewing.", 409);
    const segment = segmentForRow(input.kind, current.segments, input.id, await readReviewEntries(locale.code, "narrative"));
    if (!segment)
        throw new TranslationReviewError("This source segment no longer exists.", 409);
    const glossaryExceptions = input.action === "save" && typeof input.target === "string"
        ? await assertCorrectionKeepsGlossary(input.locale, segment.source, input.target, input.glossaryExceptions)
        : [];
    const termContext = input.action === "approve" ? await loadTranslationContext(locale.code) : null;
    const glossaryIndex = input.action === "approve" ? await readGlossaryMentionIndex(locale.code) : null;
    const mutation: ReviewMutation = { ...input, glossaryExceptions, scope: "narrative", sourceId: input.id, source: segment.source, context: narrativeContext(input.kind, segment, current.segments) };
    return { mutation, slug: current.slug, options: {
        beforeTransition: async (tx, entry) => {
            const fresh = await sourceRecord(reads, input.kind, input.slug);
            if (fresh.sourceVersion !== input.sourceVersion)
                throw new TranslationReviewError("Source context changed. Reload before reviewing.", 409);
            if (segmentForRow(input.kind, fresh.segments, input.id, await approvedInTransaction(tx, locale.code))?.path !== segment.path)
                throw new TranslationReviewError("This paragraph's review record changed. Reload before reviewing.", 409);
            if (glossaryIndex && entry.draft) {
                await recordApprovalChangeInTransaction(tx, {
                    locale: locale.code, kind: input.kind, slug: current.slug, sourceId: input.id, field: segment.path, english: segment.source,
                    earlier: entry.approved, nextTarget: entry.draft.target, actor: input.actor, revision: entry.revision + 1, glossary: glossaryIndex,
                });
            }
        },
        onApprove: async (_tx, snapshot) => {
            const defects = validateSegment({ source: snapshot.source, target: snapshot.target, locale, markup: segment.markup }).defects.filter(code => BLOCKING_DEFECTS.includes(code));
            if (defects.length)
                throw new TranslationReviewError(`Translation validation failed: ${defects.join(", ")}.`);
        },
        completeApproved: termContext ? (snapshot) => ({ ...snapshot, terms: approvedTermsFor(termContext, snapshot.source) }) : undefined,
    } };
}
export async function narrativeHistory(locale: string, id: string) { resolveLocale(locale); return readReviewHistory(locale, "narrative", id); }

export type PageApproval = {
    locale: string;
    kind: TranslationRecordKind;
    slug: string;
    sourceVersion: string;
    pageVersion: string;
    expectedPageRevision: number;
    actor: string;
    reason: ReviewReason | string;
};

export type PageUnlock = Omit<PageApproval, "sourceVersion" | "pageVersion">;

export class PageApprovalBlockedError extends TranslationReviewError {
    constructor(message: string) { super(message, 409, "PAGE_APPROVAL_BLOCKED"); }
}

function plural(n: number, one: string, many: string): string {
    return `${n} ${n === 1 ? one : many}`;
}

export async function approveAndLockPage(reads: PublicDataReadAdapter, input: PageApproval, publish: ReviewPublication = {}): Promise<{ approved: number; lock: PageLock }> {
    assertDataWritesNotFrozen("approveAndLockPage");
    const locale = resolveLocale(input.locale);
    const current = await sourceRecord(reads, input.kind, input.slug);
    if (current.sourceVersion !== input.sourceVersion)
        throw new TranslationReviewConflictError();
    const context = await loadTranslationContext(locale.code);
    const plans = await planRows(locale.code, input.kind, current.segments, context);
    if (pageVersionOf(plans) !== input.pageVersion)
        throw new TranslationReviewConflictError();
    const untranslated = plans.filter((p) => p.shown === null);
    if (untranslated.length)
        throw new PageApprovalBlockedError(`${plural(untranslated.length, "paragraph has", "paragraphs have")} no translation yet. Translate or correct ${untranslated.length === 1 ? "it" : "them"} before approving the page.`);
    const due = plans.filter((p) => p.overlay !== "apply" || p.moved.length > 0 || !p.approved?.terms);
    const invalid = due.filter((p) => validateSegment({ source: p.segment.source, target: p.shown!, locale, markup: p.segment.markup }).defects.some((code) => BLOCKING_DEFECTS.includes(code)));
    if (invalid.length)
        throw new PageApprovalBlockedError(`${plural(invalid.length, "paragraph fails", "paragraphs fail")} the translation checks: ${invalid.slice(0, 5).map((p) => p.segment.path).join(", ")}. Correct ${invalid.length === 1 ? "it" : "them"} before approving the page.`);
    const glossaryIndex = due.some((p) => p.approved && p.approved.target.trim() !== p.shown!.trim()) ? await readGlossaryMentionIndex(locale.code) : [];
    const lock = await getPostgresClient().sqlTransaction(async (tx) => {
        if ((await sourceRecord(reads, input.kind, input.slug)).sourceVersion !== input.sourceVersion)
            throw new TranslationReviewConflictError();
        for (const p of due) {
            await recordApprovalChangeInTransaction(tx, {
                locale: locale.code, kind: input.kind, slug: current.slug, sourceId: p.id, field: p.segment.path, english: p.segment.source,
                earlier: p.approved, nextTarget: p.shown!, actor: input.actor, revision: p.revision + 1, glossary: glossaryIndex,
            });
            await approveShownInTransaction(tx, {
                locale: locale.code, scope: "narrative", sourceId: p.id, expectedRevision: p.revision, actor: input.actor, reason: input.reason,
                snapshot: { source: p.segment.source, context: p.context, target: p.shown!, terms: approvedTermsFor(context, p.segment.source) },
            });
        }
        const locked = await mutatePageLockInTransaction(tx, {
            locale: locale.code, kind: input.kind, slug: current.slug, expectedRevision: input.expectedPageRevision, action: "lock",
            actor: input.actor, reason: input.reason, detail: { approved: due.length, paragraphs: plans.length },
        });
        if (due.length > 0)
            await schedulePublication(tx, publish.publications?.(current.slug) ?? []);
        return locked;
    });
    return { approved: due.length, lock };
}

export async function unlockPage(reads: PublicDataReadAdapter, input: PageUnlock): Promise<PageLock> {
    assertDataWritesNotFrozen("unlockPage");
    const locale = resolveLocale(input.locale);
    const record = await readTranslationRecord(reads, input.kind, input.slug);
    const slug = record && "slug" in record && typeof record.slug === "string" ? record.slug : input.slug;
    return getPostgresClient().sqlTransaction((tx) => mutatePageLockInTransaction(tx, {
        locale: locale.code, kind: input.kind, slug, expectedRevision: input.expectedPageRevision, action: "unlock", actor: input.actor, reason: input.reason,
    }));
}
