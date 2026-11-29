import "server-only";
import { createHash } from "node:crypto";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { assertDataWritesNotFrozen } from "../runtime/dataWriteFreeze";
import { loadTranslationContext, readTranslationRecord, segmentsOf, type TranslationContext, type TranslationRecordKind } from "./liveTranslation";
import { approvedNarrativeDecisions, narrativeContext, narrativeIdentity, narrativeSourceVersion } from "./narrativeIdentity";
import { readSegmentGlossaryTerms, readTranslationCoverageRows } from "./segmentStore";
import { getTranslationHashUsages } from "./translationCoverage";
import { approveShownInTransaction, mutateReviewEntry, readReviewEntries, readReviewHistory, TranslationReviewConflictError, TranslationReviewError, type ReviewMutationOptions } from "./reviewStore";
import { narrativeOverlayApplies, type NarrativeOverlayDecision, type NarrativeRowStatus, type ReviewAction, type ReviewMutation, type ReviewSnapshot } from "./reviewTypes";
import type { ReviewReason } from "./reviewReason";
import { assertCorrectionKeepsGlossary, glossaryMentionsFor, readGlossaryMentionIndex } from "./glossaryConflictCheck";
import { approvedTermsFor, movedTerms, recordedTerms, type TermMove } from "./approvedTerms";
import { mutatePageLockInTransaction, readPageLock, readPageReviewHistory, type PageLock, type PageReviewHistoryEntry } from "./pageReviewStore";
import { recordApprovalChangeInTransaction } from "./approvalChanges";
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
    if (draft === "stale" || draft === "apply-outdated") return "stale";
    if (hasDraft) return "draft";
    if (decision === "stale") return "stale";
    if (decision === "apply-outdated") return "outdated";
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
};

async function planRows(locale: string, kind: TranslationRecordKind, segments: readonly Segment[], context: TranslationContext): Promise<ReviewRowPlan[]> {
    const entries = new Map((await readReviewEntries(locale, "narrative")).map((e) => [e.sourceId, e]));
    const hashes = [...new Set(segments.map((s) => s.hash))];
    const [machineRows, machineTerms] = await Promise.all([readTranslationCoverageRows(locale, hashes), readSegmentGlossaryTerms(locale, hashes)]);
    const machine = new Map(machineRows.map((s) => [s.hash, s]));
    const approvedById = new Map<string, ReviewSnapshot>();
    for (const s of segments) {
        const e = entries.get(narrativeIdentity(kind, s));
        if (e?.approved) approvedById.set(e.sourceId, e.approved);
    }
    const decisions = approvedNarrativeDecisions(kind, segments, approvedById);
    const drafts = new Map<string, ReviewSnapshot>();
    for (const s of segments) {
        const e = entries.get(narrativeIdentity(kind, s));
        if (e?.draft) drafts.set(e.sourceId, e.draft);
    }
    const draftDecisions = approvedNarrativeDecisions(kind, segments, drafts);
    return segments.map((s) => {
        const id = narrativeIdentity(kind, s), e = entries.get(id);
        const overlay = e?.approved ? decisions.get(id) ?? "stale" : null;
        const draftDecision = e?.draft ? draftDecisions.get(id) ?? "stale" : null;
        const moved = e?.approved && overlay !== "stale" ? movedTerms(recordedTerms(e.approved.terms, machineTerms.get(s.hash)), context, s.source) : [];
        const row = machine.get(s.hash) ?? null;
        const shown = e?.approved && narrativeOverlayApplies(overlay) ? e.approved.target : row?.target?.trim() ? row.target : null;
        return {
            id, segment: s, context: narrativeContext(kind, s, segments), revision: e?.revision ?? 0, draft: e?.draft ?? null, approved: e?.approved ?? null,
            overlay, status: rowStatus(overlay, draftDecision, Boolean(e?.draft), moved), machine: row, shown, moved,
        };
    });
}

export function pageVersionOf(rows: readonly Pick<ReviewRowPlan, "id" | "revision" | "shown" | "segment">[]): string {
    return createHash("sha256").update(JSON.stringify(rows.map((r) => [r.id, r.revision, r.segment.source, r.shown]))).digest("hex");
}

