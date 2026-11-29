import { createHash } from "node:crypto";
import type { Segment } from "../../scripts/translation/segment-manifest.mjs";
import type { NarrativeOverlayDecision, ReviewSnapshot } from "./reviewTypes";
export type { NarrativeOverlayDecision } from "./reviewTypes";
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const fingerprint = (s: Segment) => [s.path, s.hash, s.span ?? null];
const sameLocation = (a: Segment, b: Segment) => a.path === b.path && (a.span?.index ?? null) === (b.span?.index ?? null);
const fieldGroup = (segments: readonly Segment[], segment: Segment) => segments.filter((candidate) => candidate.slug === segment.slug && candidate.group === segment.group);
export function narrativeIdentity(kind: string, segment: Segment) {
    return digest([kind, segment.slug, segment.path, segment.span?.index ?? null]);
}
export function narrativeSourceVersion(segments: readonly Segment[]) {
    return digest(segments.map(fingerprint));
}
export function narrativeFieldVersion(segments: readonly Segment[], segment: Segment) {
    return narrativeSourceVersion(fieldGroup(segments, segment));
}
export function narrativeOwnSourceHash(segment: Segment) {
    return digest(fingerprint(segment));
}
export function narrativeNeighbourVersion(segments: readonly Segment[], segment: Segment) {
    return narrativeSourceVersion(fieldGroup(segments, segment).filter((candidate) => !sameLocation(candidate, segment)));
}
export function legacyNarrativeContext(kind: string, segment: Segment, version: string) {
    return JSON.stringify({ kind, slug: segment.slug, field: segment.path, sourceVersion: version });
}
export function narrativeContext(kind: string, segment: Segment, segments: readonly Segment[]) {
    return JSON.stringify({ kind, slug: segment.slug, field: segment.path, sourceHash: narrativeOwnSourceHash(segment), neighbourVersion: narrativeNeighbourVersion(segments, segment) });
}
function parseContext(context: string): Record<string, unknown> | null {
    try {
        const value: unknown = JSON.parse(context);
        return value && typeof value === "object" ? value as Record<string, unknown> : null;
    }
    catch {
        return null;
    }
}
export function narrativeOverlayDecision(kind: string, segments: readonly Segment[], segment: Segment, snapshot: Pick<ReviewSnapshot, "source" | "context">): NarrativeOverlayDecision {
    if (snapshot.source !== segment.source)
        return "stale";
    const stored = parseContext(snapshot.context);
    if (!stored || !("sourceHash" in stored))
        return snapshot.context === legacyNarrativeContext(kind, segment, narrativeFieldVersion(segments, segment)) ? "apply" : "stale";
    if (stored.kind !== kind || stored.slug !== segment.slug || stored.field !== segment.path || stored.sourceHash !== narrativeOwnSourceHash(segment))
        return "stale";
    return stored.neighbourVersion === narrativeNeighbourVersion(segments, segment) ? "apply" : "apply-recheck";
}

const NUMBER = /\d+(?:[.,]\d+)*/g;
function numbersOf(text: string): string {
    return (text.match(NUMBER) ?? []).sort().join(" ");
}
function keepsOutdatedApproval(kind: string, segments: readonly Segment[], segment: Segment, snapshot: Pick<ReviewSnapshot, "source" | "context">, approvedSources: ReadonlyMap<string, number>): boolean {
    if (segment.contextClass === "safety" || snapshot.source === segment.source)
        return false;
    const stored = parseContext(snapshot.context);
    if (!stored || stored.kind !== kind || stored.slug !== segment.slug || stored.field !== segment.path)
        return false;
    if (numbersOf(snapshot.source) !== numbersOf(segment.source))
        return false;
    if (segments.some((candidate) => candidate.source === snapshot.source))
        return false;
    return (approvedSources.get(segment.source) ?? 0) === 0;
}
export function approvedNarrativeDecisions(kind: string, segments: readonly Segment[], approvedById: ReadonlyMap<string, Pick<ReviewSnapshot, "source" | "context">>): Map<string, NarrativeOverlayDecision> {
    const decisions = new Map<string, NarrativeOverlayDecision>();
    const approvedSources = new Map<string, number>();
    for (const snapshot of approvedById.values()) approvedSources.set(snapshot.source, (approvedSources.get(snapshot.source) ?? 0) + 1);
    for (const segment of segments) {
        const id = narrativeIdentity(kind, segment);
        const snapshot = approvedById.get(id);
        if (!snapshot)
            continue;
        const decision = narrativeOverlayDecision(kind, segments, segment, snapshot);
        if (decision !== "stale") {
            decisions.set(id, decision);
            continue;
        }
        decisions.set(id, keepsOutdatedApproval(kind, segments, segment, snapshot, approvedSources) ? "apply-outdated" : "stale");
    }
    return decisions;
}
