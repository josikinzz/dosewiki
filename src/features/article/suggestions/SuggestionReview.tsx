"use client";

import { useRef, useState, type FormEvent } from "react";
import { diffWordsWithSpace } from "diff";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Icon } from "@/components/common/Icon";
import { useT } from "@/i18n/client";
import { ARTICLE_SECTION_LABELS } from "../articleSections";
import { changeExcerpt, suggestionDetails, type SuggestedChange, type SuggestionSource } from "./suggestion";
import styles from "./ReaderSession.module.css";

function Comparison({ change }: { change: SuggestedChange }) {
  const { before, after } = changeExcerpt(change);
  const parts = diffWordsWithSpace(before, after, { maxEditLength: 500 });
  return <p className={styles.diff} dir="auto">
    {parts ? parts.map((part, index) => part.added
      ? <ins key={index}>{part.value}</ins>
      : part.removed ? <del key={index}>{part.value}</del> : part.value)
      : <><del>{before}</del>{" "}<ins>{after}</ins></>}
  </p>;
}

interface ReviewProps {
  panel: "review" | "discard" | "sent";
  source: SuggestionSource;
  changes: SuggestedChange[];
  note: string;
  url: string;
  setNote: (text: string) => void;
  setUrl: (text: string) => void;
  sending: boolean;
  setSending: (value: boolean) => void;
  onReturnFocus: () => void;
  onClose: () => void;
  onDiscard: () => void;
  onSent: () => void;
  onEdit: (change: SuggestedChange) => void;
}

export function SuggestionReview({
  panel, source, changes, note, url, setNote, setUrl, onClose, onSent, onEdit, onDiscard,
  onReturnFocus, sending, setSending,
}: ReviewProps) {
  const t = useT();
  const [error, setError] = useState("");
  const pending = useRef(false);
  const { excess } = suggestionDetails(source, changes, note);
  const discard = panel === "discard";
  const sent = panel === "sent";
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending || pending.current || !changes.length || excess > 0) return;
    const body = JSON.stringify({
      substance_slug: source.slug, source_url: url,
      website: new FormData(event.currentTarget).get("website"),
      edit: {
        locale: source.locale, revision: source.revision, note,
        changes: changes.map(({ path, next }) => ({ path, next })),
      },
    });
    if (new TextEncoder().encode(body).length > 32 * 1024) {
      setError(t("This submission is too long. Send fewer changes together."));
      return;
    }
    pending.current = true;
    setSending(true);
    setError("");
    try {
      const response = await fetch("/api/article-feedback", {
        method: "POST", headers: { "Content-Type": "application/json" }, body,
      });
      const receipt = await response.json().catch(() => null);
      if (response.status === 202 && receipt?.ok === true && receipt.status === "received" && receipt.id) {
        onSent();
      } else if (response.status === 409) {
        setError(t("The article changed. Copy your edits and reload to compare the new wording."));
      } else if (response.status === 429) {
        setError(t("Too many submissions. Wait a minute and try again."));
      } else {
        setError(t(receipt?.errors?.[0] ?? "Submission could not be confirmed. Your edits are still here."));
      }
    } catch {
      setError(t("Submission could not be confirmed. Your edits are still here."));
    } finally {
      pending.current = false;
      setSending(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !sending) onClose(); }}>
      <DialogContent className="max-w-xl gap-0 overflow-hidden rounded-panel p-0" showClose={!sending}
        onCloseAutoFocus={(event) => {
          if (sent) return;
          event.preventDefault();
          onReturnFocus();
        }}>
        <div className="min-w-0 space-y-2 px-5 pt-5 pb-4 pe-12">
          <p className="theme-accent-heading flex items-center gap-2 text-sm font-medium wrap-anywhere">
            <Icon icon={sent ? "lucide:check" : "lucide:pencil-line"} size={16} />
            {source.title}
          </p>
          <DialogTitle>{sent ? t("Edits submitted") : discard ? t("Discard your edits?") : t("Review your edits")}</DialogTitle>
          <DialogDescription>
            {sent ? t("Thanks! Your suggestion is in the private editor queue. The published article is unchanged.")
              : discard ? t("Your changes haven’t been submitted. Leaving will delete this draft.")
              : t("Your suggestion goes to the editors for review. Nothing is published automatically.")}
          </DialogDescription>
        </div>
        {sent || discard ? (
          <div className="flex flex-wrap justify-end gap-2 p-5 pt-1">
            <Button type="button" variant={sent ? "accent" : "outline"} onClick={onClose}>
              {sent ? t("Back to article") : t("Keep editing")}
            </Button>
            {discard && <Button type="button" variant="destructive" onClick={onDiscard}>{t("Discard edits")}</Button>}
          </div>
        ) : (
          <form className="flex min-h-0 min-w-0 flex-col" onSubmit={submit}>
            <div className="min-h-0 space-y-4 overflow-y-auto border-y border-dose-border px-5 py-4">
              {changes.map((change) => (
                <div key={change.path} className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold wrap-anywhere">
                      {t(ARTICLE_SECTION_LABELS[change.section])}
                      {ARTICLE_SECTION_LABELS[change.section] !== change.label && ` · ${t(change.label)}`}
                    </h3>
                    <Button type="button" variant="ghost" size="sm" disabled={sending} onClick={() => { onClose(); onEdit(change); }}>
                      <Icon icon="lucide:pencil-line" size={14} />{t("Edit")}
                    </Button>
                  </div>
                  <Comparison change={change} />
                </div>
              ))}
              <label className="theme-text-secondary block space-y-1.5 text-sm">
                <span>{t("Why this change? (optional)")}</span>
                <Textarea textareaSize="sm" value={note} maxLength={500} disabled={sending} onChange={(event) => setNote(event.target.value)} />
              </label>
              <label className="theme-text-secondary block space-y-1.5 text-sm">
                <span>{t("Source link (optional)")}</span>
                <Input type="url" pattern="https?://.+" placeholder="https://…" value={url} maxLength={2000} disabled={sending}
                  onChange={(event) => setUrl(event.target.value)} />
              </label>
              <input name="website" autoComplete="off" tabIndex={-1} aria-hidden="true" className="sr-only" />
            </div>
            <div className="space-y-3 px-4 py-4">
              {(error || excess > 0) && <p role="alert" className="theme-danger-text text-sm">
                {excess > 0 ? t("Shorten the submission by {{count}} characters or send fewer edits.", { count: excess }) : error}
              </p>}
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="ghost" disabled={sending} onClick={onClose}>{t("Back")}</Button>
                <Button type="submit" variant="accent" disabled={sending || excess > 0} aria-busy={sending}>
                  <Icon icon={sending ? "lucide:loader-circle" : "lucide:send"} size={16} />
                  {sending ? t("Sending") : t("Submit edits")}
                </Button>
              </div>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
