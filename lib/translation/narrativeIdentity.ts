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
    if (snapshot.source !== segment.source || !belongsTo(snapshot, kind, segment.slug))
        return "stale";
    return sameEnglishDecision(kind, segments, segment, snapshot);
}
function sameEnglishDecision(kind: string, segments: readonly Segment[], segment: Segment, snapshot: Pick<ReviewSnapshot, "context">): "apply" | "apply-recheck" {
    const stored = parseContext(snapshot.context);
    if (!stored || !("sourceHash" in stored))
        return snapshot.context === legacyNarrativeContext(kind, segment, narrativeFieldVersion(segments, segment)) ? "apply" : "apply-recheck";
    return stored.field === segment.path && stored.sourceHash === narrativeOwnSourceHash(segment) && stored.neighbourVersion === narrativeNeighbourVersion(segments, segment) ? "apply" : "apply-recheck";
}
function belongsTo(snapshot: Pick<ReviewSnapshot, "context">, kind: string, slug: string): boolean {
    const stored = parseContext(snapshot.context);
    return stored !== null && stored.kind === kind && stored.slug === slug;
}
export function narrativeSlotIdentity(kind: string, segment: Segment) {
    return digest([kind, segment.slug, segment.path, segment.span?.index ?? null, segment.hash]);
}
export function narrativeCandidateIds(kind: string, segments: readonly Segment[]): string[] {
    return [...new Set(segments.map((segment) => narrativeIdentity(kind, segment)))];
}
export function narrativeRecordPrefix(kind: string, slug: string): string {
    return `${narrativePageKey(kind, slug)},`;
}
export function narrativePageKey(kind: string, slug: string): string {
    return JSON.stringify({ kind, slug }).slice(0, -1);
}
type Snapshot = Pick<ReviewSnapshot, "source" | "context">;
type PageIndex = { size: number; byPage: Map<string, string[]> };
const pageIndexes = new WeakMap<ReadonlyMap<string, Snapshot>, PageIndex>();
function pageEntryIds(all: ReadonlyMap<string, Snapshot>, pageKey: string): readonly string[] {
    let index = pageIndexes.get(all);
    if (!index || index.size !== all.size) {
        const byPage = new Map<string, string[]>();
        for (const [id, snapshot] of all) {
            const stored = typeof snapshot.context === "string" ? parseContext(snapshot.context) : null;
            if (typeof stored?.kind !== "string" || typeof stored.slug !== "string")
                continue;
            const key = narrativePageKey(stored.kind, stored.slug);
            const list = byPage.get(key) ?? [];
            list.push(id);
            byPage.set(key, list);
        }
        index = { size: all.size, byPage };
        pageIndexes.set(all, index);
    }
    return index.byPage.get(pageKey) ?? [];
}
export function narrativePageKeys(kind: string, segments: readonly Segment[]): string[] {
    return [...new Set(segments.map((segment) => narrativePageKey(kind, segment.slug)))];
}
export function selectPageApprovals<S extends Snapshot>(kind: string, segments: readonly Segment[], all: ReadonlyMap<string, S>): Map<string, S> {
    const selected = new Map<string, S>();
    for (const id of narrativeCandidateIds(kind, segments)) {
        const snapshot = all.get(id);
        if (snapshot)
            selected.set(id, snapshot);
    }
    for (const pageKey of narrativePageKeys(kind, segments)) {
        for (const id of pageEntryIds(all, pageKey)) {
            const snapshot = all.get(id);
            if (snapshot)
                selected.set(id, snapshot);
        }
    }
    return selected;
}
const groupOfField = (field: string) => /^[^.#[]+/.exec(field)?.[0] ?? field;
const POSITION = /(\d+)|(\D+)/g;
function comparePositions(a: string, b: string): number {
    const left = a.match(POSITION) ?? [], right = b.match(POSITION) ?? [];
    for (let i = 0; i < Math.min(left.length, right.length); i += 1) {
        const x = left[i], y = right[i];
        if (x === y)
            continue;
        const nx = /^\d+$/.test(x), ny = /^\d+$/.test(y);
        if (nx && ny)
            return Number(x) - Number(y);
        return x < y ? -1 : 1;
    }
    return left.length - right.length;
}
export type NarrativeResolution = {
    decisions: Map<string, NarrativeOverlayDecision>;
    entryOf: Map<string, string>;
};
export function resolveNarrativeApprovals(kind: string, segments: readonly Segment[], approvedById: ReadonlyMap<string, Snapshot>): NarrativeResolution {
    const decisions = new Map<string, NarrativeOverlayDecision>();
    const entryOf = new Map<string, string>();
    const bySlug = new Map<string, Segment[]>();
    for (const segment of segments) {
        const list = bySlug.get(segment.slug) ?? [];
        list.push(segment);
        bySlug.set(segment.slug, list);
    }
    const entries = [...approvedById].map(([id, snapshot]) => ({ id, snapshot, stored: parseContext(snapshot.context) }));
    for (const [slug, page] of bySlug) {
        const mine = entries.filter((entry) => entry.stored?.kind === kind && entry.stored.slug === slug);
        const byId = new Map(mine.map((entry) => [entry.id, entry]));
        const claimed = new Set<string>();
        const attach = (segment: Segment, id: string, decision: NarrativeOverlayDecision) => {
            const key = narrativeIdentity(kind, segment);
            decisions.set(key, decision);
            entryOf.set(key, id);
            claimed.add(id);
        };
        const attached = (segment: Segment) => decisions.has(narrativeIdentity(kind, segment));
        for (const segment of page) {
            for (const id of [narrativeIdentity(kind, segment), narrativeSlotIdentity(kind, segment)]) {
                const entry = byId.get(id);
                if (!entry || claimed.has(id) || entry.snapshot.source !== segment.source)
                    continue;
                attach(segment, id, sameEnglishDecision(kind, segments, segment, entry.snapshot));
                break;
            }
        }
        const waiting = new Map<string, { segments: Segment[]; entries: typeof mine }>();
        const bucket = (key: string) => {
            const found = waiting.get(key) ?? { segments: [], entries: [] };
            waiting.set(key, found);
            return found;
        };
        for (const segment of page)
            if (!attached(segment))
                bucket(`${segment.group}\u0000${segment.source}`).segments.push(segment);
        for (const entry of mine)
            if (!claimed.has(entry.id) && typeof entry.stored?.field === "string")
                bucket(`${groupOfField(entry.stored.field)}\u0000${entry.snapshot.source}`).entries.push(entry);
        for (const { segments: open, entries: free } of waiting.values()) {
            if (open.length === 0 || open.length !== free.length)
                continue;
            free.sort((a, b) => comparePositions(String(a.stored!.field), String(b.stored!.field)) || (a.id < b.id ? -1 : 1));
            open.forEach((segment, index) => attach(segment, free[index].id, sameEnglishDecision(kind, segments, segment, free[index].snapshot)));
        }
        for (const segment of page) {
            if (attached(segment))
                continue;
            const positional = narrativeIdentity(kind, segment);
            const atPosition = byId.get(positional);
            const stale = atPosition && !claimed.has(positional) ? atPosition : mine.find((entry) => !claimed.has(entry.id) && entry.stored?.field === segment.path);
            if (stale)
                attach(segment, stale.id, "stale");
            else
                entryOf.set(positional, claimed.has(positional) ? narrativeSlotIdentity(kind, segment) : positional);
        }
    }
    return { decisions, entryOf };
}
export function approvedNarrativeDecisions(kind: string, segments: readonly Segment[], approvedById: ReadonlyMap<string, Snapshot>): Map<string, NarrativeOverlayDecision> {
    return resolveNarrativeApprovals(kind, segments, approvedById).decisions;
}
export type ResolvedNarrative<S> = { segment: Segment; key: string; id: string; decision: NarrativeOverlayDecision | null; approved: S | null };
export function resolvePageNarratives<S extends Snapshot>(kind: string, segments: readonly Segment[], all: ReadonlyMap<string, S>): ResolvedNarrative<S>[] {
    const approved = selectPageApprovals(kind, segments, all);
    const { decisions, entryOf } = resolveNarrativeApprovals(kind, segments, approved);
    return segments.map((segment) => {
        const key = narrativeIdentity(kind, segment);
        const id = entryOf.get(key) ?? key;
        const decision = decisions.get(key) ?? null;
        return { segment, key, id, decision, approved: decision ? approved.get(id) ?? null : null };
    });
}
