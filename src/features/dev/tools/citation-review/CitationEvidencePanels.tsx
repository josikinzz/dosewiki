import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ExpandIndicator } from "@/components/common/ExpandButton";
import { Icon } from "@/components/common/Icon";
import {
  EditorActionGroup,
  EditorCheckbox,
  Notice,
  EditorField,
  EditorSelect,
  EditorStatusPill,
} from "@/features/dev/components";
import { isBareCommandKey } from "@/features/dev/components/devShortcuts";
import type { Reference } from "@/schema/substance/shared";
import { CitationSource } from "./CitationSource";
import { rowFingerprint } from "./citationPaneModel";
import { cn } from "@/lib/utils";
import {
  CITATION_REJECT_REASONS,
  CITATION_REJECT_REASON_LABEL,
  CITATION_STATUS_LABEL,
  citationTone,
  formatCitationCount,
  formatCitationSectionLabel,
  isVerifiedSupport,
  type CitationEvidenceRow as CitationEvidenceRowModel,
  type CitationRejectReason,
  type CitationReviewCommands,
} from "./citationReviewModels";
import {
  CitationUndoBar,
  type CitationEvidenceDecisionHandlers,
  type RejectionDraft,
  type CitationUndoOffer,
} from "./CitationReviewPanels";
import { KeyCap } from "./CitationArticlePane";

export type CitationOpenRequest = { claimKey: string; nonce: number };

export function CitationEvidenceSection({
  group,
  commands,
  handlers,
  openedClaimKeys,
  sectionUndo,
  rowUndo,
  references,
  openRequest,
  pendingStatus = null,
  onApproveSection,
}: {
  references?: ReadonlyMap<string, Reference>;
  openRequest?: CitationOpenRequest | null;
  group: { section: string; label: string; rows: CitationEvidenceRowModel[] };
  commands: CitationReviewCommands;
  handlers: CitationEvidenceDecisionHandlers;
  openedClaimKeys: ReadonlySet<string>;
  sectionUndo?: CitationUndoOffer | null;
  rowUndo?: CitationUndoOffer | null;
  pendingStatus?: "approved" | "rejected" | null;
  onApproveSection: (section: string, claimKeys: string[]) => void;
}) {
  const sectionCommand = commands.sections[group.section]?.approve ?? { claimKeys: [], disabled: true };
  const readyCount = sectionCommand.claimKeys.length;
  const openedCount = sectionCommand.claimKeys.filter((claimKey) => openedClaimKeys.has(claimKey)).length;
  const locked = readyCount > 0 && openedCount < readyCount;
  const headingId = useId();
  const reasonId = useId();
  const label = formatCitationSectionLabel(group.section);

  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <div className="theme-portal-rule flex items-baseline justify-between gap-3 border-b pb-1.5">
        <h4 id={headingId} className="theme-accent-heading text-base font-semibold">
          {label}
        </h4>
        <p className="theme-text-muted shrink-0 text-xs tabular-nums">
          {formatCitationCount(group.rows.length, "row")}
          {readyCount > 0 ? `, ${readyCount} ready` : ""}
        </p>
      </div>
      {sectionUndo ? <CitationUndoBar offer={sectionUndo} /> : null}
      <ul className="theme-dev-link-list -mx-2.5">
        {group.rows.map((row) => (
          <CitationEvidenceRow
            key={`${row.section}-${row.claimKey}`}
            row={row}
            command={commands.rows[row.claimKey] ?? {
              canApprove: false,
              isPending: false,
              approveDisabled: true,
              rejectDisabled: true,
            }}
            handlers={handlers}
            opened={openedClaimKeys.has(row.claimKey)}
            pendingStatus={pendingStatus}
            undo={rowUndo && rowUndo.decision.prior[0]?.claimKey === row.claimKey ? rowUndo : null}
            references={references}
            openRequest={openRequest?.claimKey === row.claimKey ? openRequest.nonce : undefined}
          />
        ))}
      </ul>
      {readyCount > 1 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={sectionCommand.disabled || locked}
            aria-describedby={reasonId}
            onClick={() => onApproveSection(group.section, sectionCommand.claimKeys)}
          >
            <Icon icon="lucide:badge-check" size={14} />
            {`Approve ${readyCount} in ${label}`}
          </Button>
          <p id={reasonId} className="theme-text-muted min-w-0 flex-1 text-xs">
            {locked
              ? `Open each ready row to approve them together (${openedCount} of ${readyCount} opened).`
              : sectionCommand.claimKeys.some((key) => handlers.drafts.has(key))
                ? "Resolve rejection drafts in this section first."
                : "Asks first."}
          </p>
        </div>
      ) : null}
    </section>
  );
}

