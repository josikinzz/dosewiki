import "server-only";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import type { Segment } from "../../scripts/translation/segment-manifest.mjs";
import { narrativeOverlayApplies, type NarrativeOverlayDecision, type ReviewSnapshot } from "./reviewTypes";
import { narrativeCandidateIds, narrativeRecordPrefix, recordsNeedingScan, resolvePageNarratives } from "./narrativeIdentity";
export type { NarrativeOverlayDecision } from "./reviewTypes";
type ApprovedRow = { source_id: string; approved: ReviewSnapshot; approved_at: string | number };
const APPROVED_COLUMNS = 'e.source_id,e.approved,COALESCE((SELECT max(h.created_at) FROM "translationReviewHistory" h WHERE h.locale=e.locale AND h.scope=e.scope AND h.source_id=e.source_id AND h.action IN (\'approve\',\'page-approve\')),e.updated_at) AS approved_at';
function collect(rows: readonly ApprovedRow[], approved: Map<string, ReviewSnapshot>, approvedTimes: Map<string, number>) {
    for (const row of rows) {
        if (!row.approved || typeof row.approved !== "object")
            continue;
        approved.set(row.source_id, row.approved);
        approvedTimes.set(row.source_id, Number(row.approved_at));
    }
}
export async function readApprovedNarratives(locale: string, ids: readonly string[]) {
    const approved = new Map<string, ReviewSnapshot>();
    const approvedTimes = new Map<string, number>();
    for (let start = 0; start < ids.length; start += 1000) {
        collect(await getPostgresClient().sql<ApprovedRow>(`SELECT ${APPROVED_COLUMNS} FROM "translationReviewEntries" e WHERE e.locale=$1 AND e.scope='narrative' AND e.source_id=ANY($2::text[]) AND e.approved IS NOT NULL`, [locale, ids.slice(start, start + 1000)]), approved, approvedTimes);
    }
    return { approved, approvedTimes };
}
export async function readPageApprovals(locale: string, kind: string, segments: readonly Segment[]) {
    const read = await readApprovedNarratives(locale, narrativeCandidateIds(kind, segments));
    const prefixes = recordsNeedingScan(kind, segments, read.approved).map((slug) => narrativeRecordPrefix(kind, slug));
    if (prefixes.length > 0)
        collect(await getPostgresClient().sql<ApprovedRow>(`SELECT ${APPROVED_COLUMNS} FROM "translationReviewEntries" e WHERE e.locale=$1 AND e.scope='narrative' AND e.approved IS NOT NULL AND (e.approved->>'context') ^@ ANY($2::text[])`, [locale, prefixes]), read.approved, read.approvedTimes);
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
export async function approvedNarrativeOverlay(locale: string, kind: string, segments: readonly Segment[], machine: Map<string, string>) {
    if (!segments.length || locale === "en")
        return { segments: [...segments], translations: machine, decisions: segments.map((): NarrativeOverlayDecision | null => null), approvedAt: segments.map((): number | null => null) };
    const { approved, approvedTimes } = await readPageApprovals(locale, kind, segments);
    const translations = new Map(machine);
    const decisions: (NarrativeOverlayDecision | null)[] = [];
    const approvedAt: (number | null)[] = [];
    const scoped = resolvePageNarratives(kind, segments, approved).map(({ segment, key, id, decision, approved: snapshot }) => {
        decisions.push(decision);
        approvedAt.push(snapshot ? approvedTimes.get(id) ?? null : null);
        if (!snapshot || !narrativeOverlayApplies(decision))
            return segment;
        const hash = `review:${key}`;
        translations.set(hash, snapshot.target);
        return { ...segment, hash };
    });
    return { segments: scoped, translations, decisions, approvedAt };
}
