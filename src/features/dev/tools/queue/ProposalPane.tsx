"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TOUCH_ICON } from "@/components/ui/touchTargets";
import { EditorField, EditorPanel, EditorStatusPill, Notice, type NoticeMessage } from "@/features/dev/components";
import { formatReviewerIdentity } from "@/features/dev/tools/reviewerIdentity";
import { cn } from "@/lib/utils";

import {
  ProposalChanges,
  ProposalDiscussion,
  ProposalFacts,
  ProposalFeedback,
  ProposalNextStep,
  ProposalOtherEditors,
  ProposalTargets,
  ProposalTime,
} from "./ProposalReview";
import {
  RECHECK_LABEL,
  STATUS_LABELS,
  STATUS_PILL_TONE,
  approveBlocker,
  describeDrift,
  isOpenProposal,
  reviewActionsFor,
  targetDrift,
  type ProposalDetail,
  type ProposalHold,
} from "./queueModel";

export type QueuePendingAction = "approve" | "reject" | "revert" | "comment" | "load" | "claim" | "release";

const PENDING_LABEL: Record<QueuePendingAction, string> = {
  approve: "Applying",
  reject: "Rejecting",
  revert: "Reverting",
  comment: "Posting the comment",
  load: "Loading into the editor",
  claim: "Claiming",
  release: "Releasing",
};

const LOAD_DESCRIPTION =
  "Load into editor opens these changes in Substances against the latest content, so a revision can be submitted. The revision replaces this proposal.";

function KeyCap({ children }: { children: string }) {
  return (
    <span aria-hidden className="[@media(pointer:coarse)]:hidden">
      <kbd className="theme-dev-kbd !text-current opacity-70">{children}</kbd>
    </span>
  );
}

export type ProposalPaneProps = {
  proposal: ProposalDetail;
  canApprove: boolean;
  canLoad: boolean;
  headingId: string;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  position: { index: number; total: number } | null;
  onMove: (direction: 1 | -1) => void;
  onBackToList: () => void;
  onCopyLink: () => void;
  copied: boolean;
  hiddenByList?: ReactNode;
  newerRevision: { id: string; summary: string } | null;
  onOpenProposal: (id: string) => void;
  commentText: string;
  onCommentTextChange: (value: string) => void;
  onComment: () => void;
  commentNotice: NoticeMessage | null;
  onDismissCommentNotice: () => void;
  commentRef?: RefObject<HTMLTextAreaElement | null>;
  rejectNote: string;
  onRejectNoteChange: (value: string) => void;
  rejectRef?: RefObject<HTMLTextAreaElement | null>;
  pending: QueuePendingAction | null;
  busy: boolean;
  frozen: boolean;
  notice: NoticeMessage | null;
  onDismissNotice: () => void;
  nextWaiting: { summary: string; onOpen: () => void } | null;
  hold: ProposalHold | null;
  onClaim: () => void;
  onRelease: () => void;
  onApprove: () => void;
  onReject: () => void;
  onRevert: () => void;
  onLoadIntoEditor: () => void;
};

