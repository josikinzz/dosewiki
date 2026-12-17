"use client";

import { Button } from "@/components/ui/button";
import { MergeConflictChoices } from "@/features/dev/components/MergeConflictChoices";
import { ARTICLE_PATCH_FIELDS, fieldChangesAt, type ArticleFieldChange } from "../../../../lib/proposals/articlePatch";
import type { MergeConflict, MergeSide, ThreeWayMerge } from "../../../../lib/proposals/threeWayMerge";
import { ArticleChangeDiff, displayValue } from "./ArticleChangeDiff";
import { placeWords } from "./changeNote";

export function mergePlaceWords(path: string): string {
  return path.endsWith(" order") ? `${placeWords(path.slice(0, -" order".length))} › Order` : placeWords(path);
}

function articleFields(changes: ArticleFieldChange[]): ArticleFieldChange[] {
  return changes.filter((change) => (ARTICLE_PATCH_FIELDS as readonly string[]).includes(change.path.split(/[.[ ]/, 1)[0]));
}

export type ArticleMergeReviewProps = {
  merge: ThreeWayMerge<unknown>;
  choices: Readonly<Record<string, MergeSide>>;
  onChoose: (path: string, side: MergeSide) => void;
  onDiscardSavedDraft?: () => void;
  onApplySelectedFields?: () => void;
  busy?: boolean;
};

function DiscardSavedDraft({ onDiscardSavedDraft, busy }: Pick<ArticleMergeReviewProps, "onDiscardSavedDraft" | "busy">) {
  if (!onDiscardSavedDraft) return null;
  return <Button type="button" variant="outline" className="h-auto min-h-11 max-w-full whitespace-normal" disabled={busy} onClick={onDiscardSavedDraft}>
    {"Discard saved draft & start from latest"}
  </Button>;
}

function RecoveryField({ conflict, selected, busy, onChoose }: {
  conflict: MergeConflict; selected: boolean; busy?: boolean; onChoose: ArticleMergeReviewProps["onChoose"];
}) {
  const place = mergePlaceWords(conflict.path);
  return <div role="group" aria-label={place} className="min-w-0 space-y-3 border-b border-dose-border pb-4 last:border-0 last:pb-0">
    <label className="theme-text-primary flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
      <input
        type="checkbox"
        checked={selected}
        disabled={busy}
        onChange={(event) => onChoose(conflict.path, event.target.checked ? "mine" : "theirs")}
        className="size-4 accent-dose-accent-strong"
      />
      Re-apply {place} from my saved draft
    </label>
    <p className="theme-text-faint text-xs">Latest published version compared with your saved draft</p>
    <ArticleChangeDiff changes={fieldChangesAt(conflict.theirs, conflict.mine, conflict.path)} />
  </div>;
}

function BaseUnavailable({ merge, choices, onChoose, onDiscardSavedDraft, onApplySelectedFields, busy }: ArticleMergeReviewProps) {
  const selected = merge.conflicts.filter((conflict) => choices[conflict.path] === "mine").length;
  return <div className="min-w-0 space-y-6">
    <section aria-label="Base version unavailable" className="min-w-0 space-y-2">
      <h3 className="theme-text-primary font-semibold">Base version unavailable</h3>
      <p className="theme-text-muted text-sm">This saved draft started from an older version of the article, and that version is no longer in the revision history. Without it there is no way to tell your edits apart from changes other people published since, so automatic merging is off to protect their work.</p>
      <p className="theme-text-muted text-sm">Start again from the latest published article, or tick only the fields you edited yourself to copy them onto the latest version. Fields you leave unticked keep their latest published value.</p>
    </section>
    <div className="flex flex-wrap gap-2">
      <DiscardSavedDraft onDiscardSavedDraft={onDiscardSavedDraft} busy={busy} />
    </div>
    <section aria-label="Fields that differ from the latest version" className="min-w-0 space-y-4">
      <h3 className="theme-text-primary font-semibold">Fields that differ from the latest version</h3>
      {merge.conflicts.length === 0
        ? <p className="theme-text-muted text-sm">Your saved draft matches the latest published article.</p>
        : merge.conflicts.map((conflict) => <RecoveryField key={conflict.path} conflict={conflict} selected={choices[conflict.path] === "mine"} busy={busy} onChoose={onChoose} />)}
    </section>
    {onApplySelectedFields && <div className="flex flex-wrap items-center gap-3">
      <Button type="button" className="h-auto min-h-11 max-w-full whitespace-normal" disabled={busy || selected === 0} onClick={onApplySelectedFields}>
        Apply selected fields onto latest
      </Button>
      <p role="status" className="theme-text-muted text-sm">{selected === 0 ? "No fields selected." : `${selected === 1 ? "1 field" : `${selected} fields`} selected.`}</p>
    </div>}
  </div>;
}

export function ArticleMergeReview(props: ArticleMergeReviewProps) {
  const { merge, choices, onChoose, onDiscardSavedDraft, busy } = props;
  if (merge.baseUnknown) return <BaseUnavailable {...props} />;
  const mine = articleFields(merge.mine), theirs = articleFields(merge.theirs);
  return <div className="min-w-0 space-y-6">
    <MergeConflictChoices conflicts={merge.conflicts} choices={choices} onChoose={onChoose} label={mergePlaceWords} format={displayValue} />
    <section aria-label="Your changes, kept" className="min-w-0 space-y-3">
      <h3 className="theme-text-primary font-semibold">You changed, kept in the merged draft</h3>
      {mine.length === 0
        ? <p className="theme-text-muted text-sm">None apart from the fields above.</p>
        : <ArticleChangeDiff changes={mine} />}
    </section>
    <section aria-label="Someone else's changes, kept" className="min-w-0 space-y-3">
      <h3 className="theme-text-primary font-semibold">Someone else changed, kept in the merged draft</h3>
      {theirs.length === 0
        ? <p className="theme-text-muted text-sm">None apart from the fields above.</p>
        : <ArticleChangeDiff changes={theirs} />}
    </section>
    {onDiscardSavedDraft && <div className="flex flex-wrap gap-2">
      <DiscardSavedDraft onDiscardSavedDraft={onDiscardSavedDraft} busy={busy} />
    </div>}
  </div>;
}
