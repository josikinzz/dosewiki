"use client";

import { useState } from "react";

import { ExpandButton } from "@/components/common/ExpandButton";
import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { EditorStatusPill, useConfirm } from "@/features/dev/components";
import type { PublicationReceipt } from "@server/next/publicationDispatch";
import type { PageReviewPacket } from "@server/translation/narrativeReview";
import type { TranslationRecordKind } from "@server/translation/liveTranslation";
import { formatReviewReason } from "@server/translation/reviewReason";
import { count, languageLabel } from "./glossaryModel";
import { When } from "./workbenchParts";

type PageResult = { approved: number; publication: PublicationReceipt[] };

async function postPageAction(body: Record<string, unknown>): Promise<PageResult> {
  const response = await fetch("/api/dev/translation-page", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Unable to change the page review.");
  return { approved: Number(result.approved ?? 0), publication: result.publication ?? [] };
}

export function PageLockControls({ locale, kind, slug, sourceVersion, page, tally, busy, setBusy, onChanged, onError }: {
  locale: string;
  kind: TranslationRecordKind;
  slug: string;
  sourceVersion: string;
  page: PageReviewPacket;
  tally: { humanApproved: number; total: number };
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onChanged: (message: string, publication: PublicationReceipt[]) => Promise<void>;
  onError: (message: string) => void;
}) {
  const { confirm, dialog } = useConfirm();
  const [historyOpen, setHistoryOpen] = useState(false);
  const { lock, blockers } = page;
  const remaining = tally.total - tally.humanApproved;
  const blocked = blockers.untranslated > 0;
  const run = async (body: Record<string, unknown>, success: (result: PageResult) => string) => {
    setBusy(true);
    try {
      const result = await postPageAction({ locale, kind, slug, expectedPageRevision: lock.revision, ...body });
      await onChanged(success(result), result.publication);
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : "Unable to change the page review.");
    } finally {
      setBusy(false);
    }
  };
  const approve = () => confirm({
    title: `Approve every paragraph as shown and lock this page in ${languageLabel(locale)}?`,
    description: remaining > 0
      ? `${count(remaining, "paragraph")} not yet approved will be approved exactly as readers see them now. The page is then left out of automatic retranslation while its English stays the same. If a paragraph's English changes, readers see the machine translation of the new English until someone approves it again, and it goes to the Inbox; a glossary change that affects an approved paragraph sends it to the Inbox and keeps its wording.`
      : "Every paragraph is already approved. Locking leaves the page out of automatic retranslation while its English stays the same. If a paragraph's English changes, readers see the machine translation of the new English until someone approves it again, and it goes to the Inbox; a glossary change that affects an approved paragraph sends it to the Inbox and keeps its wording.",
    confirmLabel: "Approve and lock",
    onConfirm: () => run(
      { action: "approve-lock", sourceVersion, pageVersion: page.version, reason: { kind: "unspecified", note: "Approved the page as shown and locked it." } },
      (result) => `Locked. ${result.approved > 0 ? `Approved ${count(result.approved, "paragraph")} as shown.` : "No paragraph needed approval."}`,
    ),
  });
  const unlock = () => confirm({
    title: `Unlock this page in ${languageLabel(locale)}?`,
    description: "Approved paragraphs keep their wording. Unapproved paragraphs on the page go back to automatic retranslation.",
    confirmLabel: "Unlock",
    destructive: true,
    onConfirm: () => run(
      { action: "unlock", reason: { kind: "unspecified", note: "Unlocked the page for automatic retranslation." } },
      () => "Unlocked. Approved wording is unchanged.",
    ),
  });
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {lock.locked ? (
          <EditorStatusPill tone="success" inline>
            <Icon icon="lucide:lock" size={12} aria-hidden />
            Locked{lock.lockedBy ? ` by ${lock.lockedBy}` : ""}{lock.lockedAt ? <>, <When at={lock.lockedAt} /></> : null}
          </EditorStatusPill>
        ) : (
          <EditorStatusPill tone="neutral" inline>Not locked</EditorStatusPill>
        )}
        <Button type="button" size="sm" variant={lock.locked ? "outline" : "accent"} disabled={busy || blocked} onClick={approve}>
          <Icon icon="lucide:lock" size={14} />
          {lock.locked ? "Approve changes and keep locked" : "Approve and lock page"}
        </Button>
        {lock.locked ? (
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={unlock}>
            <Icon icon="lucide:lock-open" size={14} />
            Unlock
          </Button>
        ) : null}
      </div>
      {blocked ? (
        <p className="theme-text-muted text-xs">
          {`${count(blockers.untranslated, "paragraph has", "paragraphs have")} no translation yet.`}
        </p>
      ) : null}
      <ExpandButton variant="inline" className="-ml-1 text-current" isExpanded={historyOpen} ariaLabel="Page review history" onToggle={() => setHistoryOpen(!historyOpen)}>
        Page history
      </ExpandButton>
      {historyOpen ? (
        page.history.length === 0 ? (
          <p className="theme-text-faint text-xs">This page has never been locked.</p>
        ) : (
          <ul className="theme-dev-link-list" aria-label="Page review history">
            {page.history.map((entry) => (
              <li key={entry.revision} className="theme-text-secondary py-1.5 text-sm">
                {entry.action === "lock" ? "Locked" : "Unlocked"} by {entry.actor}, <When at={entry.createdAt} />.
                {entry.action === "lock" && entry.detail.paragraphs !== undefined ? ` Approved ${count(entry.detail.approved ?? 0, "paragraph")} of ${entry.detail.paragraphs} as shown.` : ""}
                {" "}{formatReviewReason(entry.reason)}
              </li>
            ))}
          </ul>
        )
      ) : null}
      {dialog}
    </div>
  );
}
