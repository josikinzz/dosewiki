"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { GlossaryUsageDisclosure } from "@/components/glossary/GlossaryUsageDisclosure";
import { ExpandButton } from "@/components/common/ExpandButton";
import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EditorCheckbox, EditorSelect, EditorStatusPill, Notice } from "@/features/dev/components";
import { EMPTY_GLOSSARY_DETAILS, GLOSSARY_DETAIL_LIMITS, type GlossaryDetails } from "@server/translation/glossaryDetails";
import { termIsExactCase } from "../../../../../scripts/translation/term-match.mjs";
import type { GlossaryFamily } from "@/lib/glossary/glossaryApiTypes";
import {
  count,
  detailsChanges,
  detailsForm,
  detailsOfRow,
  detailsPatch,
  detailsProblem,
  formVariants,
  impactForTerm,
  impactSentence,
  isLiveUnchecked,
  kindLabel,
  MATCH_CASE_LABEL,
  standingLabel,
  STATE_WORD,
  type GlossaryDetailsForm,
  type GlossaryDetailsPatch,
  type GlossaryGroup,
  type GlossaryImpactMap,
  type GlossaryRow,
  type GlossaryRowPatch,
  type GlossaryTermImpact,
} from "./glossaryModel";
import { groupByFamily } from "./glossaryFamilyGroups";

import { TranslationHistory, translationRequest } from "./TranslationHistory";
import type { ReviewHistoryEntry } from "@server/translation/reviewTypes";
import type { GlossaryUsageMap, GlossaryUsageResponse } from "@/lib/glossary/glossaryUsage";
import type { ReviewReason } from "@server/translation/reviewReason";
import { ApprovalActions, ReasonPicker, reasonFor, type ReasonDraft } from "./CorrectionReason";

export type GlossaryEditDrafts = Map<string, { value: string; revision: string; reason?: ReasonDraft; details?: GlossaryDetailsForm }>;

export const termDraftKey = (row: Pick<GlossaryRow, "locale" | "term">) => JSON.stringify([row.locale, row.term]);

export type BulkReview = { terms: string[]; excluded: string[] };

function bulkReview(rows: GlossaryRow[], edits: GlossaryEditDrafts): BulkReview {
  const terms: string[] = [];
  const excluded: string[] = [];
  for (const row of rows) {
    if (!row.target.trim() || edits.has(termDraftKey(row))) excluded.push(row.term);
    else terms.push(row.term);
  }
  return { terms, excluded };
}

export function BulkExclusions({ terms }: { terms: string[] }) {
  if (!terms.length) return null;
  return <p className="theme-text-secondary max-h-24 overflow-y-auto text-xs wrap-anywhere">
    Excluded from bulk review (unsaved or missing wording) — {terms.join(", ")}.
  </p>;
}

const TERM_REASON: ReasonDraft = { kind: "terminology", note: "" };

export type GlossaryRowNotice = { term: string; tone: "success" | "danger"; message: string; conflict?: boolean; frozen?: boolean };

export type GlossarySave = (row: GlossaryRow, target: string, reason: ReviewReason, details?: GlossaryDetailsPatch) => void;

const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export function rowStatus(row: GlossaryRow): { label: string; tone: "info" | "success" | "warning" } {
  if (isLiveUnchecked(row)) return { label: "Live, never checked", tone: "info" };
  return row.status === "approved" ? { label: capitalize(STATE_WORD.approved), tone: "success" } : { label: capitalize(STATE_WORD.draft), tone: "warning" };
}

export function reviewedShare(totals: { total: number; draft: number; unchecked: number }): number {
  return totals.total ? ((totals.total - totals.draft - totals.unchecked) / totals.total) * 100 : 0;
}

