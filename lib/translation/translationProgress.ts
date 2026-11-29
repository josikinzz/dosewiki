import type { Segment } from "../../scripts/translation/segment-manifest.mjs";
import { resolvePageNarratives, type NarrativeOverlayDecision } from "./narrativeIdentity";
import { narrativeSegmentHref } from "./reviewInboxTypes";
import type { ReviewEntry, ReviewSnapshot } from "./reviewTypes";
import type { TranslationRecordKind } from "./liveTranslation";
import {
  PAGE_STATES, PARAGRAPH_STATES,
  type PageState, type ParagraphState, type ProgressCounts, type ReviewNextItem, type TranslationProgress,
} from "./translationCoverageTypes";

export type ProgressRecord = { kind: TranslationRecordKind; slug: string; priority: string | null; href: string; segments: readonly Segment[] };
export type ProgressParagraph = { state: ParagraphState; flagged: boolean };

const REVIEW_NEXT_LIMIT = 50;
const FIRST_SECTIONS = ["dosage", "interactions"];
const TIERS: ReadonlyArray<(record: ProgressRecord) => boolean> = [
  (record) => record.kind === "article" && record.priority === "high",
  (record) => record.kind === "effect",
  (record) => record.kind === "article" && record.priority !== "low",
  (record) => record.kind === "library",
  (record) => record.kind === "article",
  (record) => record.kind === "report",
  (record) => record.kind === "replication",
  () => true,
];
export const REVIEW_NEXT_RANKING = "No readership data is recorded, so pages are ranked by kind and the substance priority field: high-priority substances, effects, normal-priority substances, library articles, low-priority substances, trip reports, replications, then contributor profiles. Within a group, pages with more unreviewed dosage and interaction paragraphs come first, then more unreviewed paragraphs. Within a substance, start with dosage, then interactions.";

export function classifyParagraph(input: { stored: boolean; rejected: boolean; decision: NarrativeOverlayDecision | null }): ProgressParagraph {
  const flagged = input.rejected || input.decision === "stale" || input.decision === "apply-recheck";
  if (input.decision === "apply") return { state: "reviewed", flagged };
  if (input.stored && !input.rejected) return { state: "machine", flagged };
  return { state: "english", flagged };
}

export function classifyPage(paragraphs: readonly ProgressParagraph[]): PageState {
  const reviewed = paragraphs.filter((paragraph) => paragraph.state === "reviewed").length;
  if (paragraphs.length > 0 && reviewed === paragraphs.length) return "reviewed";
  if (reviewed > 0) return "partly-reviewed";
  const machine = paragraphs.filter((paragraph) => paragraph.state === "machine").length;
  if (machine === 0) return "english";
  return machine === paragraphs.length ? "machine" : "partly-translated";
}

const emptyCounts = (): ProgressCounts => ({
  pages: { ...Object.fromEntries(PAGE_STATES.map((state) => [state, 0])) as Record<PageState, number>, total: 0, flagged: 0, locked: 0 },
  paragraphs: { ...Object.fromEntries(PARAGRAPH_STATES.map((state) => [state, 0])) as Record<ParagraphState, number>, total: 0, flagged: 0 },
});

function addPage(counts: ProgressCounts, page: PageState, paragraphs: readonly ProgressParagraph[], locked: boolean) {
  counts.pages[page] += 1;
  counts.pages.total += 1;
  if (locked) counts.pages.locked += 1;
  if (paragraphs.some((paragraph) => paragraph.flagged)) counts.pages.flagged += 1;
  for (const paragraph of paragraphs) {
    counts.paragraphs[paragraph.state] += 1;
    counts.paragraphs.total += 1;
    if (paragraph.flagged) counts.paragraphs.flagged += 1;
  }
}

function reviewRecordKey(entry: ReviewEntry): string | null {
  const snapshot = entry.approved ?? entry.draft;
  try {
    const context: unknown = JSON.parse(snapshot?.context ?? "");
    if (!context || typeof context !== "object") return null;
    const { kind, slug } = context as { kind?: unknown; slug?: unknown };
    return typeof kind === "string" && typeof slug === "string" ? `${kind}\u0000${slug}` : null;
  } catch {
    return null;
  }
}

