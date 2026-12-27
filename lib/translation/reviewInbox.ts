import "server-only";
import { getPostgresClient } from "@server/postgres/runtime/backend";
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
import { afterEditorResponse, EDITOR_WARM_START_SECONDS, sharedPackedEditorRead } from "./editorReadCache";
import { getPublicDataReadAdapter } from "../data/publicData.reads";
import {
  catchUpInboxFindings,
  getInboxFindings,
  hydrateFindingTexts,
  inboxFindingsKey,
  publishInboxFindings,
  publishLatestInboxFindings,
  qaFindingItems,
  readerSuggestionItems,
  readQaExceptionKeys,
  resolveFindingLinks,
  type InboxFindings,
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

export type ReviewInboxTiming = { fingerprint?: number; snapshot?: number; settle?: number; source?: "memory" | "recomposed" | "built" };

export type ReviewInboxOptions = {
  suggestions?: readonly ReaderSuggestionRow[] | null | Promise<readonly ReaderSuggestionRow[] | null>;
  reason?: InboxReason | null;
  viewer?: string | null;
  timing?: ReviewInboxTiming;
};

const SNAPSHOT_REFRESH_SECONDS = 600;
const RECORD_PUBLICATION_KINDS = ["article", "effect", "report", "library", "replication", "contributor", "substance-lists"];

export type InboxFingerprint = { fingerprint: string; findings: string; segments: string };

export async function readInboxFingerprints(locales: readonly string[]): Promise<Map<string, InboxFingerprint>> {
  const unique = [...new Set(locales)];
  const out = new Map<string, InboxFingerprint>();
  if (unique.length === 0) return out;
  const rows = await getPostgresClient().sql<InboxFingerprint & { locale: string }>(
    `WITH "locales" AS (
       SELECT l AS "locale" FROM UNNEST($1::text[]) AS l
     ),
     "shared" AS MATERIALIZED (
       SELECT
         (SELECT COUNT(*) || ':' || COALESCE(SUM(hashtextextended(t::text, 0)), 0) FROM "translationGlossaryTerms" t) AS "glossaryTerms",
         (SELECT COUNT(*) || ':' || COALESCE(SUM(hashtextextended("slug" || chr(31) || "hash", 0)), 0) FROM "translationRecordSegments") AS "recordLinks",
         (SELECT COUNT(*) || ':' || COALESCE(SUM("generation"), 0) FROM "publicCachePublications" WHERE "target"->>'kind' = ANY($2::text[])) AS "publications"
     ),
     "reviews" AS (
       SELECT e."locale",
         COUNT(*) || ':' || COALESCE(SUM(hashtextextended(e."scope" || chr(31) || e."source_id" || chr(31) || e."revision" || chr(31) || e."updated_at", 0)), 0) AS "all_v",
         COUNT(*) FILTER (WHERE e."scope" = 'narrative') || ':' || COALESCE(SUM(e."revision") FILTER (WHERE e."scope" = 'narrative'), 0) || ':' || COALESCE(MAX(e."updated_at") FILTER (WHERE e."scope" = 'narrative'), 0) AS "narrative_v"
       FROM "translationReviewEntries" e
       WHERE e."locale" = ANY($1::text[])
       GROUP BY e."locale"
     ),
     "glossary" AS (
       SELECT g."locale",
         COUNT(*) || ':' || COALESCE(SUM(hashtextextended(g::text, 0)), 0) AS "all_v",
         COUNT(*) FILTER (WHERE g."status" = 'approved') || ':' || COALESCE(SUM(hashtextextended(g::text, 0)) FILTER (WHERE g."status" = 'approved'), 0) AS "approved_v"
       FROM "translationGlossary" g
       WHERE g."locale" = ANY($1::text[])
       GROUP BY g."locale"
     ),
     "rejections" AS (
       SELECT j."locale",
         COUNT(*) || ':' || COALESCE(SUM(hashtextextended(j::text, 0)), 0) AS "v"
       FROM "translationRejections" j
       WHERE j."locale" = ANY($1::text[])
       GROUP BY j."locale"
     ),
     "pageReviews" AS (
       SELECT p."locale",
         COUNT(*) || ':' || COALESCE(SUM(hashtextextended(p::text, 0)), 0) AS "v"
       FROM "translationPageReviews" p
       WHERE p."locale" = ANY($1::text[])
       GROUP BY p."locale"
     ),
     "checkFindings" AS (
       SELECT f."locale",
         COUNT(*) || ':' || COALESCE(SUM(hashtextextended(f::text, 0)), 0) AS "v"
       FROM "translationCheckFindings" f
       WHERE f."locale" = ANY($1::text[])
       GROUP BY f."locale"
     ),
     "checkRuns" AS (
       SELECT "locale", COALESCE(MAX("finished_at"), 0)::text AS "v"
       FROM "translationCheckRuns"
       WHERE "locale" = ANY($1::text[]) AND "check_kind" = 'mechanical' AND "status" = 'done'
       GROUP BY "locale"
     ),
     "segPrompts" AS (
       SELECT "locale", string_agg("prompt_version" || '=' || "c"::text, ',' ORDER BY "prompt_version" COLLATE "C") AS "v"
       FROM (
         SELECT "locale", "prompt_version", COUNT(*) AS "c"
         FROM "translationSegments"
         WHERE "locale" = ANY($1::text[])
         GROUP BY "locale", "prompt_version"
       ) p
       GROUP BY "locale"
     ),
     "segUnstamped" AS (
       SELECT "locale", COUNT(*) AS "c"
       FROM "translationSegments"
       WHERE "locale" = ANY($1::text[]) AND "segment_version" IS NULL
       GROUP BY "locale"
     ),
     "segHistory" AS (
       SELECT loc."locale", COALESCE((SELECT MAX("id") FROM "translationSegmentHistory" h WHERE h."locale" = loc."locale"), 0) AS "id"
       FROM "locales" loc
     ),
     "seg" AS (
       SELECT loc."locale",
         COALESCE(sp."v", '') || ':' || COALESCE(su."c", 0) || ':' || shist."id" AS "v"
       FROM "locales" loc
       LEFT JOIN "segPrompts" sp ON sp."locale" = loc."locale"
       LEFT JOIN "segUnstamped" su ON su."locale" = loc."locale"
       JOIN "segHistory" shist ON shist."locale" = loc."locale"
     )
     SELECT
       loc."locale",
       concat_ws('|',
         COALESCE(r."all_v", '0:0'),
         COALESCE(g."all_v", '0:0'),
         sh."glossaryTerms",
         COALESCE(pr."v", '0:0'),
         COALESCE(cf."v", '0:0'),
         COALESCE(cr."v", '0'),
         seg."v",
         COALESCE(rej."v", '0:0'),
         sh."recordLinks",
         sh."publications"
       ) AS "fingerprint",
       concat_ws('|',
         COALESCE(g."approved_v", '0:0'),
         COALESCE(rej."v", '0:0'),
         sh."recordLinks",
         COALESCE(r."narrative_v", '0:0:0')
       ) AS "findings",
       seg."v" AS "segments"
     FROM "locales" loc
     CROSS JOIN "shared" sh
     LEFT JOIN "reviews" r ON r."locale" = loc."locale"
     LEFT JOIN "glossary" g ON g."locale" = loc."locale"
     LEFT JOIN "rejections" rej ON rej."locale" = loc."locale"
     LEFT JOIN "pageReviews" pr ON pr."locale" = loc."locale"
     LEFT JOIN "checkFindings" cf ON cf."locale" = loc."locale"
     LEFT JOIN "checkRuns" cr ON cr."locale" = loc."locale"
     JOIN "seg" ON seg."locale" = loc."locale"`,
    [unique, RECORD_PUBLICATION_KINDS],
  );
  for (const row of rows) {
    out.set(row.locale, { fingerprint: row.fingerprint ?? "", findings: row.findings ?? "", segments: row.segments ?? "" });
  }
  return out;
}

async function readInboxFingerprint(locale: string): Promise<InboxFingerprint> {
  const row = (await readInboxFingerprints([locale])).get(locale);
  return { fingerprint: row?.fingerprint ?? "", findings: row?.findings ?? "", segments: row?.segments ?? "" };
}

type SnapshotBase = { before: InboxItem[]; after: InboxItem[]; exceptions: string[] };
type Snapshot = {
  fingerprint: string;
  base: SnapshotBase;
  baseLoadedAt: number;
  findings: InboxFindings;
  findingItems: InboxItem[];
  items: InboxItem[];
  counts: Partial<Record<InboxReason, number>>;
  shown: WeakMap<InboxItem, Promise<boolean>>;
  linked: WeakMap<InboxItem, Promise<void>>;
};
type SnapshotEntry = { value?: Snapshot; pending?: { fingerprint: string; build: Promise<Snapshot> }; refreshUntil: number };
const snapshots = new WeakMap<PublicDataReadAdapter, Map<string, SnapshotEntry>>();
const REFRESH_ABANDON_MS = 10 * 60_000;
const REFRESH_RECHECK_MS = 45_000;

const order = (item: InboxItem) => INBOX_ORDER[item.reason];
const compareItems = (a: InboxItem, b: InboxItem) =>
  order(a) - order(b) || (a.priority ?? 1) - (b.priority ?? 1) || a.where.localeCompare(b.where) || a.id.localeCompare(b.id);

function countReasons(items: readonly InboxItem[], counts: Partial<Record<InboxReason, number>> = {}): Partial<Record<InboxReason, number>> {
  for (const item of items) counts[item.reason] = (counts[item.reason] ?? 0) + 1;
  return counts;
}

async function buildBase(reads: PublicDataReadAdapter, locale: string): Promise<SnapshotBase> {
  const [glossary, ui, narrative, notes, model, checks, exceptions] = await Promise.all([
    glossaryItems(locale), uiItems(locale), narrativeItems(reads, locale), noteItems(reads, locale), modelSuggestionItems(reads, locale), checkItems(locale),
    readQaExceptionKeys(locale),
  ]);
  return { before: [...glossary, ...ui, ...narrative], after: [...notes, ...model, ...checks], exceptions: [...exceptions] };
}

const sharedBase = sharedPackedEditorRead(
  async (locale: string, _fingerprint: string) => buildBase(getPublicDataReadAdapter(), locale),
  ["dev-translation-inbox-base-v1"],
  EDITOR_WARM_START_SECONDS,
);

function readBase(reads: PublicDataReadAdapter, locale: string, fingerprint: string): Promise<SnapshotBase> {
  return reads === getPublicDataReadAdapter() ? sharedBase(locale, fingerprint) : buildBase(reads, locale);
}

function compose(locale: string, fingerprint: string, base: SnapshotBase, findings: InboxFindings, previous?: Snapshot): Snapshot {
  const baseLoadedAt = previous?.base === base ? previous.baseLoadedAt : Date.now();
  const reuse = previous?.findings === findings && previous.base.exceptions.join("\u0000") === base.exceptions.join("\u0000");
  const findingItems = reuse ? previous.findingItems : qaFindingItems(locale, findings.findings, new Set(base.exceptions));
  const items = [...base.before, ...findingItems, ...base.after];
  const counts = countReasons(items);
  return { fingerprint, base, baseLoadedAt, findings, findingItems, items: items.sort(compareItems), counts, shown: previous?.shown ?? new WeakMap(), linked: previous?.linked ?? new WeakMap() };
}

async function buildSnapshot(reads: PublicDataReadAdapter, locale: string, print: InboxFingerprint): Promise<Snapshot> {
  const { fingerprint } = print;
  const [base, findings] = await Promise.all([readBase(reads, locale, fingerprint), getInboxFindings(reads, locale, print)]);
  return compose(locale, fingerprint, base, findings);
}

function snapshotEntry(reads: PublicDataReadAdapter, locale: string): SnapshotEntry {
  let byLocale = snapshots.get(reads);
  if (!byLocale) { byLocale = new Map(); snapshots.set(reads, byLocale); }
  let entry = byLocale.get(locale);
  if (!entry) { entry = { refreshUntil: 0 }; byLocale.set(locale, entry); }
  return entry;
}

function refreshSnapshot(reads: PublicDataReadAdapter, locale: string, entry: SnapshotEntry, fingerprint: string): void {
  if (Date.now() < entry.refreshUntil) return;
  entry.refreshUntil = Date.now() + REFRESH_ABANDON_MS;
  afterEditorResponse("Review inbox snapshot refresh", async () => {
    let done = false;
    try {
      const [base, findings] = await Promise.all([buildBase(reads, locale), getInboxFindings(reads, locale)]);
      const known = entry.value;
      if (known?.fingerprint === fingerprint && !entry.pending) entry.value = compose(locale, fingerprint, base, findings, known);
      done = true;
    } finally {
      entry.refreshUntil = done ? 0 : Date.now() + REFRESH_RECHECK_MS;
    }
  });
}

const baseIsOld = (snapshot: Snapshot) => Date.now() - snapshot.baseLoadedAt >= SNAPSHOT_REFRESH_SECONDS * 1000;

async function readSnapshot(reads: PublicDataReadAdapter, locale: string, print: InboxFingerprint, timing?: ReviewInboxTiming): Promise<Snapshot> {
  const { fingerprint } = print;
  const entry = snapshotEntry(reads, locale);
  const findings = entry.value?.fingerprint === fingerprint ? await catchUpInboxFindings(reads, locale, print) : undefined;
  const known = entry.value;
  if (known?.fingerprint === fingerprint) {
    let snapshot = known;
    if (findings && findings !== known.findings) {
      snapshot = compose(locale, fingerprint, known.base, findings, known);
      entry.value = snapshot;
    }
    if (baseIsOld(snapshot)) refreshSnapshot(reads, locale, entry, fingerprint);
    if (timing) timing.source = snapshot === known ? "memory" : "recomposed";
    return snapshot;
  }
  if (timing) timing.source = "built";
  if (entry.pending?.fingerprint !== fingerprint) {
    const build = buildSnapshot(reads, locale, print)
      .then((snapshot) => {
        if (entry.pending?.build === build) {
          entry.value = snapshot;
          if (baseIsOld(snapshot)) refreshSnapshot(reads, locale, entry, fingerprint);
        }
        return snapshot;
      })
      .finally(() => {
        if (entry.pending?.build === build) entry.pending = undefined;
      });
    entry.pending = { fingerprint, build };
  }
  return entry.pending!.build;
}

function forget(reads: PublicDataReadAdapter, locale: string, snapshot: Snapshot): void {
  const entry = snapshotEntry(reads, locale);
  if (entry.value === snapshot) entry.value = undefined;
}

async function settlePage(reads: PublicDataReadAdapter, locale: string, snapshot: Snapshot, page: readonly InboxItem[]): Promise<InboxItem[]> {
  const unread = page.filter((item) => !snapshot.shown.has(item));
  if (unread.length) {
    const kept = hydrateFindingTexts(locale, unread).then((items) => new Set(items));
    for (const item of unread) snapshot.shown.set(item, kept.then((items) => items.has(item)));
  }
  const unlinked = page.filter((item) => !snapshot.linked.has(item));
  if (unlinked.length) {
    const resolved = resolveFindingLinks(reads, locale, unlinked);
    for (const item of unlinked) snapshot.linked.set(item, resolved);
  }
  const [shown] = await Promise.all([
    Promise.all(page.map((item) => snapshot.shown.get(item)!)),
    Promise.all(page.map((item) => snapshot.linked.get(item))),
  ]);
  return page.filter((_, index) => shown[index]);
}

export type InboxWarmOutcome = { state: string; rebuilt: boolean; scanned: boolean };

export async function warmReviewInbox(locale: string, warmedState?: string, preRead?: InboxFingerprint): Promise<InboxWarmOutcome> {
  const reads = getPublicDataReadAdapter();
  const print = preRead ?? await readInboxFingerprint(locale);
  const state = `${print.fingerprint}|${await inboxFindingsKey(reads, locale, print)}`;
  if (state === warmedState) {
    await publishLatestInboxFindings(locale);
    return { state, rebuilt: false, scanned: false };
  }
  const { scanned } = await publishInboxFindings(locale, print);
  const snapshot = await readSnapshot(reads, locale, print, {});
  try {
    await settlePage(reads, locale, snapshot, snapshot.items.slice(0, INBOX_PAGE_SIZE));
  } catch (error) {
    forget(reads, locale, snapshot);
    throw error;
  }
  await publishLatestInboxFindings(locale);
  return { state, rebuilt: true, scanned };
}

export async function readReviewInbox(
  reads: PublicDataReadAdapter,
  locale: string,
  offset = 0,
  options: ReviewInboxOptions = {},
): Promise<{ items: InboxItem[]; total: number; checked: InboxReason[]; counts: Partial<Record<InboxReason, number>>; reason: InboxReason | null }> {
  const timing = options.timing;
  const started = performance.now();
  const fingerprintRead = readInboxFingerprint(locale).then((value) => {
    if (timing) timing.fingerprint = performance.now() - started;
    return value;
  });
  const [print, approvals, suggestions] = await Promise.all([
    fingerprintRead,
    approvalChangeItems(locale, options.viewer ?? null),
    Promise.resolve(options.suggestions ?? null),
  ]);
  const snapshotStarted = performance.now();
  const snapshot = await readSnapshot(reads, locale, print, timing);
  const settleStarted = performance.now();
  if (timing) timing.snapshot = settleStarted - snapshotStarted;
  const extra = [...approvals, ...(suggestions ? readerSuggestionItems(locale, suggestions) : [])];
  const counts = countReasons(extra, { ...snapshot.counts });
  extra.sort(compareItems);
  const reason = options.reason ?? null;
  const all = [...snapshot.items, ...extra]
    .filter((item) => !reason || item.reason === reason)
    .sort((a, b) => order(a) - order(b));
  const page = all.slice(offset, offset + INBOX_PAGE_SIZE);
  let items: InboxItem[];
  try {
    items = await settlePage(reads, locale, snapshot, page);
  } catch (error) {
    forget(reads, locale, snapshot);
    throw error;
  }
  if (timing) timing.settle = performance.now() - settleStarted;
  if (items.length < page.length) {
    const kept = new Set(items);
    for (const item of page) if (!kept.has(item)) counts[item.reason] = Math.max(0, (counts[item.reason] ?? 1) - 1);
  }
  const chinese = resolveLocale(locale).scriptGate === "simplified";
  const checked = INBOX_CHECKS.filter((check) => (check !== "leftover-latin" || chinese) && (check !== "reader-suggestion" || suggestions));
  return { items, total: all.length - (page.length - items.length), checked, counts, reason };
}