export type GlossaryGroupSectionProps = {
  group: GlossaryGroup;
  editDrafts: GlossaryEditDrafts;
  totals: { total: number; draft: number; unchecked: number };
  disabled: boolean;
  writingTerm: string | null;
  glosses: Readonly<Record<string, string>>;
  usages: GlossaryUsageMap;
  impacts: GlossaryImpactMap | null;
  onRetryImpact?: () => void;
  families?: Readonly<Record<string, GlossaryFamily>>;
  canDefine: boolean;
  headingLevel?: "h3" | "h4";
  headingId?: string;
  lead?: ReactNode;
  onApproveAll: (batch: BulkReview) => void;
  onConfirmAll: (batch: BulkReview) => void;
  onApprove: (row: GlossaryRow) => void;
  onConfirm: (row: GlossaryRow) => void;
  onSave: GlossarySave;
  onSaveAndApprove: GlossarySave;
  onSaveDefinition: (row: GlossaryRow, gloss: string) => void;
  onRestored: (patch: GlossaryRowPatch | null) => Promise<void>;
  onReload: (term: string) => void;
  rowNotice: GlossaryRowNotice | null;
};

export function GlossaryGroupSection({ group, editDrafts, totals, disabled, writingTerm, glosses, usages, impacts, onRetryImpact, families, canDefine, headingLevel: Heading = "h3", headingId, lead, onApproveAll, onConfirmAll, onApprove, onConfirm, onSave, onSaveAndApprove, onSaveDefinition, onRestored, onReload, rowNotice }: GlossaryGroupSectionProps) {
  const familyId = useId();
  const { category, rows, draftCount, uncheckedCount } = group;
  const drafts = rows.filter((row) => row.status === "draft");
  const approval = bulkReview(drafts, editDrafts);
  const confirmation = bulkReview(rows.filter(isLiveUnchecked), editDrafts);
  const open = standingLabel({ drafts: totals.draft, unchecked: totals.unchecked });
  const standing = open ? `${open} · ${count(totals.total, "term")}` : count(totals.total, "term");
  const familyGroups = families ? groupByFamily(rows, families) : null;
  const FamilyHeading = Heading === "h3" ? "h4" : "h5";
  const termRow = (row: GlossaryRow) => (
    <GlossaryTermRow
      key={`${row.locale}:${row.term}`}
      editDrafts={editDrafts}
      row={row}
      gloss={glosses[row.term]}
      usage={usages[row.term]}
      impact={impactForTerm(impacts, row.term)}
      canDefine={canDefine}
      disabled={disabled}
      writing={writingTerm === row.term}
      onApprove={onApprove}
      onConfirm={onConfirm}
      onSave={onSave}
      onSaveAndApprove={onSaveAndApprove}
      onSaveDefinition={onSaveDefinition}
      onRestored={onRestored}
      onReload={onReload}
      notice={rowNotice?.term === row.term ? rowNotice : null}
    />
  );
  return (
    <section aria-labelledby={headingId} data-testid={`glossary-group-${category.id}`} className="min-w-0">
      <header className="theme-portal-rule space-y-3 border-b px-4 py-3.5 sm:px-5">
        {lead}
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 space-y-1.5">
            <Heading id={headingId} tabIndex={-1} className="theme-accent-heading scroll-mt-24 text-lg font-semibold leading-tight outline-none">
              {category.label}
            </Heading>
            <p className={`theme-text-muted flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums${Heading === "h4" ? " max-lg:sr-only" : ""}`}>
              <span aria-hidden="true" className="flex h-1.5 w-20 shrink-0 overflow-hidden rounded-full theme-progress-track">
                <span className="block h-full bg-[var(--theme-accent)]" style={{ width: `${reviewedShare(totals)}%` }} />
              </span>
              <span>{rows.length < totals.total ? `${rows.length} shown · Overall: ` : ""}{standing}</span>
              {!open ? <EditorStatusPill tone="success" inline>Reviewed</EditorStatusPill> : null}
            </p>
          </div>
          {draftCount > 0 || uncheckedCount > 0 ? (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Bulk actions for ${category.label}`}>
              {draftCount > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled || writingTerm !== null || !approval.terms.length}
                  aria-label={`Approve${approval.excluded.length ? "" : " all"} ${count(approval.terms.length, `${STATE_WORD.draft} term`)} in ${category.label}`}
                  onClick={() => onApproveAll(approval)}
                >
                  <Icon icon="lucide:check-check" size={14} />
                  Approve{approval.excluded.length ? "" : " all"}
                  <span aria-hidden className="tabular-nums opacity-70">{approval.terms.length}</span>
                </Button>
              ) : null}
              {uncheckedCount > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled || writingTerm !== null || !confirmation.terms.length}
                  aria-label={`Confirm${confirmation.excluded.length ? "" : " all"} ${count(confirmation.terms.length, "live, never checked term")} in ${category.label}`}
                  onClick={() => onConfirmAll(confirmation)}
                >
                  <Icon icon="lucide:badge-check" size={14} />
                  Confirm{confirmation.excluded.length ? "" : " all"}
                  <span aria-hidden className="tabular-nums opacity-70">{confirmation.terms.length}</span>
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
        <BulkExclusions terms={[...approval.excluded, ...confirmation.excluded]} />
        {onRetryImpact ? impacts === null ? (
          <Notice placement="inline" tone="loading">Estimating which paragraphs will be retranslated…</Notice>
        ) : (
          <Notice placement="inline" tone="warning" actions={
            <Button type="button" variant="outline" size="sm" onClick={onRetryImpact}>Retry</Button>
          }>Couldn’t estimate which paragraphs will be retranslated.</Notice>
        ) : null}
      </header>
      {familyGroups ? (
        <div className="px-1.5 sm:px-2.5">
          {familyGroups.map((familyGroup, index) => {
            const id = `${familyId}-family-${index}`;
            const label = familyGroup.family ? (familyGroup.family.subcategory ? `${familyGroup.family.category}, ${familyGroup.family.subcategory}` : familyGroup.family.category) : "Other";
            const left = familyGroup.rows.filter((row) => row.status === "draft" || isLiveUnchecked(row)).length;
            return (
              <section key={familyGroup.id} aria-labelledby={id} data-family={label} className="theme-portal-rule border-t first:border-t-0">
                <FamilyHeading id={id} className="flex flex-wrap items-baseline gap-x-2 px-2.5 pt-4 text-sm font-semibold">
                  {familyGroup.family?.subcategory ? (
                    <span className="theme-text-primary">
                      <span className="theme-text-muted font-medium">{familyGroup.family.category}</span>
                      <span aria-hidden className="theme-text-faint"> · </span>
                      <span className="sr-only">, </span>
                      {familyGroup.family.subcategory}
                    </span>
                  ) : (
                    <span className="theme-text-primary">{label}</span>
                  )}
                  <span className="theme-text-faint text-xs font-normal tabular-nums">
                    {count(familyGroup.rows.length, "term")}{left ? `, ${left} left` : ""}
                  </span>
                </FamilyHeading>
                <ul aria-label={`Terms in ${label}`} className="theme-dev-link-list">
                  {familyGroup.rows.map(termRow)}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <ul aria-label={`Terms in ${category.label}`} className="theme-dev-link-list px-1.5 sm:px-2.5">
          {rows.map(termRow)}
        </ul>
      )}
    </section>
  );
}

type GlossaryTermRowProps = {
  editDrafts: GlossaryEditDrafts;
  row: GlossaryRow;
  gloss: string | undefined;
  usage: GlossaryUsageResponse | undefined;
  impact: GlossaryTermImpact | undefined;
  canDefine: boolean;
  disabled: boolean;
  writing: boolean;
  onApprove: (row: GlossaryRow) => void;
  onConfirm: (row: GlossaryRow) => void;
  onSave: GlossarySave;
  onSaveAndApprove: GlossarySave;
  onSaveDefinition: (row: GlossaryRow, gloss: string) => void;
  onRestored: (patch: GlossaryRowPatch | null) => Promise<void>;
  onReload: (term: string) => void;
  notice: GlossaryRowNotice | null;
};

const MATCH_CASE_HINT: Record<GlossaryDetailsForm["matchCase"], string> = {
  auto: "Short all-capital abbreviations such as IV or SEI match only in capitals; every other term matches in any case.",
  exact: "Match the English only when its capitals are written exactly as in the term.",
  any: "Match the English in any case, even for a short abbreviation.",
};

function autoCaseNote(term: string): string {
  return termIsExactCase(term, "auto") ? `Automatic treats ${term} as exact case.` : `Automatic treats ${term} as any case.`;
}

const VARIANT_LIMIT_NEAR = GLOSSARY_DETAIL_LIMITS.variants - 2;
const NOTE_LIMIT_NEAR = GLOSSARY_DETAIL_LIMITS.usageNoteChars - 100;
const REFERENCE_LIMIT_NEAR = GLOSSARY_DETAIL_LIMITS.referenceChars - 100;

function unchangedEntry(row: GlossaryRow, value: string, form: GlossaryDetailsForm): boolean {
  return value === row.target && Object.keys(detailsPatch(form, row, value)).length === 0;
}

function liveDetailsNote(draft: GlossaryDetails, live: GlossaryDetails | null, locale: string): ReactNode {
  const before = live ?? EMPTY_GLOSSARY_DETAILS;
  const parts: ReactNode[] = [];
  const sameVariants = draft.variants.length === before.variants.length && draft.variants.every((variant, index) => variant === before.variants[index]);
  if (!sameVariants) parts.push(before.variants.length ? <span key="variants">also <span lang={locale} dir="auto" className="theme-text-primary">{before.variants.join(", ")}</span></span> : "no variants");
  if (draft.labelOnly !== before.labelOnly) parts.push(before.labelOnly ? "label only" : "not label only");
  if (draft.matchCase !== before.matchCase) parts.push(`letter case ${MATCH_CASE_LABEL[before.matchCase].toLowerCase()}`);
  if (draft.usageNote !== before.usageNote) parts.push(before.usageNote ? "the earlier usage note" : "no usage note");
  if (parts.length === 0) return null;
  return <span className="theme-text-muted"> ({parts.map((part, index) => <span key={index}>{index ? "; " : ""}{part}</span>)})</span>;
}

function GlossaryTermRow({ row, editDrafts, gloss, usage, impact, canDefine, disabled, writing, onApprove, onConfirm, onSave, onSaveAndApprove, onSaveDefinition, onRestored, onReload, notice }: GlossaryTermRowProps) {
  const fieldId = useId();
  const draftKey = termDraftKey(row);
  const translationRef = useRef<HTMLInputElement>(null);
  const savedDetails = detailsOfRow(row);
  const [draft, setDraft] = useState(() => editDrafts.get(draftKey)?.value ?? row.target);
  const [form, setForm] = useState<GlossaryDetailsForm>(() => editDrafts.get(draftKey)?.details ?? detailsForm(savedDetails));
  const [reason, setReason] = useState<ReasonDraft>(() => editDrafts.get(draftKey)?.reason ?? TERM_REASON);
  const reviewChangesDetails = row.status === "draft" && detailsChanges(savedDetails, row.approved_details).length > 0;
  const [detailsOpen, setDetailsOpen] = useState(() => {
    const saved = editDrafts.get(draftKey);
    return reviewChangesDetails || Boolean(saved?.details && Object.keys(detailsPatch(saved.details, row, saved.value.trim() || row.target)).length > 0);
  });
  useEffect(() => {
    const saved = editDrafts.get(draftKey);
    if (saved && unchangedEntry(row, saved.value, saved.details ?? detailsForm(detailsOfRow(row)))) editDrafts.delete(draftKey);
    const kept = editDrafts.get(draftKey);
    setDraft(kept?.value ?? row.target);
    setForm(kept?.details ?? detailsForm(detailsOfRow(row)));
    setReason(kept?.reason ?? TERM_REASON);
  }, [draftKey, editDrafts, row]);
  useEffect(() => {
    if (reviewChangesDetails) setDetailsOpen(true);
  }, [reviewChangesDetails]);
  const target = draft.trim();
  const patch = detailsPatch(form, row, target || row.target);
  const detailsDirty = Object.keys(patch).length > 0;
  const dirty = draft !== row.target || detailsDirty;
  const empty = !target;
  const problem = detailsDirty ? detailsProblem(form, target || row.target) : null;
  const held = disabled || writing;
  const unchecked = isLiveUnchecked(row);
  const canSave = target.length > 0 && (dirty || unchecked);
  const blocked = empty || (dirty && (!reason.kind || problem !== null));
  const status = rowStatus(row);
  const sentDetails = () => (detailsDirty ? patch : undefined);
  const editedRow = () => ({ ...row, revision: editDrafts.get(draftKey)?.revision ?? row.revision });
  const sentReason = () => reasonFor(reason, "Saved the wording as it stands.");
  const remember = (value: string, nextForm: GlossaryDetailsForm, nextReason: ReasonDraft) => {
    if (unchangedEntry(row, value, nextForm)) editDrafts.delete(draftKey);
    else editDrafts.set(draftKey, { value, revision: editDrafts.get(draftKey)?.revision ?? row.revision, reason: nextReason, details: nextForm });
  };
  const save = () => {
    if (!held && canSave && !blocked) onSave(editedRow(), target, sentReason(), sentDetails());
  };
  const editReason = (next: ReasonDraft) => {
    setReason(next);
    editDrafts.set(draftKey, { value: draft, revision: editDrafts.get(draftKey)?.revision ?? row.revision, reason: next, details: form });
  };
  const editForm = (next: Partial<GlossaryDetailsForm>) => {
    const merged = { ...form, ...next };
    setForm(merged);
    remember(draft, merged, reason);
  };
  const submit = () => {
    if (held) return;
    if (dirty) save();
  };
  const runMainAction = () => {
    if (held || blocked) return;
    if (dirty) {
      onSaveAndApprove(editedRow(), target, sentReason(), sentDetails());
    } else if (row.status === "draft") onApprove(row);
    else if (unchecked) onConfirm(row);
  };
  const singleLineKeys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (event.metaKey || event.ctrlKey) runMainAction();
    else submit();
  };
  const multiLineKeys = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing || !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    runMainAction();
  };
  const writtenBy = row.review_provenance === "legacy_unverified" ? "Older import" : row.source === "human" ? "A person" : "Machine";
  const shownVariants = formVariants(form, target || row.target);
  const hasDetails = shownVariants.length > 0 || form.usageNote.trim().length > 0 || form.reference.trim().length > 0 || form.labelOnly || form.matchCase !== "auto";
  const panelId = `${fieldId}-details`;
  const readersSee = row.approved_target && row.status === "draft" ? liveDetailsNote(savedDetails, row.approved_details, row.locale) : null;
  return (
    <li
      data-term={row.term}
      data-status={row.status}
      data-needs-review={row.status === "draft" || unchecked || undefined}
      aria-busy={writing || undefined}
      className="grid min-w-0 gap-x-6 gap-y-3 px-2.5 py-4 md:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]"
    >
      <div className="min-w-0 space-y-1">
        <p className="theme-text-primary font-medium leading-snug">{row.term}</p>
        {canDefine ? (
          <GlossaryDefinition term={row.term} gloss={gloss} held={held} onSave={(next) => onSaveDefinition(row, next)} />
        ) : gloss ? (
          <p className="theme-text-secondary text-xs leading-relaxed">{gloss}</p>
        ) : null}
        <dl className="theme-text-muted flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
          <div className="flex gap-1"><dt className="sr-only">Type</dt><dd>{kindLabel(row.kind)}</dd></div>
          <div className="flex gap-1"><dt>Written by</dt><dd className="theme-text-secondary">{writtenBy}</dd></div>
        </dl>
      </div>
      <div className="min-w-0 space-y-2 md:col-start-2 md:row-start-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <EditorStatusPill tone={status.tone} inline>{status.label}</EditorStatusPill>
          {row.approved_target && row.status === "draft" ? (
            <span className="theme-text-secondary text-xs">Readers see: <span lang={row.locale} dir="auto" className="theme-text-primary">{row.approved_target}</span>{readersSee}</span>
          ) : null}
          {dirty ? (
            <span className="theme-text-muted inline-flex items-center gap-1.5 text-xs">
              <span aria-hidden className="size-1.5 rounded-full bg-[var(--theme-accent)]" />
              Unsaved
            </span>
          ) : null}
        </div>
        <Input
          inputSize="sm"
          ref={translationRef}
          aria-label={`Translation for ${row.term}`}
          aria-invalid={empty || undefined}
          aria-describedby={empty ? `${fieldId}-empty` : undefined}
          lang={row.locale}
          dir="auto"
          aria-busy={writing || undefined}
          value={draft}
          disabled={disabled}
          readOnly={writing}
          onChange={(event) => {
            const value = event.target.value;
            setDraft(value);
            remember(value, form, reason);
          }}
          onKeyDown={singleLineKeys}
        />
        {empty || draft !== row.target ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {empty ? <span id={`${fieldId}-empty`} className="text-[color:var(--theme-danger-text)]">Enter a translation or restore the saved wording.</span> : null}
            {draft !== row.target ? (
              <Button type="button" variant="link" size="auto" className="text-xs" aria-label={`Restore saved wording for ${row.term}`} disabled={held} onClick={() => {
                setDraft(row.target);
                remember(row.target, form, reason);
                translationRef.current?.focus();
              }}>Restore saved wording</Button>
            ) : null}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <ExpandButton variant="inline" className="theme-text-secondary -ml-1" isExpanded={detailsOpen} ariaLabel={`Term details for ${row.term}`} ariaControls={panelId} onToggle={() => setDetailsOpen(!detailsOpen)}>
            Term details
          </ExpandButton>
          {!detailsOpen && hasDetails ? (
            <span className="flex min-w-0 flex-wrap items-center gap-1.5">
              {shownVariants.map((variant) => (
                <EditorStatusPill key={variant} tone="neutral" inline className="font-normal!"><span lang={row.locale} dir="auto">{variant}</span></EditorStatusPill>
              ))}
              {form.labelOnly ? <EditorStatusPill tone="info" inline icon="lucide:tag">Label only</EditorStatusPill> : null}
              {form.matchCase !== "auto" ? <EditorStatusPill tone="info" inline icon="lucide:type">{MATCH_CASE_LABEL[form.matchCase]}</EditorStatusPill> : null}
              {form.usageNote.trim() ? <span className="theme-text-muted inline-flex items-center gap-1"><Icon icon="lucide:sticky-note" size={14} />Note</span> : null}
              {form.reference.trim() ? <span className="theme-text-muted inline-flex items-center gap-1"><Icon icon="lucide:book-marked" size={14} />Source</span> : null}
            </span>
          ) : null}
        </div>
        {detailsOpen ? (
          <div id={panelId} role="group" aria-label={`Term details for ${row.term}`} className="space-y-3 rounded-control border border-[var(--theme-border-subtle)] p-3">
            <div className="space-y-1">
              <label htmlFor={`${fieldId}-variants`} className="theme-text-secondary text-xs font-medium">Accepted variants</label>
              <Textarea
                id={`${fieldId}-variants`}
                textareaSize="sm"
                rows={2}
                lang={row.locale}
                dir="auto"
                aria-describedby={`${fieldId}-variants-hint`}
                className="[field-sizing:content] max-h-60 min-h-0"
                value={form.variants}
                disabled={disabled}
                readOnly={writing}
                onChange={(event) => editForm({ variants: event.target.value })}
                onKeyDown={multiLineKeys}
              />
              <p id={`${fieldId}-variants-hint`} className="theme-text-faint text-xs">
                One per line. Other wordings that are fine in running text. The translation above stays the standard term for labels, headings and the glossary page.
                {shownVariants.length >= VARIANT_LIMIT_NEAR ? ` ${shownVariants.length} of ${GLOSSARY_DETAIL_LIMITS.variants} variants.` : ""}
              </p>
            </div>
            <div className="space-y-1">
              <label htmlFor={`${fieldId}-note`} className="theme-text-secondary text-xs font-medium">Usage note</label>
              <Textarea
                id={`${fieldId}-note`}
                textareaSize="sm"
                rows={2}
                lang={row.locale}
                dir="auto"
                aria-describedby={`${fieldId}-note-hint`}
                className="[field-sizing:content] max-h-60 min-h-0"
                value={form.usageNote}
                maxLength={GLOSSARY_DETAIL_LIMITS.usageNoteChars}
                disabled={disabled}
                readOnly={writing}
                onChange={(event) => editForm({ usageNote: event.target.value })}
                onKeyDown={multiLineKeys}
              />
              <p id={`${fieldId}-note-hint`} className="theme-text-faint text-xs">
                Write it in the language under review. Reviewers, the translation model and readers of the public glossary see it.
                {form.usageNote.length >= NOTE_LIMIT_NEAR ? ` ${form.usageNote.length} of ${GLOSSARY_DETAIL_LIMITS.usageNoteChars} characters.` : ""}
              </p>
            </div>
            <div className="space-y-1">
              <label htmlFor={`${fieldId}-source`} className="theme-text-secondary text-xs font-medium">Source</label>
              <Input
                id={`${fieldId}-source`}
                inputSize="sm"
                dir="auto"
                aria-describedby={`${fieldId}-source-hint`}
                value={form.reference}
                maxLength={GLOSSARY_DETAIL_LIMITS.referenceChars}
                disabled={disabled}
                readOnly={writing}
                onChange={(event) => editForm({ reference: event.target.value })}
                onKeyDown={singleLineKeys}
              />
              <p id={`${fieldId}-source-hint`} className="theme-text-faint text-xs">
                Where this wording comes from, such as professional literature or community usage. Readers see it on the public glossary.
                {form.reference.length >= REFERENCE_LIMIT_NEAR ? ` ${form.reference.length} of ${GLOSSARY_DETAIL_LIMITS.referenceChars} characters.` : ""}
              </p>
            </div>
            <EditorCheckbox
              label="Label only"
              description="Use this wording only where the English text is exactly this term. It is not applied to sentences that merely contain the word."
              checked={form.labelOnly}
              disabled={held}
              onChange={(event) => editForm({ labelOnly: event.target.checked })}
            />
            <div className="space-y-1">
              <label htmlFor={`${fieldId}-case`} className="theme-text-secondary text-xs font-medium">Letter case</label>
              <div className="max-w-56">
                <EditorSelect
                  id={`${fieldId}-case`}
                  selectSize="sm"
                  aria-describedby={`${fieldId}-case-hint`}
                  value={form.matchCase}
                  disabled={held || form.labelOnly}
                  options={(Object.keys(MATCH_CASE_LABEL) as GlossaryDetailsForm["matchCase"][]).map((mode) => ({ value: mode, label: MATCH_CASE_LABEL[mode] }))}
                  onChange={(event) => editForm({ matchCase: event.target.value as GlossaryDetailsForm["matchCase"] })}
                />
              </div>
              <p id={`${fieldId}-case-hint`} className="theme-text-faint text-xs">
                {MATCH_CASE_HINT[form.matchCase]} {autoCaseNote(row.term)}
              </p>
            </div>
            {problem ? <p className="text-xs text-[color:var(--theme-danger-text)]">{problem}</p> : null}
          </div>
        ) : problem ? (
          <p className="text-xs text-[color:var(--theme-danger-text)]">{problem}</p>
        ) : null}
        {unchecked && !dirty ? <p className="theme-text-muted text-xs">Readers already see this wording. Confirm it as it stands, or edit it and save a draft.</p> : null}
        {row.status === "draft" && impact ? <p className="theme-text-muted text-xs">
          {dirty ? "Estimate for the saved draft. Save your edits to update it. " : null}{impactSentence(impact)}
        </p> : null}
        {dirty && !empty ? <ReasonPicker value={reason} onChange={editReason} disabled={held} needed noteAriaLabel={`Note for ${row.term}`} /> : null}
        <ApprovalActions
          label={`Actions for ${row.term}`}
          changed={dirty}
          canSave={canSave}
          approvable={row.status === "draft" && !empty}
          busy={held}
          blocked={blocked}
          quiet
          onSave={save}
          onSaveAndApprove={runMainAction}
          onApprove={runMainAction}
          extra={unchecked && !empty ? (
            <Button type="button" variant="outline" size="sm" data-row-action="approve" disabled={held} onClick={runMainAction}>
              <Icon icon="lucide:badge-check" size={14} />
              Confirm
            </Button>
          ) : null}
        >
          {writing ? <span className="theme-text-muted inline-flex items-center gap-1.5 text-xs" aria-hidden><Icon icon="lucide:loader-circle" size={14} className="motion-safe:animate-spin" />Saving</span> : null}
        </ApprovalActions>
        <div role="status" className={notice ? `flex flex-wrap items-center gap-x-3 gap-y-1 text-xs ${notice.tone === "danger" ? "text-[color:var(--theme-danger-text)]" : "text-[color:var(--theme-success-text)]"}` : "sr-only"}>
          {notice ? (
            <>
              <span className="inline-flex items-start gap-1.5">
                <Icon icon={notice.tone === "danger" ? (notice.frozen ? "lucide:circle-pause" : "lucide:circle-alert") : "lucide:circle-check"} size={14} className="mt-px shrink-0" />
                <span>{notice.message}</span>
              </span>
              {notice.conflict ? (
                <Button type="button" variant="link" size="auto" className="text-xs" onClick={() => onReload(row.term)}>Load the latest version</Button>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
      <div className="min-w-0 md:col-span-2 md:row-start-2">
        <div className="flex flex-wrap items-start gap-x-5 gap-y-1 [&>*]:w-max [&>*]:max-w-full [&>*]:shrink-0 [&_button[aria-expanded]]:ml-0 [&_button[aria-expanded]]:w-max [&>*:has([aria-expanded=true])]:basis-full">
          <div className="min-w-0">
            <GlossaryUsageDisclosure key={row.kind ?? ""} term={row.term} kind={row.kind} initialData={usage} />
          </div>
          <div className="min-w-0 text-xs">
            <TranslationHistory revision={row.revision} name={row.term} disabled={held || dirty}
              load={async () => (await translationRequest<{ history: ReviewHistoryEntry[] }>(`/api/dev/translation-glossary/history?locale=${encodeURIComponent(row.locale)}&term=${encodeURIComponent(row.term)}`)).history}
              restore={async (restoreRevision) => {
                const restored = await translationRequest<Partial<GlossaryRowPatch>>("/api/dev/translation-glossary/history", { locale: row.locale, term: row.term, expectedRevision: row.revision, restoreRevision });
                await onRestored(restored.rows && restored.pending ? { rows: restored.rows, pending: restored.pending } : null);
              }} />
          </div>
        </div>
      </div>
    </li>
  );
}

type GlossaryDefinitionProps = {
  term: string;
  gloss: string | undefined;
  held: boolean;
  onSave: (gloss: string) => void;
};

function GlossaryDefinition({ term, gloss, held, onSave }: GlossaryDefinitionProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const closed = useRef(false);
  const editing = draft !== null;
  useEffect(() => {
    if (editing) {
      closed.current = false;
      input.current?.focus();
    }
  }, [editing]);
  const close = (save: boolean) => {
    if (closed.current || draft === null) return;
    closed.current = true;
    const next = draft.trim();
    setDraft(null);
    if (save && next.length > 0 && next !== gloss) onSave(next);
  };
  if (editing) {
    return (
      <div className="space-y-1">
        <Input
          ref={input}
          inputSize="sm"
          aria-label={`Definition for ${term}`}
          aria-describedby={`${encodeURIComponent(term)}-definition-hint`}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => close(true)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              close(true);
            } else if (event.key === "Escape") {
              event.preventDefault();
              close(false);
            }
          }}
        />
        <p id={`${encodeURIComponent(term)}-definition-hint`} className="theme-text-faint text-xs">Enter or leaving the field saves; Escape puts it back. Every language shows this definition.</p>
      </div>
    );
  }
  return (
    <Button
      type="button"
      variant="ghost" shape="pill"
      size="auto"
      className={`group -mx-1 inline-flex items-start gap-1.5 whitespace-normal rounded-control px-1 text-left text-xs font-normal leading-relaxed ${gloss ? "theme-text-secondary" : "theme-text-faint"}`}
      disabled={held}
      onClick={() => setDraft(gloss ?? "")}
    >
      <span>{gloss ?? "No definition yet"}</span>
      <span className="sr-only">{" "}(edit definition for {term})</span>
      <Icon icon="lucide:pencil" size={14} className="mt-0.5 shrink-0 opacity-50 group-hover:opacity-100 group-focus-visible:opacity-100" />
    </Button>
  );
}
