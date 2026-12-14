"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EditorField } from "@/features/dev/components";
import type { ProofreadRow } from "./proofreadingModel";

export type Wording = { proposal: string; note: string };

export function SuggestForm({ locale, row, draft, disabled, sending, onMount, onChange, onCancel, onSend }: {
  locale: string;
  row: ProofreadRow;
  draft?: Wording;
  disabled: boolean;
  sending: boolean;
  onMount: (input: HTMLTextAreaElement | null) => void;
  onChange: (wording?: Wording) => void;
  onCancel: () => void;
  onSend: (wording: Wording) => void;
}) {
  const original = row.shown ?? "";
  const { proposal, note } = draft ?? { proposal: original, note: "" };
  const limit = Math.min(30000, row.source.length * 2 + 80);
  const normalized = proposal.normalize("NFC").replace(/[ \t]{2,}/g, " ").trim();
  const unchanged = proposal === original || normalized === original.trim();
  const canSend = !disabled && !unchanged && normalized.length > 0 && proposal.length <= limit;

  function change(next: Wording) {
    onChange(next.proposal === original && !next.note ? undefined : next);
  }

  return (
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      if (canSend) onSend({ proposal, note });
    }}>
      <EditorField label="Your wording" counter={`${proposal.length} / ${limit}`}
        description={unchanged || !normalized ? "Change the wording before sending a suggestion." : undefined}
        error={proposal.length > limit ? "Too long for this paragraph." : undefined}>
        {(control) => (
          <Textarea {...control} ref={onMount} disabled={disabled} lang={locale} dir="auto" value={proposal}
            onChange={(event) => change({ proposal: event.target.value, note })}
            rows={Math.min(12, Math.max(3, Math.ceil(proposal.length / 80)))} />
        )}
      </EditorField>
      <EditorField
        label={row.safety ? "Note for the translator (required if you change a number or unit)" : "Note for the translator (optional)"}
        description="Why this is better, or a source. Up to 500 characters."
      >
        {(control) => <Input {...control} inputSize="sm" disabled={disabled} value={note} maxLength={500} onChange={(event) => change({ proposal, note: event.target.value })} />}
      </EditorField>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="accent" size="sm" disabled={!canSend}>{sending ? "Sending" : "Send suggestion"}</Button>
        <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={onCancel}>Cancel</Button>
        {draft ? <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => { onChange(); onCancel(); }}>Discard draft</Button> : null}
      </div>
      <p className="theme-text-faint text-xs">Links, citation markers, numbers and formatting must match the English. Markup the paragraph does not use is removed.</p>
    </form>
  );
}
