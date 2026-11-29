import "server-only";
import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { resolveLocale } from "../../scripts/translation/locales.mjs";
import { readGlossaryReviewRows } from "./glossaryReview";
import { loadTranslationContext, readTranslationRecord, segmentsOf, TRANSLATION_RECORD_KINDS, type TranslationRecordKind } from "./liveTranslation";
import { approvedNarrativeDecisions, narrativeIdentity, narrativeOverlayDecision, narrativeSourceVersion } from "./narrativeIdentity";
import { movedTerms, recordedTerms } from "./approvedTerms";
import { readLockedPages } from "./pageReviewStore";
import { narrativeOverlayApplies } from "./reviewTypes";
import { readReviewEntries } from "./reviewStore";
import { modelSuggestionItems } from "./fluencyReview";
import { readSegmentGlossaryTerms, readTranslationCoverageRows } from "./segmentStore";
import { readOpenApprovalChanges } from "./approvalChanges";
import { readUiTranslations } from "./uiTranslationStore";
import { presentTranslatorNoteSections, translatorNoteLocation, translatorNoteSectionLabel } from "./translatorNotes";
import {
  glossaryTermHref,
  INBOX_PAGE_SIZE,
  narrativeSegmentHref,
  translatorNoteHref,
  uiLabelHref,
  type InboxItem,
  type InboxReason,
} from "./reviewInboxTypes";
import type { ReviewEntry } from "./reviewTypes";
import {
  getInboxFindings,
  qaFindingItems,
  readerSuggestionItems,
  readQaExceptionKeys,
  resolveFindingLinks,
  type ReaderSuggestionRow,
} from "./reviewInboxFindings";

const INBOX_ORDER: Record<InboxReason, number> = {
  "reader-suggestion": 0,
  "segment-rejected": 1,
  "narrative-source-changed": 2,
  "ui-source-changed": 3,
  "narrative-recheck": 4,
  "narrative-glossary-changed": 5,
  "narrative-approval-changed": 6,
  "glossary-disagreement": 7,
  "leftover-latin": 8,
  "note-orphaned": 9,
  "model-suggestion": 10,
  "glossary-never-checked": 11,
};
export const INBOX_CHECKS: readonly InboxReason[] = (Object.keys(INBOX_ORDER) as InboxReason[]).sort((a, b) => INBOX_ORDER[a] - INBOX_ORDER[b]);

async function glossaryItems(locale: string): Promise<InboxItem[]> {
  return (await readGlossaryReviewRows(locale))
    .filter((row) => row.status === "approved" && row.review_provenance === "legacy_unverified")
    .map((row) => ({
      scope: "glossary",
      id: row.term,
      reason: "glossary-never-checked",
      english: row.term,
      live: row.target,
      where: row.kind,
      revision: row.revision,
      href: glossaryTermHref(locale, row.term),
      accept: { kind: "glossary-confirm", term: row.term, expectedRevision: row.revision },
    }));
}

async function uiItems(locale: string): Promise<InboxItem[]> {
  return (await readUiTranslations(locale, { approvedOnly: true }))
    .filter((row) => row.approved && row.status !== "draft" && (row.approved.source !== row.source || row.approved.context !== row.context))
    .map((row) => ({
      scope: "ui",
      id: row.id,
      reason: "ui-source-changed",
      english: row.source,
      live: row.compiledTarget,
      previous: { english: row.approved!.source, target: row.approved!.target },
      where: row.context,
      revision: String(row.revision),
      href: uiLabelHref(locale, row.id),
      accept: row.compiledTarget ? { kind: "ui-approve", id: row.id, expectedRevision: row.revision, target: row.compiledTarget } : null,
    }));
}

function recordOf(entry: ReviewEntry): { kind: unknown; slug: unknown } | null {
  try {
    const context: unknown = JSON.parse(entry.approved?.context ?? "");
    return context && typeof context === "object" ? (context as { kind: unknown; slug: unknown }) : null;
  } catch {
    return null;
  }
}

const KIND_LABEL: Record<TranslationRecordKind, string> = {
  article: "Substance", effect: "Effect", report: "Trip report", library: "Article", replication: "Replication", profile: "Profile",
};

