import "server-only";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import { activeBuildCorpusSnapshot } from "@server/postgres/runtime/buildCorpusSnapshot";
import type { PostgresRuntimeClient } from "@server/postgres/runtime/client";
import type { Segment } from "../../scripts/translation/segment-manifest.mjs";
import { narrativeOverlayApplies, type NarrativeOverlayDecision, type ReviewSnapshot } from "./reviewTypes";
import { narrativeCandidateIds, narrativePageKeys, resolvePageNarratives } from "./narrativeIdentity";
export type { NarrativeOverlayDecision } from "./reviewTypes";
export type ApprovedRow = { source_id: string; approved: ReviewSnapshot; approved_at: string | number };
export type ApprovedNarratives = { approved: Map<string, ReviewSnapshot>; approvedTimes: Map<string, number> };
const NARRATIVE_ID_BATCH = 1000;
const APPROVED_SELECT = 'SELECT e.source_id,e.approved,COALESCE((SELECT max(h.created_at) FROM "translationReviewHistory" h WHERE h.locale=e.locale AND h.scope=e.scope AND h.source_id=e.source_id AND h.action IN (\'approve\',\'page-approve\')),e.updated_at) AS approved_at FROM "translationReviewEntries" e WHERE e.locale=$1 AND e.scope=\'narrative\' AND e.approved IS NOT NULL';
function collect(rows: readonly ApprovedRow[], read: ApprovedNarratives) {
    for (const row of rows) {
        if (!row.approved || typeof row.approved !== "object")
            continue;
        read.approved.set(row.source_id, row.approved);
        read.approvedTimes.set(row.source_id, Number(row.approved_at));
    }
}
const empty = (): ApprovedNarratives => ({ approved: new Map(), approvedTimes: new Map() });
const CONTEXT_FIELD_SEPARATOR = ',"field":';
function contextPageKey(approved: unknown): string | null {
    const context = (approved as { context?: unknown } | null)?.context;
    if (context === undefined || context === null) return null;
    const text = typeof context === "string" ? context : JSON.stringify(context);
    return text.split(CONTEXT_FIELD_SEPARATOR)[0];
}
function snapshotApprovals(locale: string, keep: (row: ApprovedRow) => boolean): ApprovedNarratives | null {
    const snapshot = activeBuildCorpusSnapshot();
    if (!snapshot) return null;
    const read = empty();
    collect((snapshot.approvedNarratives(locale) as ApprovedRow[]).filter(keep), read);
    return read;
}
export async function readApprovedNarrativeRows(locale: string, client: Pick<PostgresRuntimeClient, "sql"> = getPostgresClient()): Promise<ApprovedRow[]> {
    return client.sql<ApprovedRow>(APPROVED_SELECT, [locale]);
}
export async function readApprovedNarratives(locale: string, ids: readonly string[]): Promise<ApprovedNarratives> {
    const wanted = new Set(ids);
    const fromSnapshot = snapshotApprovals(locale, (row) => wanted.has(row.source_id));
    if (fromSnapshot) return fromSnapshot;
    const read = empty();
    for (let start = 0; start < ids.length; start += NARRATIVE_ID_BATCH) {
        collect(await getPostgresClient().sql<ApprovedRow>(`${APPROVED_SELECT} AND e.source_id=ANY($2::text[])`, [locale, ids.slice(start, start + NARRATIVE_ID_BATCH)]), read);
    }
    return read;
}
export async function readLocaleApprovedNarratives(locale: string): Promise<ApprovedNarratives> {
    const fromSnapshot = snapshotApprovals(locale, () => true);
    if (fromSnapshot) return fromSnapshot;
    const read = empty();
    collect(await readApprovedNarrativeRows(locale), read);
    return read;
}
export async function readPageApprovals(locale: string, kind: string, segments: readonly Segment[]): Promise<ApprovedNarratives> {
    const ids = narrativeCandidateIds(kind, segments);
    if (ids.length > NARRATIVE_ID_BATCH)
        return readLocaleApprovedNarratives(locale);
    if (ids.length === 0)
        return empty();
    const wanted = new Set(ids);
    const pageKeys = new Set(narrativePageKeys(kind, segments));
    const fromSnapshot = snapshotApprovals(locale, (row) => {
        const pageKey = contextPageKey(row.approved);
        return wanted.has(row.source_id) || (pageKey !== null && pageKeys.has(pageKey));
    });
    if (fromSnapshot) return fromSnapshot;
    const read = empty();
    collect(await getPostgresClient().sql<ApprovedRow>(`${APPROVED_SELECT} AND (e.source_id=ANY($2::text[]) OR split_part(e.approved->>'context', ',"field":', 1)=ANY($3::text[]))`, [locale, ids, narrativePageKeys(kind, segments)]), read);
    return read;
}
export function humanCoveredHashes(kind: string, segments: readonly Segment[], approved: ReadonlyMap<string, ReviewSnapshot>): Set<string> {
    const covered = new Set<string>();
    const uncovered = new Set<string>();
    for (const resolved of resolvePageNarratives(kind, segments, approved)) {
        if (narrativeOverlayApplies(resolved.decision)) covered.add(resolved.segment.hash);
        else uncovered.add(resolved.segment.hash);
    }
    for (const hash of uncovered) covered.delete(hash);
    return covered;
}
export function applyNarrativeOverlay(kind: string, segments: readonly Segment[], machine: Map<string, string>, read: ApprovedNarratives) {
    const translations = new Map(machine);
    const decisions: (NarrativeOverlayDecision | null)[] = [];
    const approvedAt: (number | null)[] = [];
    const approvedIds: (string | null)[] = [];
    const scoped = resolvePageNarratives(kind, segments, read.approved).map(({ segment, key, id, decision, approved: snapshot }) => {
        decisions.push(decision);
        approvedAt.push(snapshot ? read.approvedTimes.get(id) ?? null : null);
        approvedIds.push(snapshot && decision === "apply" ? id : null);
        if (!snapshot || !narrativeOverlayApplies(decision))
            return segment;
        const hash = `review:${key}`;
        translations.set(hash, snapshot.target);
        return { ...segment, hash };
    });
    return { segments: scoped, translations, decisions, approvedAt, approvedIds };
}
export function narrativeOverlayApplicable(locale: string, segments: readonly Segment[]): boolean {
    return segments.length > 0 && locale !== "en";
}
export function withoutNarrativeOverlay(segments: readonly Segment[], machine: Map<string, string>) {
    return { segments: [...segments], translations: machine, decisions: segments.map((): NarrativeOverlayDecision | null => null), approvedAt: segments.map((): number | null => null), approvedIds: segments.map((): string | null => null) };
}
export async function approvedNarrativeOverlay(locale: string, kind: string, segments: readonly Segment[], machine: Map<string, string>) {
    if (!narrativeOverlayApplicable(locale, segments))
        return withoutNarrativeOverlay(segments, machine);
    return applyNarrativeOverlay(kind, segments, machine, await readPageApprovals(locale, kind, segments));
}
