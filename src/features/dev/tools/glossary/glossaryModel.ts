import type { GlossaryCollision, GlossaryStatus } from "@server/translation/glossary";
import type { GlossaryGloss } from "@server/translation/glossaryGloss";
import type { ReviewReason } from "@server/translation/reviewReason";
import type { GlossaryDetailsPatch, GlossaryImpactResponse, GlossaryListResponse, GlossaryProgressResponse, GlossaryRetranslation, GlossaryRowPatch, MainRunSpendResponse, ReapplyResponse, ReapplyScope, RetranslateResponse } from "@/lib/glossary/glossaryApiTypes";
import { glossaryLanguage } from "@/features/language-glossary/languageGlossary";
import { devFetch } from "@/features/dev/tools/devFetch";
import { isWriteFreezeRefusal } from "@/features/dev/components/writeFreezeRefusal";
import { EMPTY_GLOSSARY_DETAILS, GLOSSARY_DETAIL_LIMITS, sameGlossaryDetails, type GlossaryDetails, type MatchCase } from "@server/translation/glossaryDetails";

export type GlossaryRow = GlossaryListResponse["rows"][number];

export const isLiveUnchecked = (row: GlossaryRow) => row.status === "approved" && row.review_provenance === "legacy_unverified";

export const needsReview = (row: GlossaryRow) => row.status === "draft" || isLiveUnchecked(row);

export type ReviewCounts = { drafts: number; unchecked: number; approved: number };

export function reviewCounts(rows: readonly GlossaryRow[]): ReviewCounts {
  const counts: ReviewCounts = { drafts: 0, unchecked: 0, approved: 0 };
  for (const row of rows) {
    if (row.status === "draft") counts.drafts += 1;
    else if (isLiveUnchecked(row)) counts.unchecked += 1;
    else counts.approved += 1;
  }
  return counts;
}

export function standingLabel({ drafts, unchecked }: Pick<ReviewCounts, "drafts" | "unchecked">): string | null {
  const parts = [drafts > 0 ? `${drafts} ${STATE_WORD.draft}` : null, unchecked > 0 ? `${unchecked} live, never checked` : null].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(" · ") : null;
}

export type GlossaryList = GlossaryListResponse;
export type GlossaryProgress = GlossaryProgressResponse;
export type { GlossaryDetailsPatch, GlossaryRowPatch };

export type GlossaryDetailsForm = { variants: string; usageNote: string; reference: string; labelOnly: boolean; matchCase: MatchCase };

export const MATCH_CASE_LABEL: Record<MatchCase, string> = { auto: "Automatic", exact: "Exact case", any: "Any case" };

export function detailsOfRow(row: Pick<GlossaryRow, "variants" | "usage_note" | "reference" | "label_only" | "match_case">): GlossaryDetails {
  return { variants: [...(row.variants ?? [])], usageNote: row.usage_note ?? "", reference: row.reference ?? "", labelOnly: row.label_only === true, matchCase: row.match_case ?? "auto" };
}

export function detailsForm(details: GlossaryDetails): GlossaryDetailsForm {
  return { variants: details.variants.join("\n"), usageNote: details.usageNote, reference: details.reference, labelOnly: details.labelOnly, matchCase: details.matchCase };
}

export function formVariants(form: GlossaryDetailsForm, target: string): string[] {
  const standard = target.trim();
  const variants: string[] = [];
  for (const line of form.variants.split(/\r?\n/)) {
    const variant = line.trim();
    if (variant && variant !== standard && !variants.includes(variant)) variants.push(variant);
  }
  return variants;
}

export function detailsPatch(form: GlossaryDetailsForm, row: GlossaryRow, target: string): GlossaryDetailsPatch {
  const saved = detailsOfRow(row);
  const patch: GlossaryDetailsPatch = {};
  const variants = formVariants(form, target);
  const savedVariants = saved.variants.filter((variant) => variant !== target.trim());
  if (variants.length !== savedVariants.length || variants.some((variant, index) => variant !== savedVariants[index])) patch.variants = variants;
  if (form.usageNote.trim() !== saved.usageNote) patch.usageNote = form.usageNote.trim();
  if (form.reference.trim() !== saved.reference) patch.reference = form.reference.trim();
  if (form.labelOnly !== saved.labelOnly) patch.labelOnly = form.labelOnly;
  if (form.matchCase !== saved.matchCase) patch.matchCase = form.matchCase;
  return patch;
}