async function narrativeItems(reads: PublicDataReadAdapter, locale: string): Promise<InboxItem[]> {
  const byRecord = new Map<string, { kind: TranslationRecordKind; slug: string; entries: ReviewEntry[] }>();
  for (const entry of await readReviewEntries(locale, "narrative")) {
    const record = recordOf(entry);
    if (!entry.approved || !(TRANSLATION_RECORD_KINDS as readonly unknown[]).includes(record?.kind) || typeof record?.slug !== "string") continue;
    const kind = record.kind as TranslationRecordKind;
    const key = `${kind}\u0000${record.slug}`;
    const group = byRecord.get(key) ?? { kind, slug: record.slug, entries: [] };
    group.entries.push(entry);
    byRecord.set(key, group);
  }
  if (byRecord.size === 0) return [];
  const [context, lockedPages] = await Promise.all([loadTranslationContext(locale), readLockedPages(locale)]);
  const locked = new Set(lockedPages.map((page) => `${page.kind}\u0000${page.slug}`));
  const items: InboxItem[] = [];
  for (const [key, { kind, slug, entries }] of byRecord) {
    const record = await readTranslationRecord(reads, kind, slug);
    if (!record) continue;
    const segments = segmentsOf({ ...record, slug }, kind);
    const sourceVersion = narrativeSourceVersion(segments);
    const byId = new Map(segments.map((segment) => [narrativeIdentity(kind, segment), segment]));
    const present = entries.filter((entry) => byId.has(entry.sourceId));
    const decisions = approvedNarrativeDecisions(kind, segments, new Map(present.map((entry) => [entry.sourceId, entry.approved!])));
    const machineTerms = await readSegmentGlossaryTerms(locale, present.map((entry) => byId.get(entry.sourceId)!.hash));
    const listed = present.flatMap((entry) => {
      const segment = byId.get(entry.sourceId)!;
      const decision = decisions.get(entry.sourceId) ?? "stale";
      if (entry.draft && narrativeOverlayDecision(kind, segments, segment, entry.draft) !== "stale") return [];
      const terms = decision === "apply" ? movedTerms(recordedTerms(entry.approved!.terms, machineTerms.get(segment.hash)), context, segment.source) : [];
      if (decision === "apply" && terms.length === 0) return [];
      return [{ entry, segment, decision, terms }];
    });
    const machine = new Map((await readTranslationCoverageRows(locale, listed.map(({ segment }) => segment.hash))).map((row) => [row.hash, row.target]));
    const pageLocked = locked.has(key);
    for (const { entry, segment, decision, terms } of listed) {
      const approved = entry.approved!;
      const humanShown = narrativeOverlayApplies(decision);
      const live = humanShown ? approved.target : (machine.get(segment.hash) ?? null);
      const reason = decision === "apply-recheck" ? "narrative-recheck" : decision === "apply" ? "narrative-glossary-changed" : "narrative-source-changed";
      const detail = decision === "apply-outdated"
        ? "Readers still see the approved wording. Correct it for the new English, then approve."
        : decision === "stale"
          ? segment.contextClass === "safety"
            ? "A safety section: readers see the machine translation of the new English, or the English itself, until a person approves again."
            : "Readers see the machine translation of the new English, or the English itself, until a person approves again."
          : undefined;
      items.push({
        scope: "narrative",
        id: entry.sourceId,
        reason,
        english: segment.source,
        live,
        ...(detail ? { detail } : {}),
        ...(approved.source === segment.source ? {} : { previous: { english: approved.source, target: approved.target } }),
        ...(terms.length ? { terms } : {}),
        ...(pageLocked ? { locked: true } : {}),
        where: `${KIND_LABEL[kind]} ${slug} · ${segment.path}${pageLocked ? " · locked page" : ""}`,
        revision: String(entry.revision),
        href: narrativeSegmentHref(locale, slug, entry.sourceId, kind),
        accept: live && decision !== "apply-outdated" ? { kind: "narrative-approve", recordKind: kind, slug, id: entry.sourceId, sourceVersion, expectedRevision: entry.revision, target: live } : null,
      });
    }
  }
  return items;
}

