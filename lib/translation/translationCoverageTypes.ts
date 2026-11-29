import type { TranslationRecordKind } from "./liveTranslation";

export type CoverageCounts = {
  records: number;
  units: number;
  current: number;
  missing: number;
  stale: number;
  rejected: number;
  glossaryMisses: number;
  repeatedPunctuation: number;
  leftoverLatin: number;
  locked: number;
};
export type TranslationQueueCoverage = {
  queued: number;
  running: number;
  failed: number;
  completed: number;
  retrying: number;
};
export type TranslationCoveragePage = CoverageCounts & {
  kind: TranslationRecordKind;
  slug: string;
  href: string;
};
export type TranslationCoverageResponse = {
  ok: true;
  locale: string;
  generatedAt: number;
  inventoryGeneratedAt: number;
  scope: "public-records";
  uniqueHashes: number;
  catalogDigest?: string | null;
  summary: CoverageCounts;
  byKind: Array<CoverageCounts & { kind: TranslationRecordKind }>;
  pages: TranslationCoveragePage[];
  affectedPagesTotal: number;
  pagesLimit: number;
  queue: TranslationQueueCoverage;
  ui?: {
    locale: string;
    total: number;
    translated: number;
    missingIds: string[];
    approved: number;
    approvalMismatches: string[];
    glossaryMisses?: Array<{ catalogKey: string; term: string; expectedTarget: string; humanApproved: boolean }>;
    compiledAt: string | null;
    approvedSnapshotCurrent: boolean;
    liveVerified: false;
  };
  progress?: TranslationProgress;
  exclusions: string[];
  publication: { status: "unverified"; message: string };
};

export const PARAGRAPH_STATES = ["reviewed", "machine", "english"] as const;
export type ParagraphState = (typeof PARAGRAPH_STATES)[number];
export const PAGE_STATES = ["reviewed", "partly-reviewed", "machine", "partly-translated", "english"] as const;
export type PageState = (typeof PAGE_STATES)[number];
export type ProgressCounts = {
  pages: Record<PageState, number> & { total: number; flagged: number; locked: number };
  paragraphs: Record<ParagraphState, number> & { total: number; flagged: number };
};
export type ReviewNextItem = {
  kind: TranslationRecordKind;
  slug: string;
  priority: string | null;
  href: string;
  reviewHref: string | null;
  paragraphs: number;
  reviewed: number;
  flagged: number;
  startWith: Array<{ section: string; unreviewed: number }>;
};
export type TranslationProgress = {
  total: ProgressCounts;
  byKind: Array<ProgressCounts & { kind: TranslationRecordKind }>;
  reviewNext: ReviewNextItem[];
  reviewNextTotal: number;
  ranking: string;
};