export function detailsProblem(form: GlossaryDetailsForm, target: string): string | null {
  const variants = formVariants(form, target);
  if (variants.length > GLOSSARY_DETAIL_LIMITS.variants) return `Keep at most ${GLOSSARY_DETAIL_LIMITS.variants} accepted variants; this has ${variants.length}.`;
  if (variants.some((variant) => variant.length > GLOSSARY_DETAIL_LIMITS.variantChars)) return `An accepted variant can be at most ${GLOSSARY_DETAIL_LIMITS.variantChars} characters.`;
  if (form.usageNote.trim().length > GLOSSARY_DETAIL_LIMITS.usageNoteChars) return `The usage note can be at most ${GLOSSARY_DETAIL_LIMITS.usageNoteChars} characters.`;
  if (form.reference.trim().length > GLOSSARY_DETAIL_LIMITS.referenceChars) return `The source can be at most ${GLOSSARY_DETAIL_LIMITS.referenceChars} characters.`;
  return null;
}

export function detailsChanges(next: GlossaryDetails, live: GlossaryDetails | null): string[] {
  const before = live ?? EMPTY_GLOSSARY_DETAILS;
  if (sameGlossaryDetails(next, before)) return [];
  const changes: string[] = [];
  const added = next.variants.filter((variant) => !before.variants.includes(variant)).length;
  const removed = before.variants.filter((variant) => !next.variants.includes(variant)).length;
  if (added) changes.push(`+ ${count(added, "variant")}`);
  if (removed) changes.push(`- ${count(removed, "variant")}`);
  if (next.labelOnly !== before.labelOnly) changes.push(next.labelOnly ? "label only" : "no longer label only");
  if (next.matchCase !== before.matchCase) changes.push(`letter case: ${MATCH_CASE_LABEL[next.matchCase].toLowerCase()}`);
  if (next.usageNote !== before.usageNote) changes.push(!before.usageNote ? "usage note added" : !next.usageNote ? "usage note removed" : "usage note changed");
  if (next.reference !== before.reference) changes.push(!before.reference ? "source added" : !next.reference ? "source removed" : "source changed");
  return changes;
}

export function applyRowPatch(list: GlossaryList, patch: GlossaryRowPatch): GlossaryList {
  const written = new Map(patch.rows.map((row) => [row.term, row]));
  return { ...list, rows: list.rows.map((row) => written.get(row.term) ?? row), pending: patch.pending };
}

export type GlossaryStatusFilter = "all" | "draft" | "unchecked" | "approved";

export type GlossaryFilters = {
  status: GlossaryStatusFilter;
  search: string;
};

export const DEFAULT_FILTERS: GlossaryFilters = { status: "all", search: "" };

export const STATE_WORD: Record<GlossaryStatus, string> = { draft: "unreviewed", approved: "approved" };

export function languageLabel(code: string): string {
  const language = glossaryLanguage(code);
  if (!language) return code;
  return language.nativeName && language.nativeName !== language.name ? `${language.nativeName} (${language.name})` : language.name;
}

export function count(n: number, noun: string, plural = noun + "s"): string {
  return `${n} ${n === 1 ? noun : plural}`;
}

export { GLOSSARY_CATEGORIES, kindLabel } from "@/lib/glossary/glossaryCategories";
import { GLOSSARY_CATEGORIES, OTHER_CATEGORY, categoryForKind, type GlossaryCategory } from "@/lib/glossary/glossaryCategories";

export type GlossaryGroup = { category: GlossaryCategory; rows: GlossaryRow[]; draftCount: number; uncheckedCount: number };