async function approvalChangeItems(locale: string, viewer: string | null): Promise<InboxItem[]> {
  if (!viewer) return [];
  return (await readOpenApprovalChanges(locale, viewer)).map((change) => {
    const mine = change.earlierApprover === viewer;
    const detail = mine
      ? `${change.actorName} approved different wording for a paragraph you approved. Your wording is kept in the paragraph's history; neither of you is the other's approver.`
      : `You changed wording that ${change.earlierApproverName} approved, and the difference is a glossary term. Both of you see this; settle it on the glossary row.`;
    return {
      scope: "narrative",
      id: `approval-change:${change.id}`,
      reason: "narrative-approval-changed",
      english: change.english,
      live: change.nextTarget,
      previous: { english: change.earlierSource, target: change.earlierTarget },
      detail: change.glossary.length ? `${detail} The difference is a glossary rendering: see the glossary row and its accepted variants.` : detail,
      ...(change.glossary.length ? { glossary: change.glossary.map((row) => ({ ...row, href: glossaryTermHref(locale, row.term) })) } : {}),
      where: `${KIND_LABEL[change.kind] ?? change.kind} ${change.slug} · ${change.field}`,
      revision: String(change.id),
      href: narrativeSegmentHref(locale, change.slug, change.sourceId, change.kind),
      accept: { kind: "approval-change-seen", id: change.id },
    };
  });
}

async function noteItems(reads: PublicDataReadAdapter, locale: string): Promise<InboxItem[]> {
  const items: InboxItem[] = [];
  const present = new Map<string, Set<string> | null>();
  for (const entry of await readReviewEntries(locale, "note")) {
    const location = translatorNoteLocation(entry), body = entry.approved?.target ?? entry.draft?.target;
    if (!location || !body) continue;
    if (!present.has(location.slug)) {
      const record = await readTranslationRecord(reads, "article", location.slug);
      present.set(location.slug, record ? presentTranslatorNoteSections(record) : null);
    }
    const sections = present.get(location.slug);
    if (!sections || sections.has(location.section)) continue;
    const label = translatorNoteSectionLabel(location.section);
    items.push({
      scope: "note", id: entry.sourceId, reason: "note-orphaned", english: label, live: null,
      previous: { english: label, target: body }, where: `${location.slug} · ${label}`, revision: String(entry.revision),
      href: translatorNoteHref(locale, location.slug, location.section), accept: null,
    });
  }
  return items;
}

async function findingItems(reads: PublicDataReadAdapter, locale: string): Promise<InboxItem[]> {
  const [findings, exceptions] = await Promise.all([getInboxFindings(reads, locale), readQaExceptionKeys(locale)]);
  return qaFindingItems(locale, findings, exceptions);
}

export type ReviewInboxOptions = {
  suggestions?: readonly ReaderSuggestionRow[] | null;
  reason?: InboxReason | null;
  viewer?: string | null;
};

export async function readReviewInbox(
  reads: PublicDataReadAdapter,
  locale: string,
  offset = 0,
  options: ReviewInboxOptions = {},
): Promise<{ items: InboxItem[]; total: number; checked: InboxReason[]; counts: Partial<Record<InboxReason, number>>; reason: InboxReason | null }> {
  const chinese = resolveLocale(locale).scriptGate === "simplified";
  const suggestions = options.suggestions ?? null;
  const scopes = await Promise.all([glossaryItems(locale), uiItems(locale), narrativeItems(reads, locale), findingItems(reads, locale), noteItems(reads, locale), modelSuggestionItems(reads, locale), approvalChangeItems(locale, options.viewer ?? null)]);
  const order = (item: InboxItem) => INBOX_ORDER[item.reason];
  const every = [...scopes.flat(), ...(suggestions ? readerSuggestionItems(locale, suggestions) : [])];
  const counts: Partial<Record<InboxReason, number>> = {};
  for (const item of every) counts[item.reason] = (counts[item.reason] ?? 0) + 1;
  const reason = options.reason ?? null;
  const all = every
    .filter((item) => !reason || item.reason === reason)
    .sort((a, b) => order(a) - order(b) || a.where.localeCompare(b.where) || a.id.localeCompare(b.id));
  const items = all.slice(offset, offset + INBOX_PAGE_SIZE);
  await resolveFindingLinks(reads, locale, items);
  const checked = INBOX_CHECKS.filter((check) => (check !== "leftover-latin" || chinese) && (check !== "reader-suggestion" || suggestions));
  return { items, total: all.length, checked, counts, reason };
}
