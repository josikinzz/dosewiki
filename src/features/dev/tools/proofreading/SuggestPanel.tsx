"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { EditorPanel, EditorStatusPill, LoadErrorState, Notice, useUnsavedWork, type NoticeMessage } from "@/features/dev/components";
import { readableFieldLabel } from "../glossary/fieldLabels";
import { languageLabel } from "../glossary/glossaryModel";
import { TranslationRequestError } from "../glossary/TranslationHistory";
import { RowSkeletons } from "../glossary/workbenchParts";
import { PagePicker, type PageSelection } from "./PagePicker";
import { createSuggestion, fetchProofreadPage, withdrawSuggestion, KIND_LABEL, type ProofreadPage, type ProofreadRow } from "./proofreadingModel";
import { SuggestForm, type Wording } from "./SuggestForm";

type Draft = Wording & PageSelection & { sourceVersion: string; field: string };
const draftKey = (page: ProofreadPage, row: ProofreadRow) =>
  JSON.stringify([page.locale, page.kind, page.slug, page.sourceVersion, row.id]);

export function SuggestPanel({ active, locales, onChanged }: {
  active: boolean;
  locales: readonly string[];
  onChanged: () => void;
}) {
  const [selection, setSelection] = useState<PageSelection>({ locale: locales[0], kind: "article", slug: "" });
  const [page, setPage] = useState<ProofreadPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<(NoticeMessage & { rowId: string }) | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [drafts, setDrafts] = useState(new Map<string, Draft>());
  const [saving, setSaving] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const returnFocus = useRef<string | null>(null);
  const focusEditor = useRef(false);
  const busy = saving !== null || loading;

  useUnsavedWork({
    id: "proofreading",
    label: `${drafts.size} unsent proofreading ${drafts.size === 1 ? "draft" : "drafts"}`,
    dirty: drafts.size > 0,
    kind: "discard-only",
    because: "Return to Suggest to finish your wording and notes. Leaving clears them.",
    discard: () => setDrafts(new Map()),
  });

  const assigned = locales.includes(selection.locale);
  const firstLocale = locales[0];
  useEffect(() => {
    if (!assigned) {
      setSelection({ locale: firstLocale, kind: selection.kind, slug: "" });
      setEditing(null);
      setNotice(null);
      setError(null);
      setPage(null);
      return;
    }
    if (!active || !selection.slug) {
      setPage(null);
      setLoading(false);
      return;
    }
    let current = true;
    const { locale, kind, slug } = selection;
    setLoading(true);
    setError(null);
    void fetchProofreadPage(locale, kind, slug).then((result) => {
      if (!current) return;
      if (result.locale !== locale || result.kind !== kind || result.slug.toLowerCase() !== slug.toLowerCase() ||
          !result.sourceVersion || !Array.isArray(result.rows) || !result.mine) {
        throw new Error("The response did not match the requested page and language.");
      }
      setPage(result);
    }).catch((cause) => {
      if (current) setError(cause instanceof Error ? cause.message : "Unable to open that page.");
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [active, assigned, firstLocale, selection]);

  function open(next: PageSelection) {
    setPage(null);
    setEditing(null);
    setNotice(null);
    setError(null);
    setSelection(next);
  }

  function refresh() {
    setLoading(true);
    setSelection((selected) => ({ ...selected }));
  }

  function updateDraft(key: string, draft?: Draft) {
    setDrafts((previous) => {
      const next = new Map(previous);
      if (draft) next.set(key, draft);
      else next.delete(key);
      return next;
    });
  }

  async function save(row: ProofreadRow, wording?: Wording) {
    if (!page || busy || error) return;
    const { locale, kind, slug, sourceVersion } = page;
    setSaving(row.id);
    setNotice(null);
    try {
      if (wording) {
        await createSuggestion({ locale, kind, slug, id: row.id, sourceVersion, ...wording });
        updateDraft(draftKey(page, row));
        setEditing(null);
      } else {
        await withdrawSuggestion(locale, page.mine[row.id]);
      }
      setNotice({ rowId: row.id, tone: "success", message: wording
        ? "Suggestion sent. Follow its review in My suggestions."
        : "Suggestion withdrawn. You can check its status in My suggestions." });
      onChanged();
      refresh();
    } catch (cause) {
      if (cause instanceof TranslationRequestError && cause.code === "SUGGESTION_SOURCE_CHANGED") refresh();
      setNotice({ rowId: row.id, tone: "danger", message: cause instanceof Error ? cause.message : "Unable to update your suggestion." });
    } finally {
      setSaving(null);
    }
  }

  if (!active || !assigned) return null;
  const otherDrafts = [...drafts].filter(([key]) =>
    !page?.rows.some((row) => !page.mine[row.id] && key === draftKey(page, row))
  );
  const feedback = notice ? <Notice placement="inline" tone={notice.tone} message={notice.message} dismiss={() => setNotice(null)} autoClearMs={null} /> : null;

  return (
    <div className="space-y-4">
      <PagePicker locales={locales} selection={selection} disabled={saving !== null} onSelect={open} />
      {otherDrafts.map(([key, draft]) => {
        const here = draft.locale === page?.locale && draft.kind === page.kind && draft.slug === page.slug;
        const outdated = here && draft.sourceVersion !== page.sourceVersion;
        return (
          <details key={key} className="theme-text-secondary space-y-2 break-words text-sm">
            <summary className="theme-focus-ring cursor-pointer [@media(pointer:coarse)]:min-h-11">
              {outdated ? "Page changed. View earlier draft" : "Unsent draft"} · {languageLabel(draft.locale)} · {KIND_LABEL[draft.kind]} {draft.slug} · {draft.field}
            </summary>
            {outdated ? <p>Check the new English before copying any of this wording into a new suggestion.</p> : null}
            <p lang={draft.locale} dir="auto" className="whitespace-pre-wrap break-words">{draft.proposal}</p>
            {draft.note ? <p className="break-words">Note for the translator: {draft.note}</p> : null}
            {!here && locales.includes(draft.locale) ? <Button variant="outline" size="sm" disabled={busy} onClick={() => open({ locale: draft.locale, kind: draft.kind, slug: draft.slug })}>Return to page</Button> : null}
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => updateDraft(key)}>Discard draft</Button>
          </details>
        );
      })}
      {notice && !page?.rows.some((row) => row.id === notice.rowId) ? feedback : null}
      {error ? <LoadErrorState message={error} what={page ? "the latest wording and suggestion status" : "this page"} onRetry={refresh} busy={loading} /> : null}
      {loading && !page ? <RowSkeletons rows={3} label="paragraphs" /> : null}
      {page ? (
        <>
          <h3 className="theme-text-primary break-words text-base font-semibold">{KIND_LABEL[page.kind]} · {page.slug}</h3>
          {page.rows.length === 0 ? <p className="theme-text-muted text-sm">This page has no paragraphs to proofread.</p> : null}
          <ol className="space-y-3" aria-label={`Paragraphs on ${page.slug}`}>
            {page.rows.map((row) => {
              const key = draftKey(page, row);
              const draft = drafts.get(key);
              const field = readableFieldLabel(page.kind, row.field);
              const pending = page.mine[row.id];
              return (
                <li key={key}>
                  <EditorPanel className="space-y-3 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="theme-text-muted text-xs">{field}</span>
                      {row.safety ? <EditorStatusPill tone="warning" inline>Dosage, interaction or legality</EditorStatusPill> : null}
                      {row.status === "approved" ? <EditorStatusPill tone="success" inline>Reviewed by a translator</EditorStatusPill> : null}
                      {pending && !loading && !error ? <EditorStatusPill tone="info" inline>Your suggestion is waiting</EditorStatusPill> : null}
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
                    {notice?.rowId === row.id ? feedback : null}
                    {error || loading ? null : pending ? (
                      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void save(row)}>{saving === row.id ? "Withdrawing" : "Withdraw my suggestion"}</Button>
                    ) : editing === key ? (
                      <SuggestForm
                        locale={page.locale} row={row} draft={draft} disabled={busy} sending={saving === row.id}
                        onMount={(input) => {
                          if (input && focusEditor.current) {
                            input.focus();
                            focusEditor.current = false;
                          }
                        }}
                        onChange={(wording) => updateDraft(key, wording ? {
                          ...wording, field, locale: page.locale, kind: page.kind, slug: page.slug, sourceVersion: page.sourceVersion,
                        } : undefined)}
                        onCancel={() => { returnFocus.current = key; setEditing(null); }}
                        onSend={(wording) => void save(row, wording)}
                      />
                    ) : (
                      <Button type="button" variant="outline" size="sm" disabled={busy}
                        ref={(button) => {
                          if (button && returnFocus.current === key) {
                            button.focus();
                            returnFocus.current = null;
                          }
                        }}
                        onClick={() => { focusEditor.current = true; setEditing(key); }}>
                        {draft ? "Resume draft" : "Suggest a correction"}
                      </Button>
                    )}
                  </EditorPanel>
                </li>
              );
            })}
          </ol>
        </>
      ) : null}
    </div>
  );
}