export function ProposalPane(props: ProposalPaneProps) {
  const {
    proposal,
    canApprove,
    canLoad,
    headingId,
    headingRef,
    position,
    onMove,
    onBackToList,
    onCopyLink,
    copied,
    hiddenByList,
    newerRevision,
    onOpenProposal,
    commentText,
    onCommentTextChange,
    onComment,
    commentNotice,
    onDismissCommentNotice,
    commentRef,
    rejectNote,
    onRejectNoteChange,
    rejectRef,
    pending,
    busy,
  } = props;
  const actions = reviewActionsFor(proposal.status);
  const decides = canApprove && (actions.approve || actions.reject);
  const open = isOpenProposal(proposal.status);

  const reviewRef = useRef<HTMLDivElement>(null);
  const decisionRef = useRef<HTMLElement>(null);
  const changesRef = useRef<HTMLHeadingElement>(null);
  const [pinDecision, setPinDecision] = useState(false);
  useEffect(() => {
    if (!reviewRef.current || typeof IntersectionObserver === "undefined") return;
    // Reserve space for the first changed value and the controls before pinning them.
    const observer = new IntersectionObserver(([entry]) => setPinDecision(entry.isIntersecting), {
      rootMargin: "0px 0px -320px",
    });
    observer.observe(reviewRef.current);
    return () => observer.disconnect();
  }, []);

  const showChanges = () => {
    changesRef.current?.focus({ preventScroll: true });
    changesRef.current?.scrollIntoView({ block: "start" });
  };

  const showDecision = () => {
    decisionRef.current?.focus({ preventScroll: true });
    decisionRef.current?.scrollIntoView({ block: "center" });
  };

  const pager = position ? (
    <div className="flex items-center gap-1">
      <span className="theme-text-muted px-1 text-xs tabular-nums">
        {position.index + 1} of {position.total}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn("size-8", TOUCH_ICON)}
        aria-label="Previous proposal"
        aria-keyshortcuts="k"
        title="Previous proposal (k)"
        disabled={position.index <= 0 || busy}
        onClick={() => onMove(-1)}
      >
        <Icon icon="lucide:chevron-up" size={16} />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn("size-8", TOUCH_ICON)}
        aria-label="Next proposal"
        aria-keyshortcuts="j"
        title="Next proposal (j)"
        disabled={position.index >= position.total - 1 || busy}
        onClick={() => onMove(1)}
      >
        <Icon icon="lucide:chevron-down" size={16} />
      </Button>
    </div>
  ) : null;

  return (
    <EditorPanel className="overflow-visible">
      <header className="theme-portal-rule space-y-2 border-b px-4 py-3 wrap-anywhere sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2 lg:hidden">
          <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={onBackToList}>
            <Icon icon="lucide:arrow-left" size={14} />
            Back to list
          </Button>
          {pager}
        </div>

        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            aria-describedby={position ? `${headingId}-position` : undefined}
            className="theme-accent-heading theme-focus-ring min-w-0 grow basis-48 text-xl font-semibold leading-tight"
          >
            {proposal.summary || "Untitled proposal"}
          </h3>
          {position ? (
            <span id={`${headingId}-position`} hidden>Proposal {position.index + 1} of {position.total}</span>
          ) : null}
          <div className="-mr-2 -mt-1 flex flex-wrap items-center gap-1">
            <Button type="button" variant="ghost" size="sm" onClick={onCopyLink} aria-live="polite">
              <Icon icon={copied ? "lucide:check" : "lucide:link"} size={14} />
              {copied ? "Copied" : "Copy link"}
            </Button>
            <span className="hidden lg:contents">{pager}</span>
          </div>
        </div>

        <div className="theme-text-muted flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm">
          <span>
            {proposal.isAuthor ? "Your proposal" : <>By <span className="theme-text-secondary font-medium">{proposal.proposerName}</span></>}
          </span>
          <span aria-hidden>·</span>
          <span>
            {open ? "Waiting since " : "Submitted "}
            <ProposalTime iso={proposal.createdAt} />
          </span>
          <EditorStatusPill inline tone={STATUS_PILL_TONE[proposal.status]}>
            {STATUS_LABELS[proposal.status]}
          </EditorStatusPill>
        </div>
        {props.hold && actions.approve ? <HoldLine {...props} hold={props.hold} /> : null}
        {hiddenByList ? <div className="theme-text-muted text-sm">{hiddenByList}</div> : null}
      </header>

      <div className="space-y-4 px-4 py-4 wrap-anywhere sm:px-5">
        <div className="space-y-3">
          <ProposalNextStep proposal={proposal} canApprove={canApprove} />
          {proposal.status === "superseded" && newerRevision ? (
            <p className="pl-[1.625rem] text-sm">
              <Button type="button" variant="link" size="auto" className="text-sm" onClick={() => onOpenProposal(newerRevision.id)}>
                Open the newer revision: {newerRevision.summary}
              </Button>
            </p>
          ) : null}
        </div>
        <ProposalFeedback proposal={proposal} />
        <ProposalFacts proposal={proposal} showStatus={false} showProposer={false} />
        <ProposalTargets proposal={proposal} showDrift={false} />
      </div>
      <div ref={reviewRef} className="space-y-6 px-4 pb-5 wrap-anywhere sm:px-5 [&_:is(input,button,textarea,select,a)]:scroll-mb-48 [&_:is(input,button,textarea,select,a)]:scroll-mt-28">
        <ProposalChanges
          proposal={proposal}
          headingRef={changesRef}
          action={decides ? (
            <Button type="button" size="sm" variant="link" className="px-0 sm:hidden" onClick={showDecision}>
              Go to decision
            </Button>
          ) : null}
        />
        <ProposalOtherEditors proposal={proposal} />
        {canLoad && decides ? (
          <section className="space-y-2">
            <h4 className="theme-accent-heading text-sm font-semibold">Revise it yourself</h4>
            <p className="theme-text-secondary max-w-prose text-sm leading-6">{LOAD_DESCRIPTION}</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              aria-busy={pending === "load" || undefined}
              onClick={props.onLoadIntoEditor}
            >
              <Icon icon="lucide:file-pen-line" size={14} />
              {pending === "load" ? PENDING_LABEL.load : "Load into editor"}
            </Button>
          </section>
        ) : null}
        <ProposalDiscussion
          proposal={proposal}
          canApprove={canApprove}
          commentText={commentText}
          onCommentTextChange={onCommentTextChange}
          onComment={onComment}
          busy={busy}
          posting={pending === "comment"}
          notice={commentNotice}
          onDismissNotice={onDismissCommentNotice}
          fieldRef={commentRef}
        />
        {canApprove && actions.reject ? (
          <EditorField
            htmlFor={`queue-reject-note-${proposal._id}`}
            label="Rejection note"
            description={proposal.isAuthor ? "Required to reject. Rejecting your own proposal withdraws it." : "Required to reject. The proposer sees it."}
          >
            <Textarea
              ref={rejectRef}
              id={`queue-reject-note-${proposal._id}`}
              textareaSize="sm"
              value={rejectNote}
              disabled={busy}
              aria-keyshortcuts="n"
              onChange={(event) => onRejectNoteChange(event.target.value)}
              placeholder="Explain why these changes should not be published."
            />
          </EditorField>
        ) : null}
      </div>

      <DecisionDock {...props} decides={decides} decisionRef={decisionRef} pinned={pinDecision} onShowChanges={showChanges} />
    </EditorPanel>
  );
}