export function groupRows(rows: readonly GlossaryRow[]): GlossaryGroup[] {
  const buckets: Record<string, GlossaryRow[]> = {};
  for (const row of rows) {
    const category = categoryForKind(row.kind);
    (buckets[category.id] ??= []).push(row);
  }
  return [...GLOSSARY_CATEGORIES, OTHER_CATEGORY]
    .filter((category) => category.id in buckets)
    .map((category) => {
      const grouped = buckets[category.id];
      const counts = reviewCounts(grouped);
      return { category, rows: grouped, draftCount: counts.drafts, uncheckedCount: counts.unchecked };
    });
}

export function filterRows(rows: readonly GlossaryRow[], filters: GlossaryFilters): GlossaryRow[] {
  const needle = filters.search.trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.status === "draft" && row.status !== "draft") return false;
    if (filters.status === "unchecked" && !isLiveUnchecked(row)) return false;
    if (filters.status === "approved" && (row.status !== "approved" || isLiveUnchecked(row))) return false;
    if (needle && !row.term.toLowerCase().includes(needle) && !row.target.toLowerCase().includes(needle) && !(row.variants ?? []).some((variant) => variant.toLowerCase().includes(needle))) return false;
    return true;
  });
}

const GLOSSARY_CSV_COLUMNS = ["term", "target", "kind", "status"] as const;
const GLOSSARY_DETAIL_COLUMNS = ["variants", "usage_note", "reference", "label_only", "match_case"] as const;
const GLOSSARY_EXPORT_COLUMNS = [...GLOSSARY_CSV_COLUMNS, "gloss", ...GLOSSARY_DETAIL_COLUMNS] as const;

export const GLOSSARY_CSV_VARIANT_SEPARATOR = " | ";

const CSV_BOM = "\uFEFF";

export type GlossaryCsvRow = { term: string; target: string; kind: string; status: string; details?: GlossaryDetailsPatch };

type GlossaryCsvExportRow = Pick<GlossaryRow, "term" | "target" | "kind" | "status"> & Partial<Pick<GlossaryRow, "variants" | "usage_note" | "reference" | "label_only" | "match_case">>;

export class GlossaryCsvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GlossaryCsvError";
  }
}

function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function exportCell(row: GlossaryCsvExportRow, column: (typeof GLOSSARY_EXPORT_COLUMNS)[number], glosses: Readonly<Record<string, string>>): string {
  if (column === "gloss") return glosses[row.term] ?? "";
  if (column === "variants") return (row.variants ?? []).join(GLOSSARY_CSV_VARIANT_SEPARATOR);
  if (column === "usage_note") return row.usage_note ?? "";
  if (column === "reference") return row.reference ?? "";
  if (column === "label_only") return row.label_only ? "true" : "";
  if (column === "match_case") return row.match_case && row.match_case !== "auto" ? row.match_case : "";
  return row[column];
}

export function glossaryToCsv(
  rows: readonly GlossaryCsvExportRow[],
  glosses: Readonly<Record<string, string>>,
): string {
  const lines = [GLOSSARY_EXPORT_COLUMNS.join(",")];
  for (const row of rows) lines.push(GLOSSARY_EXPORT_COLUMNS.map((column) => csvField(exportCell(row, column, glosses))).join(","));
  return CSV_BOM + lines.join("\r\n") + "\r\n";
}

function csvLabelOnly(value: string, line: number): boolean {
  const folded = value.toLowerCase();
  if (folded === "true") return true;
  if (folded === "" || folded === "false") return false;
  throw new GlossaryCsvError(`Line ${line} has label_only "${value}"; write true or leave it empty.`);
}

function csvMatchCase(value: string, line: number): MatchCase {
  const folded = value.toLowerCase();
  if (folded === "") return "auto";
  if (folded === "auto" || folded === "exact" || folded === "any") return folded;
  throw new GlossaryCsvError(`Line ${line} has match_case "${value}"; write exact, any, auto or leave it empty.`);
}

function csvRecords(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; } else quoted = false;
      } else field += char;
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      record.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      record.push(field);
      records.push(record);
      record = [];
      field = "";
    } else field += char;
  }
  if (field.length > 0 || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  return records;
}

