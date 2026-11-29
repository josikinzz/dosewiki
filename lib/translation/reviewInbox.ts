import "server-only";
import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { resolveLocale } from "../../scripts/translation/locales.mjs";
import { readGlossaryReviewRows } from "./glossaryReview";
import { loadTranslationContext, readTranslationRecord, segmentsOf, TRANSLATION_RECORD_KINDS, type TranslationRecordKind } from "./liveTranslation";
import { narrativeOverlayDecision, narrativeSourceVersion, resolvePageNarratives, type ResolvedNarrative } from "./narrativeIdentity";
import { movedTerms, recordedTerms } from "./approvedTerms";
import { readLockedPages } from "./pageReviewStore";
import { narrativeOverlayApplies } from "./reviewTypes";
import { readReviewEntries } from "./reviewStore";
import { modelSuggestionItems } from "./fluencyReview";
import { readCheckGroups } from "./consistencyChecks";
import { readSegmentGlossaryTerms, readTranslationCoverageRows } from "./segmentStore";
import { readOpenApprovalChanges } from "./approvalChanges";
import { readUiTranslations } from "./uiTranslationStore";
import { presentTranslatorNoteSections, translatorNoteLocation, translatorNoteSectionLabel } from "./translatorNotes";
import {
  glossaryTermHref,
  INBOX_PAGE_SIZE,
  narrativeSegmentHref,
  styleGuideHref,
  translatorNoteHref,
  uiLabelHref,
  type InboxItem,
  type InboxReason,
} from "./reviewInboxTypes";
import type { ReviewEntry, ReviewSnapshot } from "./reviewTypes";
import {
  getInboxFindings,
  hydrateFindingTexts,
  qaFindingItems,
  readerSuggestionItems,
  readQaExceptionKeys,
  resolveFindingLinks,
  type ReaderSuggestionRow,
} from "./reviewInboxFindings";

const INBOX_ORDER: Record<InboxReason, number> = {
  "safety-check": 0,
  "reader-suggestion": 1,
  "segment-rejected": 2,
  "narrative-source-changed": 3,
  "narrative-locked-new": 4,
  "ui-source-changed": 5,
  "narrative-recheck": 6,
  "narrative-glossary-changed": 7,
  "narrative-approval-changed": 8,
  "glossary-disagreement": 9,
  "leftover-latin": 10,
  "note-orphaned": 11,
  "model-suggestion": 12,
  "style-check": 13,
  "glossary-never-checked": 14,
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

const RECORD_READS = 2;
async function readRecords<T>(pages: readonly T[], read: (page: T) => Promise<object | null>): Promise<(object | null)[]> {
  const out: (object | null)[] = new Array(pages.length).fill(null);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(RECORD_READS, pages.length) }, async () => {
    while (next < pages.length) {
      const index = next++;
      out[index] = await read(pages[index]);
    }
  }));
  return out;
}

type Listed = { kind: TranslationRecordKind; slug: string; sourceVersion: string; locked: boolean; resolved: ResolvedNarrative<ReviewSnapshot>; entry: ReviewEntry | undefined };

