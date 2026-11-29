"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EditorField, EditorPanel, EditorSelect, EditorStatusPill, LoadErrorState, Notice, type NoticeMessage } from "@/features/dev/components";
import type { TranslationRecordKind } from "@lib/translation/liveTranslation";
import { ArticlePicker, PAGE_KINDS } from "../glossary/NarrativeReview";
import { languageLabel } from "../glossary/glossaryModel";
import { createSuggestion, fetchProofreadPage, withdrawSuggestion, type ProofreadPage, type ProofreadRow } from "./proofreadingModel";

const limitOf = (source: string) => Math.min(30000, source.length * 2 + 80);

export function SuggestPanel({ locales, onChanged }: { locales: readonly string[]; onChanged: () => void }) {
  const id = useId();
  const [locale, setLocale] = useState(locales[0] ?? "");
  const [kind, setKind] = useState<TranslationRecordKind>("article");
  const [slug, setSlug] = useState("");
  const [page, setPage] = useState<ProofreadPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  const open = async (nextSlug = slug, nextLocale = locale, nextKind = kind) => {
    if (!nextSlug.trim()) return;
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      setPage(await fetchProofreadPage(nextLocale, nextKind, nextSlug.trim()));
      setEditing(null);
    } catch (cause) {
      setPage(null);
      setError(cause instanceof Error ? cause.message : "Unable to open that page.");
    } finally {
      setLoading(false);
    }
  };

  const withdraw = async (row: ProofreadRow) => {
    if (!page) return;
    const pending = page.mine[row.id];
    if (!pending) return;
    try {
      await withdrawSuggestion(page.locale, pending);
      setNotice({ tone: "success", message: "Withdrawn." });
      onChanged();
      await open(page.slug, page.locale, page.kind);
    } catch (cause) {
      setNotice({ tone: "danger", message: cause instanceof Error ? cause.message : "Unable to withdraw." });
    }
  };

  return (
    <div className="space-y-4">
      <EditorPanel className="space-y-3 p-4 sm:p-5">
        <p className="theme-text-muted max-w-[65ch] text-sm">
          Open any translated page in your language and suggest a better wording for a paragraph. Nothing you suggest reaches readers until a translator of the language accepts it.
        </p>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,14rem)_minmax(0,1fr)] sm:items-end">
          <EditorField label="Language" htmlFor={`${id}-locale`}>
            <EditorSelect id={`${id}-locale`} selectSize="sm" value={locale} onChange={(event) => { setLocale(event.target.value); setPage(null); }} options={locales.map((code) => ({ value: code, label: languageLabel(code) }))} />
          </EditorField>
          <EditorField label="Kind of page" htmlFor={`${id}-kind`}>
            <EditorSelect id={`${id}-kind`} selectSize="sm" value={kind} onChange={(event) => { setKind(event.target.value as TranslationRecordKind); setPage(null); }} options={PAGE_KINDS.map((entry) => ({ value: entry.value, label: entry.label }))} />
          </EditorField>
          <ArticlePicker locale={locale} kind={kind} disabled={loading} onChoose={(chosen) => { setSlug(chosen); void open(chosen); }} />
        </div>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void open(); }}>
          <EditorField label="Or the English slug" htmlFor={`${id}-slug`} className="min-w-0 flex-1">
            <Input id={`${id}-slug`} inputSize="sm" value={slug} onChange={(event) => setSlug(event.target.value)} placeholder="for example lsd" autoComplete="off" />
          </EditorField>
          <Button type="submit" variant="outline" size="sm" disabled={loading || !slug.trim()}>{loading ? "Opening" : "Open page"}</Button>
        </form>
      </EditorPanel>

      {error ? <LoadErrorState message={error} what="this page" onRetry={() => void open()} busy={loading} /> : null}
      {notice ? <Notice tone={notice.tone} message={notice.message} dismiss={() => setNotice(null)} /> : null}

      {page ? (
        <ol className="space-y-3" aria-label={`Paragraphs on ${page.slug}`}>
          {page.rows.map((row) => (
            <li key={row.id}>
              <EditorPanel className="space-y-3 p-4 sm:p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="theme-text-muted text-xs">{row.field}</span>
                  {row.safety ? <EditorStatusPill tone="warning" inline>Dosage, interaction or legality</EditorStatusPill> : null}
                  {row.status === "approved" ? <EditorStatusPill tone="success" inline>Reviewed by a translator</EditorStatusPill> : null}
                  {page.mine[row.id] ? <EditorStatusPill tone="info" inline>Your suggestion is waiting</EditorStatusPill> : null}
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="min-w-0 space-y-1">
                    <p className="type-meta-label theme-text-muted">English</p>
                    <p lang="en" className="theme-text-primary whitespace-pre-wrap break-words">{row.source}</p>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="type-meta-label theme-text-muted">Readers see</p>
                    {row.shown ? <p lang={page.locale} dir="auto" className="theme-text-primary whitespace-pre-wrap break-words">{row.shown}</p> : <p className="theme-text-faint">English (not translated yet)</p>}
                  </div>
                </div>
                {editing === row.id ? (
                  <SuggestForm page={page} row={row} onCancel={() => setEditing(null)} onSaved={async () => { setNotice({ tone: "success", message: "Suggestion sent. A translator of this language will review it." }); onChanged(); await open(page.slug, page.locale, page.kind); }} />
                ) : page.mine[row.id] ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => void withdraw(row)}>Withdraw my suggestion</Button>
                ) : (
                  <Button type="button" variant="outline" size="sm" onClick={() => setEditing(row.id)}>Suggest a correction</Button>
                )}
              </EditorPanel>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

function SuggestForm({ page, row, onCancel, onSaved }: { page: ProofreadPage; row: ProofreadRow; onCancel: () => void; onSaved: () => Promise<void> }) {
  const id = useId();
  const [proposal, setProposal] = useState(row.shown ?? "");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const limit = limitOf(row.source);
  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      await createSuggestion({ locale: page.locale, kind: page.kind, slug: page.slug, id: row.id, sourceVersion: page.sourceVersion, proposal, note });
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to send the suggestion.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <EditorField label="Your wording" htmlFor={`${id}-proposal`} counter={`${proposal.length} / ${limit}`} error={proposal.length > limit ? "Too long for this paragraph." : undefined}>
        <Textarea id={`${id}-proposal`} lang={page.locale} dir="auto" value={proposal} onChange={(event) => setProposal(event.target.value)} rows={Math.min(12, Math.max(3, Math.ceil(proposal.length / 80)))} />
      </EditorField>
      <EditorField
        label={row.safety ? "Note for the translator (required if you change a number or unit)" : "Note for the translator (optional)"}
        htmlFor={`${id}-note`}
        description="Why this is better, or a source. Up to 500 characters."
      >
        <Input id={`${id}-note`} inputSize="sm" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
      </EditorField>
      {error ? <Notice tone="danger" placement="inline" message={error} /> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="accent" size="sm" disabled={saving || !proposal.trim() || proposal.length > limit}>{saving ? "Sending" : "Send suggestion"}</Button>
        <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={onCancel}>Cancel</Button>
      </div>
      <p className="theme-text-faint text-xs">Links, citation markers, numbers and formatting must match the English. Markup the paragraph does not use is removed.</p>
    </form>
  );
}
