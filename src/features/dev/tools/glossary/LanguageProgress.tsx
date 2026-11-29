"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/common/Icon";
import { LoadErrorState, EditorTable, EditorTableHead, EditorTableHeading, EditorTableBody, EditorTableRow, EditorTableCell } from "@/features/dev/components";
import type { ProgressCounts, TranslationCoverageResponse as Coverage } from "@lib/translation/translationCoverageTypes";

import { languageLabel } from "./glossaryModel";
import { RowSkeletons, When } from "./workbenchParts";

const KIND_LABELS: Record<string, string> = {
  article: "Substances",
  effect: "Effects",
  report: "Trip reports",
  library: "Library",
  replication: "Replications",
  profile: "Contributor profiles",
};

const SECTION_LABELS: Record<string, string> = { dosage: "dosage", interactions: "interactions", harm_potential: "harm potential", duration: "duration", legality: "legality" };

const share = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "0%");
const number = (value: number) => value.toLocaleString();

function Bar({ counts }: { counts: ProgressCounts["paragraphs"] }) {
  const width = (value: number) => `${counts.total ? (value / counts.total) * 100 : 0}%`;
  return (
    <div aria-hidden className="flex h-2 overflow-hidden rounded-full theme-progress-track">
      <span className="block h-full bg-[var(--theme-accent-strong)]" style={{ width: width(counts.reviewed) }} />
      <span className="block h-full bg-[var(--theme-accent)] opacity-50" style={{ width: width(counts.machine) }} />
    </div>
  );
}