function formatCitationConfidence(value: number): string {
  const display = value >= 0 && value <= 1 ? `${Math.round(value * 100)}%` : `${value}`;
  return `${display} confidence`;
}

const MATCH_WORDS: Record<string, string> = {
  exact: "Exact match in the source",
  normalized_whitespace: "Matched in the source after spacing was normalized",
};

const REJECT_REASON_OPTIONS = CITATION_REJECT_REASONS.map((value) => ({
  value,
  label: CITATION_REJECT_REASON_LABEL[value],
}));

const MAX_REJECT_DETAIL_LENGTH = 500;

function CitationSupportQuote({ children }: { children: ReactNode }) {
  return (
    <blockquote className="theme-quote-accent-border border-l-2 pl-3 text-sm leading-6 theme-text-primary">
      {children}
    </blockquote>
  );
}

function UnverifiedSnippet({ children, preview }: { children: ReactNode; preview?: boolean }) {
  return (
    <span className="block space-y-0.5">
      <span className="theme-warning-text-strong block text-xs font-medium">Unverified snippet</span>{" "}
      <span className={cn("theme-text-secondary text-sm leading-6", preview ? "line-clamp-2" : "block")}>{children}</span>
    </span>
  );
}

function RowLabel({ children }: { children: ReactNode }) {
  return <p className="theme-text-muted text-xs font-medium">{children}</p>;
}

