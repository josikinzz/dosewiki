"use client";

import { useEffect, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EditorCheckbox, EditorField, EditorPanel, EditorSelect, EditorStatusPill, LoadErrorState, Notice, type NoticeMessage } from "@/features/dev/components";
import type { GlossaryRendering } from "@lib/translation/glossaryConflicts";
import { narrativeSegmentHref } from "@server/translation/reviewInboxTypes";
import { languageLabel } from "../glossary/glossaryModel";
import { glossaryConflictsOf } from "../glossary/reviewInboxModel";
import { TranslationRequestError } from "../glossary/TranslationHistory";
import { RowSkeletons } from "../glossary/workbenchParts";
import { acceptSuggestion, declineSuggestion, fetchQueue, KIND_LABEL, type QueueResponse, type QueueSuggestion } from "./proofreadingModel";
import { SuggestionDiff } from "./SuggestionDiff";

type QueueRequest = { locale: string; offset: number; notice?: NoticeMessage };

export function SuggestionQueue({ locales, onDecided }: { locales: readonly string[]; onDecided?: () => void }) {
  const id = useId();
  const [request, setRequest] = useState<QueueRequest>({ locale: locales[0] ?? "", offset: 0 });
  const [result, setResult] = useState<{
    request: QueueRequest;
    data?: QueueResponse;
    error?: string;
  } | null>(null);
  const { locale, offset, notice } = request;
  const data = result?.request === request ? result.data : undefined;
  const error = result?.request === request ? result.error : undefined;

  useEffect(() => {
    let current = true;
    void fetchQueue(locale, offset).then((queue) => {
      if (!current) return;
      if (queue.locale !== locale || queue.offset !== offset || !queue.pages.every((page) =>
        page.suggestions.every((item) => item.locale === locale && item.kind === page.kind && item.slug === page.slug)
      )) throw new Error("The suggestions did not match the requested language and page.");
      setResult({ request, data: queue });
    }).catch((cause) => {
      if (current) setResult({ request, error: cause instanceof Error ? cause.message : "Unable to load suggestions." });
    });
    return () => { current = false; };
  }, [request, locale, offset]);

  const load = (nextLocale: string, nextOffset: number) => {
    setRequest({ locale: nextLocale, offset: nextOffset });
  };

  const refresh = (message: string, tone: "success" | "warning") => {
    setRequest((current) => current === request ? { ...current, notice: { tone, message } } : current);
    if (tone === "success") onDecided?.();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <EditorField label="Language" htmlFor={`${id}-locale`} className="w-full max-w-xs">
          <EditorSelect id={`${id}-locale`} selectSize="sm" value={locale} onChange={(event) => load(event.target.value, 0)} options={locales.map((code) => ({ value: code, label: languageLabel(code) }))} />
        </EditorField>
        {data ? <p className="theme-text-muted text-sm tabular-nums">{data.totalSuggestions} waiting on {data.totalPages} {data.totalPages === 1 ? "page" : "pages"}</p> : null}
      </div>
      {notice ? <Notice tone={notice.tone} message={notice.message} /> : null}
      {error ? <LoadErrorState message={error} what="suggestions" onRetry={() => load(locale, offset)} /> : null}
      {!error && !data ? <RowSkeletons rows={3} label="suggestions" /> : null}
      {data && data.totalPages === 0 ? <p className="theme-text-muted text-sm">No suggestions are waiting for {languageLabel(locale)}.</p> : null}
      {data?.pages.map((page) => (
        <section key={`${page.kind}:${page.slug}`} className="space-y-3" aria-label={`${KIND_LABEL[page.kind]} ${page.slug}`}>
          <h3 className="theme-text-secondary text-sm font-semibold">
            {KIND_LABEL[page.kind]} <span className="theme-text-primary">{page.slug}</span>
            <span className="theme-text-faint font-normal"> · {page.suggestions.length} waiting</span>
          </h3>
          {page.suggestions.map((suggestion) => (
            <SuggestionCard key={suggestion.id} locale={data.locale} suggestion={suggestion} onDecided={(message) => refresh(message, "success")} onStale={(message) => refresh(message, "warning")} />
          ))}
        </section>
      ))}
      {data && (data.totalPages > 20 || data.offset > 0) ? (
        <nav className="flex gap-2" aria-label="Suggestion pages">
          <Button variant="outline" size="sm" disabled={data.offset === 0} onClick={() => load(locale, Math.max(0, data.offset - 20))}>Previous pages</Button>
          <Button variant="outline" size="sm" disabled={data.offset + 20 >= data.totalPages} onClick={() => load(locale, data.offset + 20)}>Next pages</Button>
        </nav>
      ) : null}
    </div>
  );
}