function DecisionDock(props: ProposalPaneProps & {
  decides: boolean;
  decisionRef: RefObject<HTMLElement | null>;
  pinned: boolean;
  onShowChanges: () => void;
}) {
  const {
    proposal,
    canApprove,
    canLoad,
    rejectNote,
    rejectRef,
    pending,
    busy,
    frozen,
    notice,
    onDismissNotice,
    nextWaiting,
    pinned,
    onShowChanges,
    decides,
    onApprove,
    onReject,
    onRevert,
    onLoadIntoEditor,
  } = props;
  const actions = reviewActionsFor(proposal.status);
  const revert = canApprove && actions.revert;
  const blocker = canApprove && actions.approve ? approveBlocker(proposal) : null;
  const drift = canApprove && actions.approve && !blocker ? describeDrift(targetDrift(proposal)) : null;
  const noteMissing = actions.reject && rejectNote.trim().length === 0;
  const dockLoad = canLoad && !decides;
  const hasDecision = decides || revert || dockLoad;
  const approveLabel = drift ? RECHECK_LABEL : "Approve and apply";
  const pendingWords = pending === "approve" && drift ? "Rechecking" : pending && pending !== "comment" ? PENDING_LABEL[pending] : null;
  if (!hasDecision && !notice && !pendingWords && !(frozen && decides)) return null;

  return (
    <footer
      ref={props.decisionRef}
      tabIndex={-1}
      className={cn(
        "theme-portal-rule bottom-0 z-10 space-y-2 rounded-b-[inherit] border-t bg-[var(--editor-panel-bg)]/95 px-4 py-2.5 backdrop-blur wrap-anywhere sm:px-5",
        pinned && (decides ? "sm:[@media(min-height:36rem)]:sticky" : "[@media(min-height:36rem)]:sticky"),
      )}
      aria-label="Decision"
    >
      {notice ? (
        <Notice placement="inline" tone={notice.tone} title={notice.title} dismiss={onDismissNotice}>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{notice.message}</span>
            {nextWaiting ? (
              <Button type="button" variant="link" size="auto" className="text-sm" disabled={busy} onClick={nextWaiting.onOpen}>
                Next waiting: {nextWaiting.summary}
              </Button>
            ) : null}
          </span>
        </Notice>
      ) : null}
      {pendingWords ? (
        <p className="theme-text-muted flex items-center gap-2 text-sm" role="status" aria-live="polite">
          <Icon icon="lucide:loader-circle" size={14} className="motion-safe:animate-spin" />
          {pendingWords}. Wait for it to finish before picking another proposal.
        </p>
      ) : null}
      {frozen && !notice && hasDecision ? (
        <p className="theme-text-muted flex items-center gap-2 text-xs">
          <Icon icon="lucide:circle-pause" size={13} className="theme-warning-text-strong shrink-0" />
          Writes are paused right now; a decision will not save until they resume.
        </p>
      ) : null}
      {blocker ? (
        <p id={`${proposal._id}-approve-why`} className="theme-text-muted text-xs">
          {blocker}
        </p>
      ) : drift ? (
        <p id={`${proposal._id}-approve-why`} className="theme-warning-text-strong flex gap-2 text-xs">
          <Icon icon="lucide:triangle-alert" size={13} className="mt-0.5 shrink-0" />
          {drift}
        </p>
      ) : null}

      {hasDecision ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Decide">
          <Button
            type="button"
            size="sm"
            variant="link"
            className="min-w-0 max-w-full grow basis-40 justify-start px-0"
            onClick={onShowChanges}
          >
            View changes
            <span className="theme-text-muted max-w-48 truncate font-normal">· {proposal.summary || "Untitled proposal"}</span>
          </Button>
          {canApprove && actions.approve ? (
            <Button
              type="button"
              size="sm"
              variant="accent"
              className="h-auto min-h-8 whitespace-normal py-1"
              disabled={busy || blocker !== null}
              aria-keyshortcuts="a"
              aria-busy={pending === "approve" || undefined}
              aria-describedby={blocker || drift ? `${proposal._id}-approve-why` : undefined}
              onClick={onApprove}
            >
              {pending === "approve" ? pendingWords : approveLabel}
              {blocker ? null : <KeyCap>a</KeyCap>}
            </Button>
          ) : null}
          {canApprove && noteMissing ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="px-1"
              id={`${proposal._id}-reject-why`}
              onClick={() => rejectRef?.current?.focus()}
            >
              Write the note
              <span className="sr-only"> required to reject. The proposer will see it.</span>
            </Button>
          ) : null}
          {canApprove && actions.reject ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || noteMissing}
              aria-keyshortcuts="r"
              aria-busy={pending === "reject" || undefined}
              aria-describedby={noteMissing ? `${proposal._id}-reject-why` : undefined}
              onClick={onReject}
            >
              {pending === "reject" ? PENDING_LABEL.reject : "Reject"}
              <KeyCap>r</KeyCap>
            </Button>
          ) : null}
          {revert ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="theme-danger-text-strong"
              disabled={busy}
              aria-busy={pending === "revert" || undefined}
              onClick={onRevert}
            >
              <Icon icon="lucide:undo-2" size={14} />
              {pending === "revert" ? PENDING_LABEL.revert : "Revert"}
            </Button>
          ) : null}
          {dockLoad ? (
            <Button
              type="button"
              size="sm"
              variant="accent"
              disabled={busy}
              aria-busy={pending === "load" || undefined}
              aria-describedby={`${proposal._id}-load-why`}
              onClick={onLoadIntoEditor}
            >
              <Icon icon="lucide:file-pen-line" size={14} />
              {pending === "load" ? PENDING_LABEL.load : "Load into editor"}
            </Button>
          ) : null}
        </div>
      ) : null}

      {dockLoad ? (
        <p id={`${proposal._id}-load-why`} className="theme-text-muted text-xs">
          Opens in Substances against the latest content. Submitting a revision replaces this proposal.
        </p>
      ) : null}
    </footer>
  );
}

