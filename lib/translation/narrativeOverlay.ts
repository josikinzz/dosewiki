import "server-only";
import { getPostgresClient } from "@server/postgres/runtime/backend";
import type { Segment } from "../../scripts/translation/segment-manifest.mjs";
import { narrativeOverlayApplies, type NarrativeOverlayDecision, type ReviewSnapshot } from "./reviewTypes";
import { narrativeIdentity, narrativeOverlayDecision } from "./narrativeIdentity";
export type { NarrativeOverlayDecision } from "./reviewTypes";
const NARRATIVE_ID_BATCH = 1000;
type ApprovedNarrativeRow = { source_id: string; approved: ReviewSnapshot; approved_at: string | number };
export type ApprovedNarrative = ReadonlyMap<string, { snapshot: ReviewSnapshot; approvedAt: number }>;
const APPROVED_NARRATIVE_SELECT = 'SELECT e.source_id,e.approved,COALESCE((SELECT max(h.created_at) FROM "translationReviewHistory" h WHERE h.locale=e.locale AND h.scope=e.scope AND h.source_id=e.source_id AND h.action=\'approve\'),e.updated_at) AS approved_at FROM "translationReviewEntries" e';
export async function readApprovedNarrative(locale: string, ids?: readonly string[]): Promise<ApprovedNarrative> {
    const rows = ids
        ? await getPostgresClient().sql<ApprovedNarrativeRow>(`${APPROVED_NARRATIVE_SELECT} WHERE e.locale=$1 AND e.scope='narrative' AND e.source_id=ANY($2::text[]) AND e.approved IS NOT NULL`, [locale, [...ids]])
        : await getPostgresClient().sql<ApprovedNarrativeRow>(`${APPROVED_NARRATIVE_SELECT} WHERE e.locale=$1 AND e.scope='narrative' AND e.approved IS NOT NULL`, [locale]);
    return new Map(rows.flatMap((row) => row.approved ? [[row.source_id, { snapshot: row.approved, approvedAt: Number(row.approved_at) }] as const] : []));
}
export function applyNarrativeOverlay(kind: string, segments: readonly Segment[], machine: Map<string, string>, approved: ApprovedNarrative) {
    const translations = new Map(machine);
    const decisions: (NarrativeOverlayDecision | null)[] = [];
    const approvedAt: (number | null)[] = [];
    const scoped = segments.map((s) => {
        const id = narrativeIdentity(kind, s);
        const entry = approved.get(id);
        const decision = entry ? narrativeOverlayDecision(kind, segments, s, entry.snapshot) : null;
        decisions.push(decision);
        approvedAt.push(entry ? entry.approvedAt : null);
        if (!entry || !narrativeOverlayApplies(decision))
            return s;
        const hash = `review:${id}`;
        translations.set(hash, entry.snapshot.target);
        return { ...s, hash };
    });
    return { segments: scoped, translations, decisions, approvedAt };
}
export async function approvedNarrativeOverlay(locale: string, kind: string, segments: readonly Segment[], machine: Map<string, string>) {
    if (!segments.length || locale === "en")
        return { segments: [...segments], translations: machine, decisions: segments.map((): NarrativeOverlayDecision | null => null), approvedAt: segments.map((): number | null => null) };
    const ids = segments.length > NARRATIVE_ID_BATCH ? undefined : segments.map((s) => narrativeIdentity(kind, s));
    return applyNarrativeOverlay(kind, segments, machine, await readApprovedNarrative(locale, ids));
}
