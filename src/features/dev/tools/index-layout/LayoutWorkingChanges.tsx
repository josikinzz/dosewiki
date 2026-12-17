"use client";

import { useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { ExpandIndicator } from "@/components/common/ExpandButton";
import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { Notice } from "@/features/dev/components";
import { DiffPreview } from "@/features/dev/components/DiffPreview";
import type { DevCommitControls } from "../../pages/useDevModeSaveActions";
import { DevWorkingChangesPanel } from "../../pages/DevWorkingChangesPanel";
import type { IndexLayoutTabProps } from "./types";

type Props = Pick<IndexLayoutTabProps, "datasetMarkdown" | "hasDatasetChanges" | "onCopyDatasetMarkdown" | "onDownloadDatasetMarkdown"> & {
  commit: DevCommitControls;
  id: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  expanded: boolean;
  onCollapse: () => void;
  pendingSummary: string;
  publishingNote: string;
  saveKeyLabel: string;
  onCommit: () => void;
  conflict: boolean;
  onLoadLatest?: () => void;
  children: ReactNode;
};

function LayoutDiff({ datasetMarkdown, onCopyDatasetMarkdown, onDownloadDatasetMarkdown, disabled }: Pick<Props,
  "datasetMarkdown" | "onCopyDatasetMarkdown" | "onDownloadDatasetMarkdown"> & { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; message: string } | null>(null);
  const id = useId();
  if (!datasetMarkdown?.trim()) return null;

  return (
    <div className="space-y-2">
      <Button type="button" variant="ghost" size="sm" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {open ? "Hide the full diff" : "Show the full diff"}
        <ExpandIndicator isExpanded={open} />
      </Button>
      <div id={id} hidden={!open} className="space-y-2">
        {open ? <DiffPreview diffText={datasetMarkdown} maxHeight={320} /> : null}
        <div role="group" aria-label="Diff actions" className="flex flex-wrap gap-2">
          {onCopyDatasetMarkdown ? (
            <Button type="button" variant="outline" size="xs" disabled={disabled} onClick={async () => {
              try {
                await onCopyDatasetMarkdown();
                setFeedback({ tone: "success", message: "Copied the diff." });
              } catch {
                setFeedback({ tone: "danger", message: "Could not copy the diff. Download it instead." });
              }
            }}>Copy diff</Button>
          ) : null}
          {onDownloadDatasetMarkdown ? (
            <Button type="button" variant="outline" size="xs" disabled={disabled} onClick={() => {
              onDownloadDatasetMarkdown();
              setFeedback({ tone: "success", message: "Downloaded the diff." });
            }}>Download .diff</Button>
          ) : null}
        </div>
        {feedback ? <Notice placement="inline" tone={feedback.tone} dismiss={() => setFeedback(null)}>{feedback.message}</Notice> : null}
      </div>
    </div>
  );
}

export function LayoutWorkingChanges({
  commit, id, headingRef, expanded, onCollapse, pendingSummary, publishingNote, saveKeyLabel, onCommit,
  conflict, onLoadLatest, children, hasDatasetChanges, ...diff
}: Props) {
  const production = commit.destination === "production";
  const blocked = commit.hasPendingChanges && commit.blockedReason;
  const tags = commit.scope.find((entry) => entry.id === "articles");
  // Keep the shared panel mounted for receipts even after the save notice times out.
  const [receipt, setReceipt] = useState(commit.notice?.type === "success");
  const [seenNotice, setSeenNotice] = useState(commit.notice);
  if (seenNotice !== commit.notice) {
    setSeenNotice(commit.notice);
    if (commit.notice) setReceipt(commit.notice.type === "success");
  }
  const showPanel = expanded || blocked || commit.rebase || commit.notice || receipt || commit.isSaving;
  const compactRef = useRef<HTMLDivElement>(null);

  return (
    <>
      {showPanel ? (
        <DevWorkingChangesPanel
          id={id}
          headingRef={headingRef}
          commit={{ ...commit, dialog: null, dismissNotice: () => { setReceipt(false); commit.dismissNotice(); } }}
          idleSummary="No pending changes"
          pendingSummary={pendingSummary}
          summaryNote={commit.hasPendingChanges ? (
            <>
              {publishingNote}
              {tags && ` Includes ${tags.label} (${tags.countLabel}).`}
            </>
          ) : undefined}
          describeFailure={() => conflict ? {
            message: "Someone published a newer index layout. Your changes are still in your draft.",
            actions: onLoadLatest ? (
              <Button type="button" variant="outline" size="xs" onClick={onLoadLatest}>Load the latest layout</Button>
            ) : undefined,
          } : null}
          saveKeyLabel={saveKeyLabel}
          onCommit={onCommit}
          changes={expanded ? (
            <>
              <Button type="button" variant="ghost" size="sm" onClick={() => {
                onCollapse();
                requestAnimationFrame(() => (compactRef.current ?? headingRef.current)?.focus());
              }}>
                Hide changes
                <ExpandIndicator isExpanded />
              </Button>
              {children}
              {hasDatasetChanges ? <LayoutDiff {...diff} disabled={commit.isSaving} /> : null}
            </>
          ) : null}
        />
      ) : (
        <div id={id} ref={compactRef} tabIndex={-1} className="theme-focus-ring flex min-w-0 items-center justify-between gap-2 rounded-control">
          <p aria-live="polite" className="theme-text-muted text-sm tabular-nums">
            {commit.hasPendingChanges ? pendingSummary : "No pending changes"}
            {tags && commit.hasPendingChanges ? <span className="block text-xs sm:ml-2 sm:inline">{`Includes ${tags.label} (${tags.countLabel})`}</span> : null}
          </p>
          <div className="flex shrink-0 items-center gap-2">
            {commit.health}
            <Button
              type="button"
              size="sm"
              variant={commit.canCommit ? "accent" : "outline"}
              disabled={!commit.canCommit}
              aria-keyshortcuts="Meta+S Control+S"
              onClick={onCommit}
            >
              <Icon icon={production ? "lucide:upload" : "lucide:send"} size={15} className="hidden sm:inline" />
              {production ? "Commit to production" : "Submit for review"}
              <span aria-hidden className="hidden [@media(pointer:fine)]:sm:inline">
                <kbd className="theme-dev-kbd !text-current opacity-70">{saveKeyLabel}</kbd>
              </span>
            </Button>
          </div>
        </div>
      )}
      {commit.dialog}
    </>
  );
}