export function LanguageProgress({ locale }: { locale: string }) {
  const [data, setData] = useState<Coverage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const load = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/dev/translation-coverage?locale=${encodeURIComponent(locale)}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to load translation progress.");
      if (!result.progress) throw new Error("This deployment does not report review progress yet.");
      setData(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load translation progress.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, [locale]);
  useEffect(() => {
    void load();
  }, [load]);
  const progress = data?.progress;
  return (
    <section aria-label={`${languageLabel(locale)} review progress`} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="theme-text-secondary max-w-3xl text-sm">How much of {languageLabel(locale)} a person has reviewed, by kind of page, and which pages to proofread next.</p>
        <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={busy} aria-busy={busy || undefined}>
          <Icon icon="lucide:refresh-cw" size={14} className={busy ? "motion-safe:animate-spin" : undefined} />
          {busy ? "Counting" : "Refresh"}
        </Button>
      </div>
      {error ? <LoadErrorState what="review progress" message={error} onRetry={() => void load()} busy={busy} /> : null}
      {!progress ? (busy ? <RowSkeletons rows={3} label="review progress" /> : null) : <>
        <div className="space-y-3 rounded-card border border-[color:var(--editor-panel-border)] bg-[var(--editor-panel-bg-subtle)] p-4">
          <p className="theme-text-primary text-base font-semibold tabular-nums">
            {number(progress.total.pages.reviewed)} of {number(progress.total.pages.total)} pages human-reviewed ({share(progress.total.pages.reviewed, progress.total.pages.total)}) · {number(progress.total.pages.locked)} locked
          </p>
          <Bar counts={progress.total.paragraphs} />
          <p className="theme-text-secondary text-sm tabular-nums">
            Paragraphs on pages: {number(progress.total.paragraphs.total)} in all · {number(progress.total.paragraphs.reviewed)} reviewed · {number(progress.total.paragraphs.machine)} machine-translated · {number(progress.total.paragraphs.english)} still English · {number(progress.total.paragraphs.flagged)} flagged for review
          </p>
        </div>
        <p className="theme-text-faint text-xs">
          Reviewed means a person approved the text and the English has not changed since. Flagged means the text was rejected and shows English, or the English changed after review. Locked pages are left out of automatic retranslation; a locked page still counts as reviewed only when every paragraph is.
          Paragraph counts here are per page: a paragraph that appears on several pages counts once on each. The cost estimate before a model run counts each distinct paragraph once, because a repeated paragraph is translated once, so its number is lower.
          Counted <When at={data!.generatedAt} withTime />; figures can be up to five minutes old.
        </p>
        <EditorTable>
          <EditorTableHead>{["Kind", "Pages reviewed", "Partly reviewed", "Fully machine-translated", "Partly translated", "Still English", "Locked", "Pages flagged", "Paragraphs reviewed", "Paragraphs flagged"].map((label) => <EditorTableHeading key={label}>{label}</EditorTableHeading>)}</EditorTableHead>
          <EditorTableBody>{progress.byKind.map((row) => <EditorTableRow key={row.kind}>
            <EditorTableCell wide>{KIND_LABELS[row.kind] ?? row.kind}<p className="theme-text-faint text-xs tabular-nums">{number(row.pages.total)} pages · {number(row.paragraphs.total)} paragraphs</p></EditorTableCell>
            <EditorTableCell label="Pages reviewed">{number(row.pages.reviewed)}</EditorTableCell>
            <EditorTableCell label="Partly reviewed">{number(row.pages["partly-reviewed"])}</EditorTableCell>
            <EditorTableCell label="Fully machine-translated">{number(row.pages.machine)}</EditorTableCell>
            <EditorTableCell label="Partly translated">{number(row.pages["partly-translated"])}</EditorTableCell>
            <EditorTableCell label="Still English">{number(row.pages.english)}</EditorTableCell>
            <EditorTableCell label="Locked">{number(row.pages.locked)}</EditorTableCell>
            <EditorTableCell label="Pages flagged">{number(row.pages.flagged)}</EditorTableCell>
            <EditorTableCell label="Paragraphs reviewed">{number(row.paragraphs.reviewed)} of {number(row.paragraphs.total)}</EditorTableCell>
            <EditorTableCell label="Paragraphs flagged">{number(row.paragraphs.flagged)}</EditorTableCell>
          </EditorTableRow>)}</EditorTableBody>
        </EditorTable>
        <div className="space-y-2">
          <h3 className="type-meta-label theme-text-muted">Review next · {number(progress.reviewNextTotal)} pages not fully reviewed</h3>
          <p className="theme-text-faint text-xs">{progress.ranking}</p>
          {progress.reviewNext.length === 0 ? <p className="theme-text-secondary text-sm">Every translated page is human-reviewed.</p> : (
            <EditorTable>
              <EditorTableHead><EditorTableHeading>Page</EditorTableHeading><EditorTableHeading>Reviewed</EditorTableHeading><EditorTableHeading>Start with</EditorTableHeading><EditorTableHeading>Flagged</EditorTableHeading></EditorTableHead>
              <EditorTableBody>{progress.reviewNext.map((item) => <EditorTableRow key={`${item.kind}:${item.slug}`}>
                <EditorTableCell wide>
                  {item.reviewHref
                    ? <a className="text-dose-accent-strong theme-accent-underline underline-offset-4 hover:underline" href={item.reviewHref}>{item.slug}</a>
                    : <a className="text-dose-accent-strong theme-accent-underline underline-offset-4 hover:underline" href={item.href} target="_blank" rel="noopener noreferrer">{item.slug || "Homepage"}</a>}
                  <p className="theme-text-faint text-xs">{KIND_LABELS[item.kind] ?? item.kind}{item.priority ? ` · ${item.priority} priority` : ""}{item.reviewHref ? "" : " · opens the English page; review for this kind is not in the workbench yet"}</p>
                </EditorTableCell>
                <EditorTableCell label="Reviewed">{number(item.reviewed)} of {number(item.paragraphs)}</EditorTableCell>
                <EditorTableCell label="Start with">{item.startWith.map((section) => `${SECTION_LABELS[section.section] ?? section.section.replace(/_/g, " ")} (${number(section.unreviewed)})`).join(", ")}</EditorTableCell>
                <EditorTableCell label="Flagged">{number(item.flagged)}</EditorTableCell>
              </EditorTableRow>)}</EditorTableBody>
            </EditorTable>
          )}
          {progress.reviewNext.length < progress.reviewNextTotal ? <p className="theme-text-faint text-xs">Showing the first {number(progress.reviewNext.length)}.</p> : null}
        </div>
      </>}
    </section>
  );
}