function CitationRejectForm({
  draft,
  pending,
  disabled,
  revision,
  onChange,
  onCancel,
  onConfirm,
}: {
  draft: RejectionDraft;
  pending: boolean;
  disabled: boolean;
  revision: string;
  onChange: (draft: RejectionDraft) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { reason, detail, error } = draft;
  const changed = revision !== draft.revision;
  const [reviewedRevision, setReviewedRevision] = useState<string | null>(null);
  const reviewed = reviewedRevision === revision;
  const prefixLength = reason === "other" ? 0 : CITATION_REJECT_REASON_LABEL[reason].length + 2;
  const limit = MAX_REJECT_DETAIL_LENGTH - prefixLength;
  const detailRequired = reason === "other";
  const detailError = detailRequired && !detail.trim()
    ? "Write the reason before rejecting."
    : detail.length > limit ? `Shorten the detail to ${limit} characters.` : undefined;
  const reasonId = useId();
  const detailId = useId();
  const reasonRef = useRef<HTMLSelectElement | null>(null);
  useEffect(() => {
    reasonRef.current?.focus();
  }, []);

  return (
    <div className="space-y-3 rounded-card border border-[color:var(--theme-danger-border)] px-3 py-3 sm:px-4">
      <p className="theme-text-primary text-sm font-semibold">Reject this row</p>
      <EditorField
        id={reasonId}
        label="Why is this row rejected?"
        description="Saved with the row so the next editor sees it."
      >
        {(fieldProps) => (
          <EditorSelect
            {...fieldProps}
            ref={reasonRef}
            selectSize="sm"
            options={REJECT_REASON_OPTIONS}
            disabled={pending}
            value={reason}
            onChange={(event) => onChange({ ...draft, reason: event.target.value as CitationRejectReason })}
          />
        )}
      </EditorField>
      <EditorField
        id={detailId}
        label={detailRequired ? "Reason" : "Detail (optional)"}
        required={detailRequired}
        counter={`${detail.length}/${limit}`}
        error={detailError}
      >
        {(fieldProps) => (
          <Textarea
            {...fieldProps}
            textareaSize="sm"
            className="min-h-[72px] resize-y [field-sizing:content] max-h-[40vh]"
            value={detail}
            disabled={pending}
            maxLength={limit}
            placeholder="What the next editor should check."
            onChange={(event) => onChange({ ...draft, detail: event.target.value })}
          />
        )}
      </EditorField>
      {error && !pending ? <Notice placement="inline" tone="danger">{error}</Notice> : null}
      {changed && !disabled ? (
        <EditorCheckbox
          label="I reread the updated evidence"
          checked={reviewed}
          onChange={(event) => setReviewedRevision(event.target.checked ? revision : null)}
        />
      ) : null}
      <EditorActionGroup label="Reject confirmation actions">
        <Button
          variant="destructive" shape="pill"
          size="sm"
          className="rounded-control"
          disabled={Boolean(detailError) || disabled || (changed && !reviewed)}
          onClick={onConfirm}
        >
          <Icon icon="lucide:x-circle" size={14} />
          {pending ? "Rejecting" : error ? "Retry rejection" : "Reject row"}
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={pending}>
          Keep reviewing
        </Button>
      </EditorActionGroup>
    </div>
  );
}

function approveNote(row: CitationEvidenceRowModel, canApprove: boolean): string {
  if (row.status === "approved") return "Accepted. This quote is part of the article's public evidence.";
  if (!canApprove) {
    return row.status === "needs_source"
      ? "No source was found for this claim, so there is nothing to approve. It stays unmarked until a new research pass finds one."
      : "No verified quote, so this row cannot be approved. Reject it with a reason, or leave it for the next research pass.";
  }
  if (row.status === "rejected") return "Rejected. Approving it now asks first and makes the quote public evidence.";
  return "Approval publishes this evidence immediately.";
}

function CitationEvidenceRow({
  row,
  command,
  handlers,
  undo,
  opened,
  pendingStatus,
  references,
  openRequest,
}: {
  row: CitationEvidenceRowModel;
  command: CitationReviewCommands["rows"][string];
  handlers: CitationEvidenceDecisionHandlers;
  undo: CitationUndoOffer | null;
  opened: boolean;
  pendingStatus: "approved" | "rejected" | null;
  references?: ReadonlyMap<string, Reference>;
  openRequest?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const [focused, setFocused] = useState(false);
  const draft = handlers.drafts.get(row.claimKey);
  const active = expanded && focused && !handlers.drafts.size && (!command.approveDisabled || !command.rejectDisabled);
  const beginRejection = () => handlers.onDraftChange(row.claimKey, {
    reason: "quote_does_not_support_claim",
    detail: "",
    revision: rowFingerprint(row),
  });
  const [seenOpenRequest, setSeenOpenRequest] = useState(openRequest);
  const itemRef = useRef<HTMLLIElement | null>(null);
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  const [scrollOnOpen, setScrollOnOpen] = useState(false);
  if (openRequest !== seenOpenRequest) {
    setSeenOpenRequest(openRequest);
    if (openRequest !== undefined) {
      setExpanded(true);
      setScrollOnOpen(true);
    }
  }
  useEffect(() => {
    if (!scrollOnOpen) return;
    setScrollOnOpen(false);
    handlers.onRowExpanded(row.claimKey);
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    itemRef.current?.scrollIntoView({ block: "start", behavior: reduceMotion ? "instant" : "smooth" });
    toggleRef.current?.focus({ preventScroll: true });
  }, [handlers, row.claimKey, scrollOnOpen]);

  const referenceIds = [...new Set(row.referenceIds)];
  const supports = row.supports ?? [];
  const supportIds = new Set(supports.map((support) => support.referenceId));
  const otherReferenceIds = referenceIds.filter((id) => !supportIds.has(id));
  const reviewerNote = row.statusReason?.trim() ?? "";
  const legacySnippet = row.supportingSnippet?.trim() ?? "";
  const showLegacySnippet =
    legacySnippet.length > 0 &&
    !supports.some((support) => support.supportingQuote.trim() === legacySnippet);
  const legacyRationale = row.supportRationale?.trim() ?? "";
  const showLegacyRationale =
    legacyRationale.length > 0 &&
    !supports.some((support) => support.rationale.trim() === legacyRationale);
  const claimLabel = row.claimText?.trim() || row.fieldPath || row.claimKey;
  const previewQuote = supports.find(isVerifiedSupport)?.supportingQuote.trim();
  const snippet = legacySnippet || supports.find((support) => support.supportingQuote.trim())?.supportingQuote.trim();
  const status = row.status === "supported" && !command.canApprove ? "needs_review" : row.status;
  const blocking = row.severity === "blocking" && row.status !== "approved";
  const bodyId = useId();
  const errors = (row.diagnostics ?? []).filter((diagnostic) => diagnostic.severity === "error").length;

  return (
    <li
      ref={itemRef}
      role="group"
      aria-label={`Evidence row: ${claimLabel}`}
      className={cn("scroll-mt-28 rounded-control", active && "ring-1 ring-dose-accent-strong")}
      onFocusCapture={() => {
        setFocused(true);
        handlers.onKeyHint(null);
      }}
      onBlurCapture={(event) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
      onKeyDownCapture={(event) => {
        if (!active || event.repeat || event.target !== document.activeElement || !isBareCommandKey(event.nativeEvent)) return;
        if (event.key !== "a" && event.key !== "r") return;
        event.preventDefault();
        if (event.key === "a") {
          if (command.approveDisabled) handlers.onKeyHint(approveNote(row, command.canApprove));
          else handlers.onApprove(row.claimKey);
        } else if (command.rejectDisabled) {
          handlers.onKeyHint("This row is already rejected.");
        } else {
          beginRejection();
        }
      }}
    >
      <h5 className="text-sm">
        <button
          ref={toggleRef}
          type="button"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={() => {
            if (!expanded) handlers.onRowExpanded(row.claimKey);
            setExpanded(!expanded);
          }}
          className={cn(
            "theme-dev-link-row flex min-h-11 w-full items-start gap-3 rounded-control px-2.5 py-2.5 text-left",
            active ? "[background:var(--theme-selected-control-bg)]" : expanded && "theme-dev-link-lead",
          )}
        >
          <span className="min-w-0 flex-1 space-y-1.5">
            <span className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
              <span className="theme-text-primary min-w-0 font-medium leading-snug">{claimLabel}</span>{" "}
              <span className="flex min-w-0 flex-wrap items-center gap-1.5 sm:max-w-[50%] sm:justify-end">
                {draft && !expanded ? <EditorStatusPill inline tone="caution">Rejection draft</EditorStatusPill> : null}
                {opened && !expanded && !draft ? (
                  <span className="theme-text-faint inline-flex items-center gap-1 text-xs" title="You opened this row">
                    <Icon icon="lucide:eye" size={14} />
                    Opened
                  </span>
                ) : null}
                {blocking ? (
                  <EditorStatusPill inline tone="caution" title="Required for publication">
                    Required{" "}
                  </EditorStatusPill>
                ) : null}
                <EditorStatusPill inline tone={citationTone({ kind: "status", value: status })}>
                  {CITATION_STATUS_LABEL[status]}
                </EditorStatusPill>
              </span>{" "}
            </span>
            {!expanded && previewQuote ? (
              <span className="theme-quote-accent-border theme-text-muted line-clamp-2 block border-l-2 pl-2.5 leading-6">
                {previewQuote}
              </span>
            ) : !expanded && snippet ? (
              <UnverifiedSnippet preview>{snippet}</UnverifiedSnippet>
            ) : null}
          </span>
          <ExpandIndicator isExpanded={expanded} className="mt-0.5 shrink-0" />
        </button>
      </h5>

      {undo ? <div className="px-2.5 pb-2"><CitationUndoBar offer={undo} /></div> : null}

      <div id={bodyId} hidden={!expanded} className="space-y-4 px-2.5 pb-4 pt-1">
        {expanded ? (
          <>
            {reviewerNote ? (
              <div className="space-y-1 rounded-card border border-[color:var(--editor-panel-border)] px-3 py-2">
                <RowLabel>{row.status === "rejected" ? "Why it was rejected" : "Reviewer note"}</RowLabel>
                <p className="theme-text-secondary text-sm">{reviewerNote}</p>
              </div>
            ) : null}

            {supports.length > 0 ? (
              <div className="space-y-4">
                {supports.map((support, index) => (
                  <figure key={`${row.claimKey}-${support.referenceId}-${index}`} className="space-y-1.5">
                    {isVerifiedSupport(support) ? (
                      <>
                        <CitationSupportQuote>{support.supportingQuote}</CitationSupportQuote>
                        <p className="theme-text-muted flex items-center gap-1.5 pl-3.5 text-xs">
                          <Icon icon="lucide:search-check" size={14} className="theme-success-text-strong shrink-0" />
                          {MATCH_WORDS[support.verifiedQuote?.matchType ?? ""] ?? "Checked against the source"}
                        </p>
                      </>
                    ) : (
                      <UnverifiedSnippet>{support.supportingQuote}</UnverifiedSnippet>
                    )}
                    <p className="theme-text-secondary text-sm">
                      <span className="theme-text-primary font-medium">Rationale: </span>
                      {support.rationale}
                    </p>
                    <CitationSource support={support} reference={references?.get(support.referenceId)} />
                  </figure>
                ))}
              </div>
            ) : null}

            {showLegacySnippet ? (
              <UnverifiedSnippet>{legacySnippet}</UnverifiedSnippet>
            ) : null}
            {showLegacyRationale ? <p className="theme-text-secondary text-sm">{row.supportRationale}</p> : null}

            {(row.diagnostics?.length ?? 0) > 0 ? (
              <div className="space-y-1.5">
                <RowLabel>Checks that flagged this row</RowLabel>
                <ul className="space-y-1.5">
                  {(row.diagnostics ?? []).map((diagnostic, index) => (
                    <li key={`${row.claimKey}-diagnostic-${index}`} className="flex gap-2 text-sm">
                      <Icon
                        icon={diagnostic.severity === "error" ? "lucide:triangle-alert" : "lucide:badge-alert"}
                        size={16}
                        className={cn("mt-0.5 shrink-0", diagnostic.severity === "error" ? "theme-danger-text-strong" : "theme-warning-text-strong")}
                      />
                      <span className="min-w-0">
                        <span className="theme-text-secondary">{diagnostic.message}</span>{" "}
                        <span className="theme-text-faint text-xs">({diagnostic.severity === "error" ? "error" : "warning"}, {diagnostic.code})</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {supports.length === 0 && !showLegacySnippet && !reviewerNote ? (
              <p className="theme-text-muted text-sm">No quote was found for this claim.</p>
            ) : null}

            {otherReferenceIds.length > 0 ? (
              <p className="theme-text-muted text-xs">References: {otherReferenceIds.join(", ")}</p>
            ) : null}
            <details className="theme-text-muted text-xs">
              <summary className="theme-focus-ring w-fit cursor-pointer py-1">Technical details</summary>
              {typeof row.confidence === "number" ? <p>{formatCitationConfidence(row.confidence)}</p> : null}
              {row.fieldPath ? <p>Field: {row.fieldPath}</p> : null}
              <p>Claim key: {row.claimKey}</p>
            </details>

            {draft ? (
              <CitationRejectForm
                draft={draft}
                revision={rowFingerprint(row)}
                pending={command.isPending}
                disabled={command.rejectDisabled}
                onChange={(next) => handlers.onDraftChange(row.claimKey, next)}
                onCancel={() => {
                  handlers.onDraftChange(row.claimKey, null);
                  toggleRef.current?.focus({ preventScroll: true });
                }}
                onConfirm={() => handlers.onReject(row.claimKey, draft)}
              />
            ) : (
              <div className="space-y-1.5">
                <p className="theme-text-muted text-xs">
                  {approveNote(row, command.canApprove)}
                  {errors > 0 && command.canApprove && row.status !== "approved"
                    ? ` A check flagged ${errors === 1 ? "an error" : `${errors} errors`}, so approving asks first.`
                    : ""}
                </p>
                <EditorActionGroup label="Evidence row decision actions">
                  <Button
                    variant="success"
                    size="sm"
                    disabled={command.approveDisabled}
                    aria-keyshortcuts={active && !command.approveDisabled ? "a" : undefined}
                    aria-busy={(command.isPending && pendingStatus === "approved") || undefined}
                    onClick={() => handlers.onApprove(row.claimKey)}
                  >
                    <Icon
                      icon={command.isPending && pendingStatus === "approved" ? "lucide:loader-2" : "lucide:badge-check"}
                      size={14}
                      className={command.isPending && pendingStatus === "approved" ? "motion-safe:animate-spin" : undefined}
                    />
                    {command.isPending && pendingStatus === "approved" ? "Approving" : "Approve"}
                    {active && !command.approveDisabled ? <KeyCap>a</KeyCap> : null}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="theme-danger-text-strong"
                    disabled={command.rejectDisabled}
                    aria-keyshortcuts={active && !command.rejectDisabled ? "r" : undefined}
                    aria-busy={(command.isPending && pendingStatus === "rejected") || undefined}
                    onClick={beginRejection}
                  >
                    <Icon
                      icon={command.isPending && pendingStatus === "rejected" ? "lucide:loader-2" : "lucide:x-circle"}
                      size={14}
                      className={command.isPending && pendingStatus === "rejected" ? "motion-safe:animate-spin" : undefined}
                    />
                    {command.isPending && pendingStatus === "rejected" ? "Rejecting" : "Reject"}
                    {active && !command.rejectDisabled ? <KeyCap>r</KeyCap> : null}
                  </Button>
                </EditorActionGroup>
              </div>
            )}
          </>
        ) : null}
      </div>
    </li>
  );
}