export function parseGlossaryCsv(text: string): GlossaryCsvRow[] {
  const records = csvRecords(text.startsWith(CSV_BOM) ? text.slice(1) : text);
  const header = records.shift()?.map((name) => name.trim().toLowerCase()) ?? [];
  const column = Object.fromEntries([...GLOSSARY_CSV_COLUMNS, ...GLOSSARY_DETAIL_COLUMNS].map((name) => [name, header.indexOf(name)])) as Record<(typeof GLOSSARY_CSV_COLUMNS)[number] | (typeof GLOSSARY_DETAIL_COLUMNS)[number], number>;
  if (column.term < 0 || column.target < 0) {
    throw new GlossaryCsvError(`The first line must name the columns, at least "term" and "target" (the export writes ${GLOSSARY_CSV_COLUMNS.join(",")}).`);
  }
  const cell = (record: string[], index: number) => (index >= 0 ? (record[index] ?? "").trim() : "");
  const rows: GlossaryCsvRow[] = [];
  records.forEach((record, offset) => {
    if (record.every((value) => value.trim() === "")) return;
    const term = cell(record, column.term);
    if (!term) throw new GlossaryCsvError(`Line ${offset + 2} has no term.`);
    const details: GlossaryDetailsPatch = {};
    if (column.variants >= 0) details.variants = cell(record, column.variants).split("|").map((value) => value.trim()).filter(Boolean);
    if (column.usage_note >= 0) details.usageNote = cell(record, column.usage_note);
    if (column.reference >= 0) details.reference = cell(record, column.reference);
    if (column.label_only >= 0) details.labelOnly = csvLabelOnly(cell(record, column.label_only), offset + 2);
    if (column.match_case >= 0) details.matchCase = csvMatchCase(cell(record, column.match_case), offset + 2);
    rows.push({ term, target: cell(record, column.target), kind: cell(record, column.kind), status: cell(record, column.status), ...(Object.keys(details).length ? { details } : {}) });
  });
  return rows;
}

const BASE_PATH = "/api/dev/translation-glossary";

export class GlossaryLocaleDenied extends Error {
  constructor(message: string, readonly locale: string, readonly allowedLocales: readonly string[]) {
    super(message);
    this.name = "GlossaryLocaleDenied";
  }
}

export class GlossaryWriteRefusal extends Error {
  constructor(message: string, readonly frozen: boolean, readonly conflict: boolean) {
    super(message);
    this.name = "GlossaryWriteRefusal";
  }
}

export function describeWriteRefusal(error: unknown, fallback: string): { message: string; frozen: boolean; conflict: boolean } {
  const message = error instanceof Error ? error.message : fallback;
  const code = error && typeof error === "object" ? (error as { code?: unknown }).code : undefined;
  const frozen = (error instanceof GlossaryWriteRefusal && error.frozen) || code === "DATA_WRITES_FROZEN";
  const conflict = (error instanceof GlossaryWriteRefusal && error.conflict) || code === "TRANSLATION_REVIEW_CONFLICT";
  return { message: frozen ? "Writes are paused, so that was not saved." : message, frozen, conflict };
}

export class GlossaryReviewCollision extends Error {
  constructor(message: string, readonly collisions: GlossaryCollision[], readonly collisionConfirmation: string) {
    super(message);
    this.name = "GlossaryReviewCollision";
  }
}

export async function fetchGlossary(locale: string | null, includeUsage = false): Promise<GlossaryList> {
  const params = new URLSearchParams();
  if (locale) params.set("locale", locale);
  params.set("includeUsage", includeUsage ? "1" : "0");
  const url = `${BASE_PATH}${params.size ? `?${params}` : ""}`;
  const payload = await requestJson(url, { cache: "no-store" }, {
    network: "Network error while loading the glossary.",
    failure: "Unable to load the glossary.",
  });
  return payload as unknown as GlossaryList;
}

export async function fetchGlossaryProgress(locale: string, promptVersion: string): Promise<GlossaryProgress> {
  const params = new URLSearchParams({ locale, progress: "1", promptVersion });
  const payload = await requestJson(`${BASE_PATH}?${params}`, { cache: "no-store" }, {
    network: "Network error while refreshing progress.",
    failure: "Unable to refresh progress.",
  });
  return payload as unknown as GlossaryProgress;
}

