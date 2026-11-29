import "server-only";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import type { Segment } from "../../scripts/translation/segment-manifest.mjs";
import { narrativeOverlayApplies, type NarrativeOverlayDecision, type ReviewSnapshot } from "./reviewTypes";
import { approvedNarrativeDecisions, narrativeIdentity } from "./narrativeIdentity";
export type { NarrativeOverlayDecision } from "./reviewTypes";
export async function readApprovedNarratives(locale: string, ids: readonly string[]) {
    const approved = new Map<string, ReviewSnapshot>();
    const approvedTimes = new Map<string, number>();
    const credits = new Map<string, string>();
    for (let start = 0; start < ids.length; start += 1000) {
        const rows = await getPostgresClient().sql<{
            source_id: string;
            approved: ReviewSnapshot;
            approved_at: string | number;
            credit: string | null;
        }>('SELECT e.source_id,e.approved,COALESCE(a.created_at,e.updated_at) AS approved_at,c.display_name AS credit FROM "translationReviewEntries" e LEFT JOIN LATERAL (SELECT h.created_at,h.actor FROM "translationReviewHistory" h WHERE h.locale=e.locale AND h.scope=e.scope AND h.source_id=e.source_id AND h.action IN (\'approve\',\'page-approve\') ORDER BY h.revision DESC LIMIT 1) a ON true LEFT JOIN "translationCreditNames" c ON c.email=a.actor WHERE e.locale=$1 AND e.scope=\'narrative\' AND e.source_id=ANY($2::text[]) AND e.approved IS NOT NULL', [locale, ids.slice(start, start + 1000)]);
        for (const row of rows) {
            if (!row.approved || typeof row.approved !== "object")
                continue;
            approved.set(row.source_id, row.approved);
            approvedTimes.set(row.source_id, Number(row.approved_at));
            if (row.credit) credits.set(row.source_id, row.credit);
        }
    }
    return { approved, approvedTimes, credits };
}
export function humanCoveredHashes(kind: string, segments: readonly Segment[], approved: ReadonlyMap<string, ReviewSnapshot>): Set<string> {
    const decisions = approvedNarrativeDecisions(kind, segments, approved);
    const covered = new Set<string>();
    const uncovered = new Set<string>();
    for (const segment of segments) {
        if (narrativeOverlayApplies(decisions.get(narrativeIdentity(kind, segment)))) covered.add(segment.hash);
        else uncovered.add(segment.hash);
    }
    for (const hash of uncovered) covered.delete(hash);
    return covered;
}
export async function approvedNarrativeOverlay(locale: string, kind: string, segments: readonly Segment[], machine: Map<string, string>) {
    if (!segments.length || locale === "en")
        return { segments: [...segments], translations: machine, decisions: segments.map((): NarrativeOverlayDecision | null => null), approvedAt: segments.map((): number | null => null), reviewers: segments.map((): string | null => null) };
    const ids = segments.map((s) => narrativeIdentity(kind, s));
    const { approved, approvedTimes, credits } = await readApprovedNarratives(locale, ids);
    const byId = approvedNarrativeDecisions(kind, segments, approved);
    const translations = new Map(machine);
    const decisions: (NarrativeOverlayDecision | null)[] = [];
    const approvedAt: (number | null)[] = [];
    const reviewers: (string | null)[] = [];
    const scoped = segments.map((s, i) => {
        const a = approved.get(ids[i]);
        const decision = a ? byId.get(ids[i]) ?? "stale" : null;
        decisions.push(decision);
        approvedAt.push(a ? approvedTimes.get(ids[i]) ?? null : null);
        reviewers.push(a ? credits.get(ids[i]) ?? null : null);
        if (!a || !narrativeOverlayApplies(decision))
            return s;
        const hash = `review:${ids[i]}`;
        translations.set(hash, a.target);
        return { ...s, hash };
    });
    return { segments: scoped, translations, decisions, approvedAt, reviewers };
}