function sectionOf(segment: Segment): string {
  return segment.group;
}

export function summarizeTranslationProgress(input: {
  locale: string;
  records: readonly ProgressRecord[];
  stored: ReadonlySet<string>;
  rejected: ReadonlySet<string>;
  reviews: readonly ReviewEntry[];
  locked?: ReadonlySet<string>;
}): TranslationProgress {
  const reviewsByRecord = new Map<string, Map<string, ReviewSnapshot>>();
  for (const entry of input.reviews) {
    if (!entry.approved) continue;
    const key = reviewRecordKey(entry);
    if (!key) continue;
    if (!reviewsByRecord.has(key)) reviewsByRecord.set(key, new Map());
    reviewsByRecord.get(key)!.set(entry.sourceId, entry.approved);
  }
  const total = emptyCounts();
  const byKind = new Map<TranslationRecordKind, ProgressCounts>();
  const candidates: Array<ReviewNextItem & { tier: number; safetyUnreviewed: number; unreviewed: number }> = [];
  for (const record of input.records) {
    if (record.segments.length === 0) continue;
    const recordKey = `${record.kind}\u0000${record.slug}`;
    const resolved = resolvePageNarratives(record.kind, record.segments, reviewsByRecord.get(recordKey) ?? new Map<string, ReviewSnapshot>());
    const paragraphs = resolved.map(({ segment, id, decision }) => ({
      segment, id, ...classifyParagraph({ stored: input.stored.has(segment.hash), rejected: input.rejected.has(segment.hash), decision }),
    }));
    const page = classifyPage(paragraphs);
    const locked = input.locked?.has(recordKey) ?? false;
    addPage(total, page, paragraphs, locked);
    if (!byKind.has(record.kind)) byKind.set(record.kind, emptyCounts());
    addPage(byKind.get(record.kind)!, page, paragraphs, locked);
    if (page === "reviewed" || page === "english") continue;
    const open = paragraphs.filter((paragraph) => paragraph.state !== "reviewed");
    const bySection = new Map<string, { unreviewed: number; first: Segment; id: string }>();
    for (const paragraph of open) {
      const section = sectionOf(paragraph.segment);
      const current = bySection.get(section);
      if (current) current.unreviewed += 1;
      else bySection.set(section, { unreviewed: 1, first: paragraph.segment, id: paragraph.id });
    }
    const rank = (section: string) => {
      const first = FIRST_SECTIONS.indexOf(section);
      return first >= 0 ? first : open.some((paragraph) => sectionOf(paragraph.segment) === section && paragraph.segment.contextClass === "safety") ? FIRST_SECTIONS.length : FIRST_SECTIONS.length + 1;
    };
    const sections = [...bySection.entries()].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
    const firstOpen = sections[0]?.[1];
    candidates.push({
      kind: record.kind,
      slug: record.slug,
      priority: record.priority,
      href: record.href,
      reviewHref: firstOpen ? narrativeSegmentHref(input.locale, record.slug, firstOpen.id, record.kind) : null,
      paragraphs: paragraphs.length,
      reviewed: paragraphs.length - open.length,
      flagged: paragraphs.filter((paragraph) => paragraph.flagged).length,
      startWith: sections.slice(0, 3).map(([section, value]) => ({ section, unreviewed: value.unreviewed })),
      tier: TIERS.findIndex((matches) => matches(record)),
      safetyUnreviewed: open.filter((paragraph) => FIRST_SECTIONS.includes(sectionOf(paragraph.segment))).length,
      unreviewed: open.length,
    });
  }
  candidates.sort((a, b) => a.tier - b.tier || b.safetyUnreviewed - a.safetyUnreviewed || b.unreviewed - a.unreviewed || a.slug.localeCompare(b.slug));
  return {
    total,
    byKind: [...byKind.entries()].map(([kind, counts]) => ({ kind, ...counts })),
    reviewNext: candidates.slice(0, REVIEW_NEXT_LIMIT).map(({ tier: _tier, safetyUnreviewed: _safety, unreviewed: _unreviewed, ...item }) => item),
    reviewNextTotal: candidates.length,
    ranking: REVIEW_NEXT_RANKING,
  };
}
