import { diffArrays } from "diff";
import type { TranslationRecordKind } from "@lib/translation/liveTranslation";
import type { SuggestionFlags, SuggestionStatus } from "@lib/translation/suggestionRules";
import { translationRequest } from "../glossary/TranslationHistory";

export type SuggestionCurrent = { source: string; shown: string | null; revision: number; version: string };

export type Suggestion = {
  id: number;
  locale: string;
  kind: TranslationRecordKind;
  slug: string;
  sourceId: string;
  field: string;
  source: string;
  baseTarget: string | null;
  proposal: string;
  note: string | null;
  flags: SuggestionFlags;
  proposer: string;
  status: SuggestionStatus;
  decisionReason: string | null;
  acceptedTarget: string | null;
  decidedAt: number | null;
  createdAt: number;
};

export type QueueSuggestion = Suggestion & { current: SuggestionCurrent | null; changed: boolean };
export type QueuePage = { kind: TranslationRecordKind; slug: string; suggestions: QueueSuggestion[] };
export type QueueResponse = { locale: string; offset: number; pages: QueuePage[]; totalPages: number; totalSuggestions: number };

export type ProofreadRow = { id: string; field: string; source: string; shown: string | null; revision: number; safety: boolean; markup: boolean; status: string };
export type ProofreadPage = { locale: string; kind: TranslationRecordKind; slug: string; sourceVersion: string; rows: ProofreadRow[]; mine: Record<string, number> };

export type MineResponse = { locales: string[]; proofreads: string[]; suggestions: Suggestion[] };

const URL_BASE = "/api/dev/translation-suggestions";

export function fetchMine(): Promise<MineResponse> {
  return translationRequest<MineResponse>(`${URL_BASE}?view=mine`);
}

export function fetchProofreadPage(locale: string, kind: TranslationRecordKind, slug: string): Promise<ProofreadPage> {
  return translationRequest<ProofreadPage>(`${URL_BASE}?${new URLSearchParams({ view: "page", locale, kind, slug })}`);
}

export function fetchQueue(locale: string, offset = 0): Promise<QueueResponse> {
  return translationRequest<QueueResponse>(`${URL_BASE}?${new URLSearchParams({ view: "queue", locale, offset: String(offset) })}`);
}

export function createSuggestion(input: { locale: string; kind: TranslationRecordKind; slug: string; id: string; sourceVersion: string; proposal: string; note: string }): Promise<{ suggestion: Suggestion }> {
  return translationRequest(URL_BASE, { action: "create", ...input });
}

export function withdrawSuggestion(locale: string, id: number): Promise<{ suggestion: Suggestion }> {
  return translationRequest(URL_BASE, { action: "withdraw", locale, id });
}

export function acceptSuggestion(input: { locale: string; id: number; target?: string; confirmedVersion?: string; glossaryExceptions?: string[] }): Promise<{ suggestion: Suggestion }> {
  return translationRequest(URL_BASE, { action: "accept", ...input, reason: input.target ? { kind: "fluency", note: "Accepted a proofreading suggestion after editing it" } : "Accepted a proofreading suggestion" });
}

export function declineSuggestion(locale: string, id: number, reason: string): Promise<{ suggestion: Suggestion }> {
  return translationRequest(URL_BASE, { action: "decline", locale, id, reason });
}

export type CreditSetting = { displayName: string | null; locales: string[] };

export function fetchCredit(): Promise<CreditSetting> {
  return translationRequest<CreditSetting>("/api/dev/translation-credit");
}

export function saveCredit(displayName: string | null): Promise<CreditSetting> {
  return translationRequest<CreditSetting>("/api/dev/translation-credit", { displayName });
}

export type ProofreaderStats = { email: string; locale: string; accepted: number; edited: number; declined: number; pending: number; withdrawn: number };

export async function fetchProofreaderStats(email: string): Promise<ProofreaderStats[]> {
  return (await translationRequest<{ stats: ProofreaderStats[] }>(`${URL_BASE}/stats?${new URLSearchParams({ email })}`)).stats;
}

const TOKEN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{M}\p{N}]+|\s+|[^\s\p{L}\p{M}\p{N}]/gu;

export type DiffPart = { text: string; change: "same" | "removed" | "added" };

export function wordDiff(before: string, after: string): DiffPart[] {
  const parts: DiffPart[] = [];
  for (const change of diffArrays(before.match(TOKEN) ?? [], after.match(TOKEN) ?? [])) {
    const text = change.value.join("");
    const kind: DiffPart["change"] = change.added ? "added" : change.removed ? "removed" : "same";
    const last = parts[parts.length - 1];
    if (last && last.change === kind) last.text += text;
    else parts.push({ text, change: kind });
  }
  return parts;
}

export const STATUS_LABEL: Record<SuggestionStatus, string> = {
  pending: "Waiting for a translator",
  accepted: "Accepted",
  edited: "Accepted with edits",
  declined: "Declined",
  withdrawn: "Withdrawn",
};

export const STATUS_TONE: Record<SuggestionStatus, "info" | "success" | "danger" | "neutral"> = {
  pending: "info",
  accepted: "success",
  edited: "success",
  declined: "danger",
  withdrawn: "neutral",
};

export const KIND_LABEL: Record<TranslationRecordKind, string> = {
  article: "Substance", effect: "Effect", report: "Trip report", library: "Article", replication: "Replication", profile: "Profile",
};
