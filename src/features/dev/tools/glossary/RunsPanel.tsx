"use client";

import { useId, useState, type ReactNode } from "react";

import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EditorCheckbox, EditorField, EditorSelect } from "@/features/dev/components";
import type { ReapplyScope } from "@/lib/glossary/glossaryApiTypes";

import { count, type GlossaryList } from "./glossaryModel";
import { PendingTermsList } from "./PendingTermsList";
import { TranslationProgress } from "./TranslationProgress";

type RecordKind = Extract<ReapplyScope, { kind: "kind" }>["recordKind"];

const RECORD_KINDS: readonly { value: RecordKind; label: string }[] = [
  { value: "article", label: "Substance articles" },
  { value: "effect", label: "Effects" },
  { value: "report", label: "Trip reports" },
  { value: "library", label: "Library articles" },
  { value: "replication", label: "Replications" },
  { value: "profile", label: "Contributor profiles" },
];

type ReapplyChoice = "record" | "kind" | "all";

function ReapplyControl({ disabled, onReapply }: { disabled: boolean; onReapply: (scope: ReapplyScope, includeLocked: boolean) => void | Promise<void> }) {
  const id = useId();
  const [choice, setChoice] = useState<ReapplyChoice>("record");
  const [includeLocked, setIncludeLocked] = useState(false);
  const [recordKind, setRecordKind] = useState<RecordKind>("article");
  const [slug, setSlug] = useState("");
  const scope: ReapplyScope | null = choice === "all"
    ? { kind: "all" }
    : choice === "kind"
      ? { kind: "kind", recordKind }
      : slug.trim() ? { kind: "record", recordKind, slug: slug.trim() } : null;
  return (
    <fieldset className="space-y-2" aria-describedby={`${id}-hint`}>
      <legend className="theme-text-primary text-sm font-medium">Re-apply translation</legend>
      <p id={`${id}-hint`} className="theme-text-faint text-xs">
        Retranslates every machine paragraph in the chosen scope with the current terms and style guide, even where it is already current. Use it to apply a style-guide change wholesale. Human-approved paragraphs are never sent to the model, and locked pages are left out unless you include them.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <EditorField htmlFor={`${id}-scope`} label="Scope">
          <EditorSelect id={`${id}-scope`} selectSize="sm" value={choice} disabled={disabled}
            options={[{ value: "record", label: "One page" }, { value: "kind", label: "One kind of page" }, { value: "all", label: "Every page" }]}
            onChange={(event) => setChoice(event.target.value as ReapplyChoice)} />
        </EditorField>
        {choice !== "all" ? (
          <EditorField htmlFor={`${id}-kind`} label="Kind of page">
            <EditorSelect id={`${id}-kind`} selectSize="sm" value={recordKind} disabled={disabled}
              options={RECORD_KINDS.map((kind) => ({ value: kind.value, label: kind.label }))}
              onChange={(event) => setRecordKind(event.target.value as RecordKind)} />
          </EditorField>
        ) : null}
        {choice === "record" ? (
          <EditorField htmlFor={`${id}-slug`} label="Page slug">
            <Input id={`${id}-slug`} value={slug} disabled={disabled} placeholder="lsd" onChange={(event) => setSlug(event.target.value)} />
          </EditorField>
        ) : null}
        <EditorCheckbox label="Include locked pages" checked={includeLocked} disabled={disabled} onChange={(event) => setIncludeLocked(event.target.checked)} />
        <Button type="button" variant="outline" size="sm" disabled={disabled || scope === null} onClick={() => { if (scope) void onReapply(scope, includeLocked); }}>
          <Icon icon="lucide:refresh-ccw" size={14} />
          Re-apply
        </Button>
      </div>
    </fieldset>
  );
}

export function RunsPanel({ data, pending, reviewComplete, draftCount, locked, starting, refreshError, onRefresh, onStart, onRetranslate, onRetryExhausted, onReapply, result }: {
  data: GlossaryList;
  pending: readonly string[];
  reviewComplete: boolean;
  draftCount: number;
  locked: boolean;
  starting: boolean;
  refreshError: string | null;
  onRefresh: () => void;
  onStart: () => void;
  onRetranslate: () => void;
  onRetryExhausted: () => void;
  onReapply: (scope: ReapplyScope, includeLocked: boolean) => void | Promise<void>;
  result?: ReactNode;
}) {
  const nothingTranslatedYet = data.segments.total === 0;
  const running = data.jobs.active > 0;
  return (
    <section aria-label="Translation runs" className="space-y-4">
      <TranslationProgress data={data} starting={starting} error={refreshError} onRefresh={onRefresh} onRetryExhausted={onRetryExhausted} retryDisabled={locked} />
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Run actions">
        {reviewComplete ? (
          <Button type="button" variant={nothingTranslatedYet ? "accent" : "outline"} size="sm" disabled={locked || running} onClick={onStart}>
            <Icon icon="lucide:play" size={14} />
            {running ? "Translation running" : nothingTranslatedYet ? "Start main translation" : "Run the main translation again"}
          </Button>
        ) : null}
        {nothingTranslatedYet ? null : (
          <Button
            type="button"
            variant={pending.length > 0 ? "accent" : "outline"}
            size="sm"
            disabled={locked || pending.length === 0 || running}
            aria-label={`Retranslate everything that mentions ${count(pending.length, "term")}`}
            onClick={onRetranslate}
          >
            <Icon icon="lucide:languages" size={14} />
            Retranslate
          </Button>
        )}
      </div>
      {result ? <div aria-live="polite" className="space-y-2 empty:hidden">{result}</div> : null}
      {!reviewComplete && data.rows.length > 0 ? (
        <p className="theme-text-faint text-xs">
          The main translation can start once every term is reviewed: {count(draftCount, "term")} still {draftCount === 1 ? "needs" : "need"} a decision in Terms.
        </p>
      ) : null}
      {nothingTranslatedYet ? (
        <p className="theme-text-faint text-xs">Starting the main translation uses the shared worker pool, capped at 100 simultaneous requests to the translation model.</p>
      ) : null}
      {!nothingTranslatedYet ? <PendingTermsList terms={pending} /> : null}
      {!nothingTranslatedYet ? <ReapplyControl disabled={locked || running} onReapply={onReapply} /> : null}
    </section>
  );
}