function SuggestionCard({ locale, suggestion, onDecided, onStale }: { locale: string; suggestion: QueueSuggestion; onDecided: (message: string) => void; onStale: (message: string) => void }) {
  const id = useId();
  const [mode, setMode] = useState<"view" | "edit" | "decline">("view");
  const [edited, setEdited] = useState(suggestion.proposal);
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<GlossaryRendering[] | null>(null);
  const current = suggestion.current;
  const shown = current?.shown ?? null;
  const needsConfirm = suggestion.changed && current !== null;

  const accept = async (glossaryExceptions: string[] = []) => {
    setBusy(true);
    setError(null);
    try {
      const target = mode === "edit" ? edited : undefined;
      await acceptSuggestion({ locale, id: suggestion.id, ...(target ? { target } : {}), ...(needsConfirm && confirmed ? { confirmedVersion: current!.version } : {}), ...(glossaryExceptions.length ? { glossaryExceptions } : {}) });
      onDecided(mode === "edit" ? "Accepted with your edits. Readers see it after the page refreshes." : "Accepted. Readers see it after the page refreshes.");
    } catch (cause) {
      const glossary = glossaryConflictsOf(cause);
      if (glossary) setConflicts(glossary);
      else if (cause instanceof TranslationRequestError && cause.code === "SUGGESTION_STALE") onStale(cause.message);
      setError(cause instanceof Error ? cause.message : "Unable to accept.");
    } finally {
      setBusy(false);
    }
  };

  const decline = async () => {
    setBusy(true);
    setError(null);
    try {
      await declineSuggestion(locale, suggestion.id, reason);
      onDecided("Declined. The proofreader sees your reason.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to decline.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <EditorPanel className="space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="theme-text-muted text-xs">{suggestion.field}</span>
        <span className="theme-text-faint text-xs">· from {suggestion.proposer}</span>
        {suggestion.flags.safety ? <EditorStatusPill tone="warning" inline>Dosage, interaction or legality</EditorStatusPill> : null}
        {suggestion.flags.numbersChanged ? <EditorStatusPill tone="danger" inline>Changes a number or unit</EditorStatusPill> : null}
        {suggestion.changed ? <EditorStatusPill tone="caution" inline>Changed since suggested</EditorStatusPill> : null}
        <a className="theme-text-muted text-xs underline decoration-dotted underline-offset-2" href={narrativeSegmentHref(locale, suggestion.slug, suggestion.sourceId, suggestion.kind)}>Open in Articles</a>
      </div>
      <dl className="grid gap-3 text-sm md:grid-cols-2">
        <div className="min-w-0 space-y-1">
          <dt className="type-meta-label theme-text-muted">English{suggestion.changed && current && current.source !== suggestion.source ? " now" : ""}</dt>
          <dd lang="en" className="theme-text-primary whitespace-pre-wrap break-words">{current?.source ?? suggestion.source}</dd>
          {current && current.source !== suggestion.source ? (
            <dd className="theme-text-faint whitespace-pre-wrap break-words text-xs"><span>When suggested: </span><span lang="en">{suggestion.source}</span></dd>
          ) : null}
        </div>
        <div className="min-w-0 space-y-1">
          <dt className="type-meta-label theme-text-muted">Readers see now</dt>
          <dd>{shown ? <span lang={locale} dir="auto" className="theme-text-primary whitespace-pre-wrap break-words">{shown}</span> : <span className="theme-text-faint">English (not translated yet)</span>}</dd>
        </div>
        <div className="min-w-0 space-y-1 md:col-span-2">
          <dt className="type-meta-label theme-text-muted">Suggestion, compared with what readers see</dt>
          <dd className="rounded-control bg-[var(--editor-panel-bg-subtle)] px-3 py-2"><SuggestionDiff before={shown} after={suggestion.proposal} locale={locale} /></dd>
        </div>
        {suggestion.note ? (
          <div className="min-w-0 space-y-1 md:col-span-2">
            <dt className="type-meta-label theme-text-muted">Proofreader's note</dt>
            <dd className="theme-text-secondary whitespace-pre-wrap break-words">{suggestion.note}</dd>
          </div>
        ) : null}
        {suggestion.flags.stripped.length ? (
          <div className="min-w-0 space-y-1 md:col-span-2">
            <dt className="type-meta-label theme-text-muted">Markup removed before saving</dt>
            <dd className="theme-text-faint break-words text-xs">{suggestion.flags.stripped.join(", ")}</dd>
          </div>
        ) : null}
      </dl>
      {current === null ? <Notice tone="warning" placement="inline" message="This paragraph is no longer on the page. Decline the suggestion." /> : null}
      {needsConfirm ? (
        <EditorCheckbox label="I checked the new English and the current wording, and the suggestion still fits" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
      ) : null}
      {mode === "edit" ? (
        <EditorField label="Wording to approve" htmlFor={`${id}-edit`}>
          <Textarea id={`${id}-edit`} lang={locale} dir="auto" value={edited} onChange={(event) => setEdited(event.target.value)} rows={Math.min(12, Math.max(3, Math.ceil(edited.length / 80)))} />
        </EditorField>
      ) : null}
      {mode === "decline" ? (
        <EditorField label="Reason the proofreader will see" htmlFor={`${id}-reason`} description="3 to 300 characters.">
          <Input id={`${id}-reason`} inputSize="sm" value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} />
        </EditorField>
      ) : null}
      {error ? <Notice tone="danger" placement="inline" message={error} /> : null}
      {conflicts ? (
        <div className="theme-text-secondary space-y-2 text-sm">
          <p>This wording leaves out {conflicts.map(({ term, target }) => `${term} (${target})`).join(", ")} from the glossary.</p>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void accept(conflicts.map(({ term }) => term))}>Fine here, accept anyway</Button>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {mode === "decline" ? (
          <>
            <Button type="button" variant="destructive" size="sm" disabled={busy || reason.trim().length < 3} onClick={() => void decline()}>Decline</Button>
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setMode("view")}>Back</Button>
          </>
        ) : (
          <>
            <Button type="button" variant="accent" size="sm" disabled={busy || current === null || (needsConfirm && !confirmed) || (mode === "edit" && !edited.trim())} onClick={() => void accept()}>
              {mode === "edit" ? "Accept my edit" : "Accept as is"}
            </Button>
            {mode === "edit" ? (
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setMode("view")}>Back</Button>
            ) : (
              <Button type="button" variant="outline" size="sm" disabled={busy || current === null} onClick={() => setMode("edit")}>Edit, then accept</Button>
            )}
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setMode("decline")}>Decline</Button>
          </>
        )}
      </div>
      <p className="theme-text-faint text-xs">Accepting approves the paragraph as your own approval would, and publishes it to readers.</p>
    </EditorPanel>
  );
}