function HoldLine({ hold, busy, pending, onClaim, onRelease }: ProposalPaneProps & { hold: ProposalHold }) {
  let icon = "lucide:user-round";
  let iconClass = "theme-text-faint";
  let sentence: ReactNode;
  let action: { label: string; kind: "claim" | "release"; onClick: () => void } | null = null;
  switch (hold.kind) {
    case "open":
      sentence = "Nobody is reviewing this yet.";
      action = { label: "Claim", kind: "claim", onClick: onClaim };
      break;
    case "mine":
      icon = "lucide:user-round-check";
      iconClass = "theme-icon-accent";
      sentence = <>You are reviewing this{hold.at ? <>, since <ProposalTime iso={hold.at} /></> : null}.</>;
      action = { label: "Release", kind: "release", onClick: onRelease };
      break;
    case "other":
      sentence = (
        <>
          Claimed by {formatReviewerIdentity(hold.by) ?? hold.by}
          {hold.at ? <>, <ProposalTime iso={hold.at} /></> : null}. Claims are advisory; you can still decide.
        </>
      );
      break;
    case "unknown":
      sentence = "Could not load who is reviewing this. Refresh to check.";
      break;
  }
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
      <Icon icon={icon} size={16} className={cn("shrink-0", iconClass)} />
      <p className={cn("min-w-0 flex-1 text-sm", hold.kind === "mine" ? "theme-text-primary font-medium" : "theme-text-secondary")}>
        {sentence}
      </p>
      {action ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="ml-auto"
          disabled={busy}
          aria-busy={pending === action.kind || undefined}
          onClick={action.onClick}
        >
          {pending === action.kind ? PENDING_LABEL[action.kind] : action.label}
        </Button>
      ) : null}
    </div>
  );
}