function rowPatchOf(payload: Record<string, unknown>): GlossaryRowPatch | null {
  return Array.isArray(payload.rows) && Array.isArray(payload.pending) ? { rows: payload.rows as GlossaryRow[], pending: payload.pending as string[] } : null;
}

export type GlossaryWrite = { terms: string[]; patch: GlossaryRowPatch | null; retranslation?: GlossaryRetranslation | null };

export type GlossaryTermImpact = { segments: number; pages: number; linked: boolean };

export type GlossaryImpactMap = Readonly<Record<string, GlossaryTermImpact>>;

export function impactForTerm(impacts: GlossaryImpactMap | null, term: string): GlossaryTermImpact | undefined {
  return impacts && Object.prototype.hasOwnProperty.call(impacts, term) ? impacts[term] : undefined;
}

export function impactSentence(impact: GlossaryTermImpact, lead = "Approving"): string {
  if (impact.segments === 0) return `${lead} retranslates no stored paragraphs.`;
  return `${lead} retranslates ${count(impact.segments, "stored paragraph")} on ${count(impact.pages, "page")}; every other paragraph keeps its translation.`;
}

export function retranslationNote(outcome: GlossaryRetranslation | null | undefined): string {
  if (!outcome) return "";
  if (outcome.status === "pending") return ` ${outcome.reason}`;
  const locked = outcome.lockedPages ? ` ${count(outcome.lockedPages, "locked page")} kept ${outcome.lockedPages === 1 ? "its" : "their"} wording and went to the Inbox instead.` : "";
  if (outcome.segments === 0) return ` No stored paragraph needed retranslating.${locked}`;
  return ` Retranslating ${count(outcome.segments, "paragraph")} on ${count(outcome.pages, "page")} in the background.${locked}`;
}

export async function fetchGlossaryImpact(locale: string, terms?: readonly string[]): Promise<GlossaryImpactResponse> {
  const params = new URLSearchParams({ locale });
  for (const term of terms ?? []) params.append("term", term);
  const payload = await requestJson(`${BASE_PATH}/impact?${params}`, { cache: "no-store" }, {
    network: "Network error while estimating the retranslation.",
    failure: "Unable to estimate the retranslation.",
  });
  const validCounts = (value: unknown) => {
    if (!value || typeof value !== "object") return false;
    const { segments, pages } = value as Record<string, unknown>;
    return [segments, pages].every((n) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0);
  };
  const estimates = payload.terms;
  if (payload.locale !== locale || typeof payload.linked !== "boolean" || !validCounts(payload.total)
    || !estimates || typeof estimates !== "object" || Array.isArray(estimates)
    || !Object.values(estimates).every(validCounts)
    || terms?.some((term) => !Object.prototype.hasOwnProperty.call(estimates, term))) {
    throw new Error("Unable to estimate the retranslation.");
  }
  return payload as unknown as GlossaryImpactResponse;
}

export function impactMapOf(response: GlossaryImpactResponse): GlossaryImpactMap {
  return Object.fromEntries(Object.entries(response.terms).map(([term, impact]) => [term, { ...impact, linked: response.linked }]));
}

export async function estimateReapply(locale: string, scope: ReapplyScope, includeLocked = false): Promise<MainRunSpendResponse["check"]> {
  const query = new URLSearchParams({ locale, scope: scope.kind, includeLocked: String(includeLocked) });
  if (scope.kind !== "all") query.set("recordKind", scope.recordKind);
  if (scope.kind === "record") query.set("slug", scope.slug);
  const payload = await requestJson(`${BASE_PATH}/reapply?${query}`, { cache: "no-store" }, {
    network: "Network error while estimating the re-apply.",
    failure: "Unable to estimate the cost of the re-apply.",
  });
  return (payload as unknown as MainRunSpendResponse).check;
}

export async function reapplyTranslations(locale: string, scope: ReapplyScope, includeLocked = false, allowLowBalance = false): Promise<ReapplyResponse> {
  const payload = await postJson("reapply", { locale, scope, includeLocked, ...(allowLowBalance ? { allowLowBalance: true } : {}) }, "Unable to re-apply the translation.");
  return payload as unknown as ReapplyResponse;
}

