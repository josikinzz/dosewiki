"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { EditorPanel, EditorStatusPill, Notice, type NoticeMessage } from "@/features/dev/components";
import { languageLabel } from "../glossary/glossaryModel";
import { KIND_LABEL, STATUS_LABEL, STATUS_TONE, withdrawSuggestion, type Suggestion } from "./proofreadingModel";
import { SuggestionDiff } from "./SuggestionDiff";

export function MySuggestions({ suggestions, onChanged }: { suggestions: readonly Suggestion[]; onChanged: () => void }) {
  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const withdraw = async (suggestion: Suggestion) => {
    setBusy(suggestion.id);
    try {
      await withdrawSuggestion(suggestion.locale, suggestion.id);
      setNotice({ tone: "success", message: "Withdrawn." });
      onChanged();
    } catch (cause) {
      setNotice({ tone: "danger", message: cause instanceof Error ? cause.message : "Unable to withdraw." });
    } finally {
      setBusy(null);
    }
  };
  if (suggestions.length === 0) return <p className="theme-text-muted text-sm">You have not suggested anything yet. Open a page under Suggest to start.</p>;
  return (
    <div className="space-y-3">
      {notice ? <Notice tone={notice.tone} message={notice.message} dismiss={() => setNotice(null)} /> : null}
      <ol className="space-y-3">
        {suggestions.map((suggestion) => (
          <li key={suggestion.id}>
            <EditorPanel className="space-y-2 p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <EditorStatusPill tone={STATUS_TONE[suggestion.status]} inline>{STATUS_LABEL[suggestion.status]}</EditorStatusPill>
                <span className="theme-text-secondary">{languageLabel(suggestion.locale)}</span>
                <span className="theme-text-muted">· {KIND_LABEL[suggestion.kind]} {suggestion.slug} · {suggestion.field}</span>
                <time className="theme-text-faint" dateTime={new Date(suggestion.createdAt).toISOString()}>· {new Date(suggestion.createdAt).toISOString().slice(0, 10)}</time>
              </div>
              <SuggestionDiff before={suggestion.baseTarget} after={suggestion.proposal} locale={suggestion.locale} className="text-sm" />
              {suggestion.status === "edited" && suggestion.acceptedTarget ? (
                <div className="space-y-1 text-sm">
                  <p className="type-meta-label theme-text-muted">The translator approved</p>
                  <SuggestionDiff before={suggestion.proposal} after={suggestion.acceptedTarget} locale={suggestion.locale} />
                </div>
              ) : null}
              {suggestion.status === "declined" && suggestion.decisionReason ? (
                <p className="theme-text-secondary text-sm"><span className="theme-text-muted">Reason: </span>{suggestion.decisionReason}</p>
              ) : null}
              {suggestion.status === "pending" ? (
                <Button type="button" variant="ghost" size="sm" disabled={busy === suggestion.id} onClick={() => void withdraw(suggestion)}>Withdraw</Button>
              ) : null}
            </EditorPanel>
          </li>
        ))}
      </ol>
    </div>
  );
}
