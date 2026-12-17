"use client";

import { useState } from "react";

import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { TOUCH_PILL } from "@/components/ui/touchTargets";
import { ConfirmDialog, Notice } from "@/features/dev/components";
import { cn } from "@/lib/utils";
import { describeBatchSignOffResult } from "./reviewDockModel";
import type { ReviewQueueEntry } from "./reviewQueue";
import type { ReviewBatchSignOff as BatchState } from "./useReviewWrites";

type Candidate = Pick<ReviewQueueEntry, "slug" | "name" | "status" | "flagSummary"> & { publishedRevision: string };

export function ReviewBatchSignOff({
  candidates,
  offer,
  filtered,
  frozen,
  batch,
}: {
  candidates: readonly Candidate[];
  offer: boolean;
  filtered: boolean;
  frozen: boolean;
  batch: BatchState;
}) {
  const [confirming, setConfirming] = useState<readonly Candidate[] | null>(null);
  const { running, result, error, errorKind, signOff, clear } = batch;
  if (!offer && !result && !error) return null;

  const count = candidates.length;
  const flagged = confirming?.filter((entry) => entry.flagSummary).length ?? 0;
  const changed = confirming?.filter((entry) => entry.status === "stale").length ?? 0;
  const label = `Confirm all ${count.toLocaleString()} ${filtered ? "shown" : "waiting"} reviewed…`;

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-2 px-4 pt-4 sm:px-6">
      {offer ? (
        <section
          aria-label="Confirm reviews in bulk"
          className="theme-divider flex flex-col gap-2 rounded-card border px-4 py-2.5 text-sm sm:flex-row sm:items-center"
        >
          <p className="theme-text-secondary flex min-w-0 flex-1 items-center gap-2">
            <Icon icon="lucide:list-checks" size={15} className="theme-text-faint shrink-0" aria-hidden />
            <span>
              {count.toLocaleString()} {count === 1 ? "article" : "articles"} {filtered ? "in this view" : "in the queue"} {count === 1 ? "waits" : "wait"} for review.
              {frozen ? " Writes are paused, so bulk confirmation waits until they resume." : null}
            </span>
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={cn("shrink-0 gap-2 self-start sm:self-auto", TOUCH_PILL)}
            disabled={frozen || running}
            aria-busy={running || undefined}
            aria-haspopup="dialog"
            onClick={() => {
              clear();
              setConfirming([...candidates]);
            }}
          >
            <Icon icon="lucide:badge-check" size={15} />
            {running ? "Confirming…" : label}
          </Button>
        </section>
      ) : null}
      {error ? (
        <Notice
          tone={errorKind === "frozen" ? "warning" : "danger"}
          message={error}
          className="text-sm"
          dismiss={clear}
        />
      ) : null}
      {result ? (
        <Notice
          tone={result.skipped.length > 0 ? "warning" : "success"}
          title={describeBatchSignOffResult(result.signed.length, result.skipped.length)}
          message={result.skipped.length > 0 ? (
            <ul className="space-y-0.5">
              {result.skipped.map((entry) => (
                <li key={entry.slug}>
                  <span className="font-medium">{entry.name}</span>: {entry.reason}
                </li>
              ))}
            </ul>
          ) : undefined}
          className="text-sm"
          dismiss={clear}
          autoClearMs={result.skipped.length > 0 ? null : undefined}
        />
      ) : null}
      <ConfirmDialog
        onClose={() => setConfirming(null)}
        request={confirming ? {
          title: `Confirm ${confirming.length.toLocaleString()} ${confirming.length === 1 ? "article" : "articles"} reviewed?`,
          description: (
            <>
              This signs off the current published version of each article under your name.
              {changed > 0 ? ` ${changed.toLocaleString()} changed since their last sign-off.` : null}
              {flagged > 0 ? ` ${flagged.toLocaleString()} ${flagged === 1 ? "has" : "have"} open flags, which stay in place.` : null}
              {" "}Held articles and any article edited after you loaded it are skipped.
            </>
          ),
          affected: confirming.map((entry) => entry.name),
          affectedLabel: `${confirming.length.toLocaleString()} ${confirming.length === 1 ? "article" : "articles"}`,
          confirmLabel: `Confirm ${confirming.length.toLocaleString()} reviewed`,
          onConfirm: () => signOff(confirming),
        } : null}
      />
    </div>
  );
}