export async function approveTerms(locale: string, terms: readonly string[], collisionConfirmation?: string, expectedRevisions?: Record<string, string>, reason?: ReviewReason): Promise<GlossaryWrite> {
  const payload = await postJson("approve", { locale, terms, collisionConfirmation, expectedRevisions, reason }, "Unable to approve those terms.");
  return {
    terms: Array.isArray(payload.approved) ? (payload.approved as string[]) : [],
    patch: rowPatchOf(payload),
    retranslation: (payload.retranslation ?? null) as GlossaryRetranslation | null,
  };
}

export async function confirmTerms(locale: string, terms: readonly string[], expectedRevisions: Record<string, string>, collisionConfirmation?: string, reason?: ReviewReason): Promise<GlossaryWrite> {
  const payload = await postJson("confirm", { locale, terms, expectedRevisions, collisionConfirmation, reason }, "Unable to confirm those terms.");
  return { terms: Array.isArray(payload.confirmed) ? (payload.confirmed as string[]) : [], patch: rowPatchOf(payload) };
}

export async function editTerm(locale: string, term: string, target: string, collisionConfirmation?: string, expectedRevision?: string, reason?: ReviewReason, details?: GlossaryDetailsPatch): Promise<GlossaryRow> {
  return (await saveTermDraft(locale, term, target, collisionConfirmation, expectedRevision, reason, details)).row;
}

export async function saveTermDraft(locale: string, term: string, target: string, collisionConfirmation?: string, expectedRevision?: string, reason?: ReviewReason, details?: GlossaryDetailsPatch): Promise<{ row: GlossaryRow; patch: GlossaryRowPatch | null }> {
  const payload = await postJson("edit", { locale, term, target, collisionConfirmation, expectedRevision, intent: "draft", reason, ...details }, "Unable to save that term.");
  return { row: payload.row as GlossaryRow, patch: rowPatchOf(payload) };
}

export async function saveGloss(term: string, gloss: string): Promise<{ row: GlossaryGloss; retranslation: GlossaryRetranslation[] }> {
  const payload = await postJson("gloss", { term, gloss }, "Unable to save that definition.");
  return { row: payload.row as GlossaryGloss, retranslation: Array.isArray(payload.retranslation) ? payload.retranslation as GlossaryRetranslation[] : [] };
}

export function glossRetranslationNote(outcomes: readonly GlossaryRetranslation[]): string {
  const pending = outcomes.find((outcome) => outcome.status === "pending");
  if (pending) return retranslationNote(pending);
  const queued = outcomes.filter((outcome): outcome is Extract<GlossaryRetranslation, { status: "queued" }> => outcome.status === "queued");
  if (queued.length === 0) return "";
  return retranslationNote({
    status: "queued", runId: null,
    pages: queued.reduce((sum, outcome) => sum + outcome.pages, 0),
    segments: queued.reduce((sum, outcome) => sum + outcome.segments, 0),
    lockedPages: queued.reduce((sum, outcome) => sum + (outcome.lockedPages ?? 0), 0),
  });
}

export async function estimateRetranslate(locale: string, terms: readonly string[]): Promise<MainRunSpendResponse["check"]> {
  const query = new URLSearchParams({ locale });
  for (const term of terms) query.append("term", term);
  const payload = await requestJson(`${BASE_PATH}/retranslate?${query}`, { cache: "no-store" }, {
    network: "Network error while estimating the retranslation.",
    failure: "Unable to estimate the cost of the retranslation.",
  });
  return (payload as unknown as MainRunSpendResponse).check;
}

export async function retranslateTerms(locale: string, terms: readonly string[], allowLowBalance = false): Promise<RetranslateResponse> {
  const payload = await postJson("retranslate", { locale, terms, ...(allowLowBalance ? { allowLowBalance: true } : {}) }, "Unable to enqueue the retranslation.");
  return payload as unknown as RetranslateResponse;
}

export type DraftSummary = { universe: number; existing: number; drafted: number; flagged: number; failed: number; shared: number };