export type PageReviewPacket = {
    lock: PageLock;
    history: PageReviewHistoryEntry[];
    version: string;
    blockers: { outdated: number; untranslated: number };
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
        blockers: { outdated: plans.filter((p) => p.overlay === "apply-outdated").length, untranslated: plans.filter((p) => p.shown === null).length },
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

export async function readReviewRows(reads: PublicDataReadAdapter, locale: string, kind: TranslationRecordKind, slug: string): Promise<{ slug: string; sourceVersion: string; rows: ReviewRowState[] }> {
    const code = resolveLocale(locale).code;
    const current = await sourceRecord(reads, kind, slug);
    const plans = await planRows(code, kind, current.segments, await loadTranslationContext(code));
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
export async function writeNarrativeReview(reads: PublicDataReadAdapter, input: NarrativeMutation) {
    const plan = await planNarrativeReview(reads, input);
    return mutateReviewEntry(plan.mutation, plan.options);
}
export async function planNarrativeReview(reads: PublicDataReadAdapter, input: NarrativeMutation): Promise<{ mutation: ReviewMutation; options: ReviewMutationOptions }> {
    const locale = resolveLocale(input.locale);
    const current = await sourceRecord(reads, input.kind, input.slug);
    if (current.sourceVersion !== input.sourceVersion)
        throw new TranslationReviewError("Source context changed. Reload before reviewing.", 409);
    const segment = current.segments.find(s => narrativeIdentity(input.kind, s) === input.id);
    if (!segment)
        throw new TranslationReviewError("This source segment no longer exists.", 409);
    const glossaryExceptions = input.action === "save" && typeof input.target === "string"
        ? await assertCorrectionKeepsGlossary(input.locale, segment.source, input.target, input.glossaryExceptions)
        : [];
    const termContext = input.action === "approve" ? await loadTranslationContext(locale.code) : null;
    const glossaryIndex = input.action === "approve" ? await readGlossaryMentionIndex(locale.code) : null;
    const mutation: ReviewMutation = { ...input, glossaryExceptions, scope: "narrative", sourceId: input.id, source: segment.source, context: narrativeContext(input.kind, segment, current.segments) };
    return { mutation, options: {
        beforeTransition: async (tx, entry) => {
            if ((await sourceRecord(reads, input.kind, input.slug)).sourceVersion !== input.sourceVersion)
                throw new TranslationReviewError("Source context changed. Reload before reviewing.", 409);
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

export async function approveAndLockPage(reads: PublicDataReadAdapter, input: PageApproval): Promise<{ approved: number; lock: PageLock }> {
    assertDataWritesNotFrozen("approveAndLockPage");
    const locale = resolveLocale(input.locale);
    const current = await sourceRecord(reads, input.kind, input.slug);
    if (current.sourceVersion !== input.sourceVersion)
        throw new TranslationReviewConflictError();
    const context = await loadTranslationContext(locale.code);
    const plans = await planRows(locale.code, input.kind, current.segments, context);
    if (pageVersionOf(plans) !== input.pageVersion)
        throw new TranslationReviewConflictError();
    const outdated = plans.filter((p) => p.overlay === "apply-outdated");
    if (outdated.length)
        throw new PageApprovalBlockedError(`${plural(outdated.length, "paragraph's", "paragraphs'")} English changed after approval. Correct ${outdated.length === 1 ? "it" : "them"} one by one before approving the page.`);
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
        return mutatePageLockInTransaction(tx, {
            locale: locale.code, kind: input.kind, slug: current.slug, expectedRevision: input.expectedPageRevision, action: "lock",
            actor: input.actor, reason: input.reason, detail: { approved: due.length, paragraphs: plans.length },
        });
    });
    return { approved: due.length, lock };
}

export async function unlockPage(input: PageUnlock): Promise<PageLock> {
    assertDataWritesNotFrozen("unlockPage");
    const locale = resolveLocale(input.locale);
    return getPostgresClient().sqlTransaction((tx) => mutatePageLockInTransaction(tx, {
        locale: locale.code, kind: input.kind, slug: input.slug, expectedRevision: input.expectedPageRevision, action: "unlock", actor: input.actor, reason: input.reason,
    }));
}
