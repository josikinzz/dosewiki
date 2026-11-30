import type { GlossaryLocaleSummary } from "@server/translation/glossary";
import type { GlossaryReviewRow } from "@server/translation/glossaryReview";
import type { TranslationRecordKind } from "@server/translation/liveTranslation";
import type { TranslationJobCounts } from "@server/translation/segmentStore";
import type { QueueSpendCheckView, TranslationSpendView } from "@server/translation/translationSpend";
import type { GlossaryUsageMap } from "@/lib/glossary/glossaryUsage";
import type { GlossaryDetails } from "@server/translation/glossaryDetails";
import type { GlossaryFamily } from "@server/translation/glossaryFamilies";
import type { GlossaryQueueOutcome } from "@server/translation/glossaryImpact";
import type { ReapplyScope } from "@server/translation/reapply";

export type GlossaryLocaleOption = GlossaryLocaleSummary & { live: boolean };

export type GlossaryListResponse = {
  ok: true;
  generatedAt: number;
  locale: string;
  promptVersion: string;
  segments: { total: number; current: number | null };
  jobs: TranslationJobCounts;
  spend?: TranslationSpendView;
  locales: GlossaryLocaleOption[];
  rows: GlossaryReviewRow[];
  usages?: GlossaryUsageMap;
  pending: string[];
  glosses: Record<string, string>;
  families: Record<string, GlossaryFamily>;
};

export type MainRunSpendResponse = { ok: true; locale: string; check: QueueSpendCheckView };

export type GlossaryProgressResponse = Pick<GlossaryListResponse, "ok" | "generatedAt" | "locale" | "promptVersion" | "segments" | "jobs" | "spend">;

export type { GlossaryFamily };

export type GlossaryDetailsPatch = Partial<GlossaryDetails>;

export type GlossaryRowPatch = Pick<GlossaryListResponse, "rows" | "pending">;

export type GlossaryRetranslation = GlossaryQueueOutcome;

export type GlossaryImpactResponse = {
  ok: true;
  locale: string;
  linked: boolean;
  total: { segments: number; pages: number };
  unlinked: number;
  terms: Record<string, { segments: number; pages: number }>;
};

export type { ReapplyScope };

export type ReapplyResponse = {
  ok: true;
  status: "queued";
  locale: string;
  scope: ReapplyScope;
  includeLocked: boolean;
  runId: string | null;
  pages: number;
  segments: number;
  skippedLocked: number;
  heldForLocked: number;
  overridden?: boolean;
};

export type RetranslateResponse = {
  ok: true;
  status: "queued";
  requestedAt: number;
  locale: string;
  terms: string[];
  promptVersion: string;
  segments: number;
  restamped: number;
  runId: string;
  jobs: Partial<Record<TranslationRecordKind, number>>;
  lockedPages: number;
  overridden: boolean;
};