export async function draftMissingTerms(locale: string): Promise<DraftSummary> {
  const payload = await postJson("draft", { locale }, "Unable to draft the missing terms.");
  const size = (value: unknown) => (Array.isArray(value) ? value.length : 0);
  return {
    universe: Number(payload.universe ?? 0),
    existing: Number(payload.existing ?? 0),
    drafted: Number(payload.drafted ?? 0),
    flagged: size(payload.flagged),
    failed: size(payload.failed),
    shared: size(payload.collisions),
  };
}

export type MainRunSpendCheck = MainRunSpendResponse["check"];

export async function estimateMainTranslation(locale: string): Promise<MainRunSpendCheck> {
  const payload = await requestJson(`${BASE_PATH}/enqueue-all?${new URLSearchParams({ locale })}`, { cache: "no-store" }, {
    network: "Network error while estimating the main translation.",
    failure: "Unable to estimate the cost of the main translation.",
  });
  return (payload as unknown as MainRunSpendResponse).check;
}

export async function startMainTranslation(locale: string, allowLowBalance = false): Promise<{ total: number; jobs: Record<string, number>; overridden: boolean }> {
  const payload = await postJson("enqueue-all", { locale, ...(allowLowBalance ? { allowLowBalance: true } : {}) }, "Unable to start the main translation.");
  return { total: Number(payload.total ?? 0), jobs: (payload.jobs as Record<string, number>) ?? {}, overridden: payload.overridden === true };
}

export async function retryExhaustedPages(locale: string): Promise<number> {
  const payload = await postJson("retry-exhausted", { locale }, "Unable to retry the failed pages.");
  return Number(payload.requeued ?? 0);
}

export function glossaryExportUrl(locale: string): string {
  return `${BASE_PATH}/export?locale=${encodeURIComponent(locale)}`;
}

export type ImportSummary = { approved: number; drafts: number };

export async function importGlossaryCsv(locale: string, csv: string, collisionConfirmation?: string): Promise<ImportSummary> {
  const payload = await requestJson(
    `${BASE_PATH}/import?locale=${encodeURIComponent(locale)}`,
    {
      method: "POST",
      headers: { "Content-Type": "text/csv; charset=utf-8", ...(collisionConfirmation ? { "X-Glossary-Collision-Confirmation": collisionConfirmation } : {}) },
      body: csv,
    },
    { network: "Network error while importing the glossary.", failure: "Unable to import that file." },
  );
  return { approved: Number(payload.approved ?? 0), drafts: Number(payload.drafts ?? 0) };
}

async function postJson(
  action: string,
  body: Record<string, unknown>,
  failure: string,
): Promise<Record<string, unknown>> {
  return requestJson(
    `${BASE_PATH}/${action}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    { network: "Network error while updating the glossary.", failure },
  );
}

function requestJson(
  url: string,
  init: RequestInit | undefined,
  messages: { network: string; failure: string },
) {
  return devFetch(url, {
    ...init,
    messages,
    emptyBodyOk: true,
    onError: (status, payload, message) => {
      if (status === 409 && typeof payload.collisionConfirmation === "string" && /^[a-f0-9]{64}$/.test(payload.collisionConfirmation)
        && Array.isArray(payload.collisions) && payload.collisions.length > 0
        && payload.collisions.every((collision: unknown) => {
          if (!collision || typeof collision !== "object") return false;
          const item = collision as Record<string, unknown>;
          return typeof item.kind === "string" && typeof item.target === "string"
            && Array.isArray(item.terms) && item.terms.length > 1 && item.terms.every((term: unknown) => typeof term === "string");
        })) {
        return new GlossaryReviewCollision(message, payload.collisions as GlossaryCollision[], payload.collisionConfirmation);
      }
      if (status === 403 && payload.code === "GLOSSARY_LOCALE_DENIED" && Array.isArray(payload.allowedLocales)
        && payload.allowedLocales.every((code: unknown) => typeof code === "string")) {
        return new GlossaryLocaleDenied(message, typeof payload.locale === "string" ? payload.locale : "", payload.allowedLocales as string[]);
      }
      if (isWriteFreezeRefusal(status, payload)) return new GlossaryWriteRefusal(message, true, false);
      if (status === 409 && payload.code === "TRANSLATION_REVIEW_CONFLICT") return new GlossaryWriteRefusal(message, false, true);
      return undefined;
    },
  });
}