async function narrativeItems(reads: PublicDataReadAdapter, locale: string): Promise<InboxItem[]> {
  const [all, lockedPages] = await Promise.all([readReviewEntries(locale, "narrative"), readLockedPages(locale)]);
  const pages = new Map<string, { kind: TranslationRecordKind; slug: string }>();
  const approvedAll = new Map<string, ReviewSnapshot>();
  for (const entry of all) {
    if (!entry.approved || typeof entry.approved !== "object") continue;
    approvedAll.set(entry.sourceId, entry.approved);
    const record = recordOf(entry);
    if (!(TRANSLATION_RECORD_KINDS as readonly unknown[]).includes(record?.kind) || typeof record?.slug !== "string") continue;
    pages.set(`${record.kind}\u0000${record.slug}`, { kind: record.kind as TranslationRecordKind, slug: record.slug });
  }
  const locked = new Set<string>();
  for (const page of lockedPages) {
    if (!(TRANSLATION_RECORD_KINDS as readonly string[]).includes(page.kind)) continue;
    const key = `${page.kind}\u0000${page.slug}`;
    locked.add(key);
    pages.set(key, { kind: page.kind as TranslationRecordKind, slug: page.slug });
  }
  if (pages.size === 0) return [];
  const chosen = [...pages.entries()];
  const [context, records] = await Promise.all([loadTranslationContext(locale), readRecords(chosen, ([, page]) => readTranslationRecord(reads, page.kind, page.slug))]);
  const entries = new Map(all.map((entry) => [entry.sourceId, entry]));
  const listed: Listed[] = [];
  chosen.forEach(([key, { kind, slug }], index) => {
    const record = records[index];
    if (!record) return;
    const segments = segmentsOf({ ...record, slug }, kind);
    const sourceVersion = narrativeSourceVersion(segments);
    const pageLocked = locked.has(key);
    for (const resolved of resolvePageNarratives(kind, segments, approvedAll)) {
      const entry = entries.get(resolved.id);
      const applies = narrativeOverlayApplies(resolved.decision);
      if (!resolved.approved && !pageLocked) continue;
      const drafting = entry?.draft && narrativeOverlayDecision(kind, segments, resolved.segment, entry.draft) !== "stale";
      if (drafting && (applies || !pageLocked)) continue;
      listed.push({ kind, slug, sourceVersion, locked: pageLocked, resolved, entry });
    }
  });
  const hashes = [...new Set(listed.map(({ resolved }) => resolved.segment.hash))];
  const [machineRows, machineTerms] = await Promise.all([readTranslationCoverageRows(locale, hashes), readSegmentGlossaryTerms(locale, hashes)]);
  const machine = new Map(machineRows.map((row) => [row.hash, row.target]));
  const items: InboxItem[] = [];
  for (const { kind, slug, sourceVersion, locked: pageLocked, resolved, entry } of listed) {
    const { segment, decision, approved, id } = resolved;
    const terms = decision === "apply" && approved ? movedTerms(recordedTerms(approved.terms, machineTerms.get(segment.hash)), context, segment.source) : [];
    if (decision === "apply" && terms.length === 0) continue;
    const humanShown = narrativeOverlayApplies(decision);
    const shownMachine = machine.get(segment.hash)?.trim() ? machine.get(segment.hash)! : null;
    const live = humanShown && approved ? approved.target : shownMachine;
    const reason: InboxReason = decision === "apply-recheck" ? "narrative-recheck" : decision === "apply" ? "narrative-glossary-changed" : decision === "stale" ? "narrative-source-changed" : "narrative-locked-new";
    const fallback = segment.contextClass === "safety" ? "A safety section: readers see" : "Readers see";
    const detail = decision === "stale"
      ? `${fallback} the machine translation of the new English, or the English itself, and the page is not counted as reviewed until a person approves again. Accept approves the earlier wording for the new English.`
      : decision === null
        ? `No person has approved this paragraph on a locked page. ${fallback} the machine translation, or the English itself.`
        : undefined;
    const acceptTarget = decision === "stale" && approved ? approved.target : live;
    items.push({
      scope: "narrative",
      id,
      reason,
      english: segment.source,
      live,
      ...(detail ? { detail } : {}),
      ...(approved && approved.source !== segment.source ? { previous: { english: approved.source, target: approved.target } } : {}),
      ...(terms.length ? { terms } : {}),
      ...(pageLocked ? { locked: true } : {}),
      priority: segment.contextClass === "safety" ? 0 : 1,
      where: `${KIND_LABEL[kind]} ${slug} · ${segment.path}${pageLocked ? " · locked page" : ""}`,
      revision: String(entry?.revision ?? 0),
      href: narrativeSegmentHref(locale, slug, id, kind),
      accept: acceptTarget ? { kind: "narrative-approve", recordKind: kind, slug, id, sourceVersion, expectedRevision: entry?.revision ?? 0, target: acceptTarget } : null,
    });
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

async function checkItems(locale: string): Promise<InboxItem[]> {
  return (await readCheckGroups(locale)).map((group) => {
    const parts = [group.machine ? `${group.machine} machine` : "", group.approved ? `${group.approved} approved` : ""].filter(Boolean).join(", ");
    const safety = group.safety ? ` · ${group.safety} in safety sections` : "";
    const reopened = group.reopened ? ` · ${group.reopened} still wrong after retranslation` : "";
    return {
      scope: "check",
      id: `check:${group.ruleId}`,
      reason: group.safetyKind ? "safety-check" : "style-check",
      english: group.label,
      live: group.sample[0]?.target ?? null,
      detail: `${group.count} ${group.count === 1 ? "paragraph" : "paragraphs"} (${parts})${safety}${reopened}${group.rule ? ` · style guide rule ${group.rule}` : ""}`,
      group,
      priority: group.safety ? 0 : 1,
      where: "Style guide check",
      revision: group.digest,
      href: styleGuideHref(locale),
      accept: null,
    };
  });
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
  const scopes = await Promise.all([glossaryItems(locale), uiItems(locale), narrativeItems(reads, locale), findingItems(reads, locale), noteItems(reads, locale), modelSuggestionItems(reads, locale), checkItems(locale), approvalChangeItems(locale, options.viewer ?? null)]);
  const order = (item: InboxItem) => INBOX_ORDER[item.reason];
  const every = [...scopes.flat(), ...(suggestions ? readerSuggestionItems(locale, suggestions) : [])];
  const counts: Partial<Record<InboxReason, number>> = {};
  for (const item of every) counts[item.reason] = (counts[item.reason] ?? 0) + 1;
  const reason = options.reason ?? null;
  const all = every
    .filter((item) => !reason || item.reason === reason)
    .sort((a, b) => order(a) - order(b) || (a.priority ?? 1) - (b.priority ?? 1) || a.where.localeCompare(b.where) || a.id.localeCompare(b.id));
  const page = all.slice(offset, offset + INBOX_PAGE_SIZE);
  const items = await hydrateFindingTexts(locale, page);
  if (items.length < page.length) {
    const kept = new Set(items);
    for (const item of page) if (!kept.has(item)) counts[item.reason] = Math.max(0, (counts[item.reason] ?? 1) - 1);
  }
  await resolveFindingLinks(reads, locale, items);
  const checked = INBOX_CHECKS.filter((check) => (check !== "leftover-latin" || chinese) && (check !== "reader-suggestion" || suggestions));
  return { items, total: all.length - (page.length - items.length), checked, counts, reason };
}
