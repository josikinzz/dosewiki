"use client";

import { useEffect, useRef, useState } from "react";

import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TOUCH_ICON } from "@/components/ui/touchTargets";
import { EditorField, EditorSelect, EditorStatusPill, Notice, useConfirm, type EditorStatusPillTone } from "@/features/dev/components";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { RelativeDay } from "@/features/dev/tools/home/homeParts";
import type { ReviewFlag, ReviewFlagSeverity } from "@/schema";
import { CANONICAL_REVIEW_FLAG_LABELS, editorialReviewSchema } from "@/schema/substance/editorial";
import { ARTICLE_SECTION_CATALOG } from "@/schema/substance/sectionCatalog";
import { devPost } from "../devFetch";
import { describeReviewRefusal } from "./reviewDockModel";

export const NOTES_PANEL_ID = "review-notes-panel";

const FLAG_SEVERITY_TONE: Record<ReviewFlagSeverity, EditorStatusPillTone> = {
  major: "danger",
  minor: "caution",
  note: "info",
};

const FLAG_SEVERITY_LABEL: Record<ReviewFlagSeverity, string> = {
  major: "Major",
  minor: "Minor",
  note: "Note",
};

const SEVERITY_OPTIONS = [
  { value: "major", label: "Major" },
  { value: "minor", label: "Minor" },
  { value: "note", label: "Note" },
];

const SECTION_OPTIONS = [
  { value: "", label: "Whole article" },
  ...ARTICLE_SECTION_CATALOG.map(({ id, label }) => ({ value: id, label })),
];

const SECTION_LABELS = new Map(ARTICLE_SECTION_CATALOG.map((section) => [section.id, section.label]));

function labelWordCount(label: string): number {
  return label.trim().split(/\s+/).filter(Boolean).length;
}

function flagLabelProblem(label: string): string | null {
  const words = labelWordCount(label);
  if (words === 0) return null;
  return words > 3 ? `That label has ${words} words; a flag label has one to three.` : null;
}

export interface NotesDraft {
  note: string;
  label: string;
  severity: ReviewFlagSeverity;
  section: string;
}

const EMPTY_DRAFT: NotesDraft = { note: "", label: "", severity: "minor", section: "" };

export function isEmptyNotesDraft(draft: NotesDraft): boolean {
  return !draft.note.trim() && !draft.label.trim() && draft.severity === "minor" && !draft.section;
}

export interface ReviewNotesPanelProps {
  slug: string;
  name: string;
  flags: readonly ReviewFlag[];
  onFlagsChange: (slug: string, flags: ReviewFlag[]) => void;
  onClose: () => void;
  startAdding?: boolean;
  draft?: NotesDraft;
  onDraftChange?: (slug: string, draft: NotesDraft) => void;
}

export function ReviewNotesPanel({ slug, name, flags, onFlagsChange, onClose, startAdding, draft, onDraftChange }: ReviewNotesPanelProps) {
  const start = draft ?? EMPTY_DRAFT;
  const [note, setNote] = useState(start.note);
  const [label, setLabel] = useState(start.label);
  const [severity, setSeverity] = useState<ReviewFlagSeverity>(start.severity);
  const [section, setSection] = useState(start.section);
  useEffect(() => {
    onDraftChange?.(slug, { note, label, severity, section });
  }, [label, note, onDraftChange, section, severity, slug]);
  const [saving, setSaving] = useState<"add" | string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  const wide = useMediaQuery("(min-width: 64rem)");
  const [adding, setAdding] = useState(Boolean(startAdding) || !isEmptyNotesDraft(start));
  const showForm = wide || flags.length === 0 || adding;
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog, open: confirming } = useConfirm();

  useEffect(() => {
    if (startAdding) setAdding(true);
  }, [startAdding]);
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    const target = showForm ? noteRef : addButtonRef;
    target.current?.focus({ preventScroll: true });
  }, [showForm]);

  const writeFlags = async (body: Record<string, unknown>, fallback: string, pending: string) => {
    setSaving(pending);
    setError(null);
    setAdded(null);
    try {
      const payload = await devPost("/api/dev/editorial-review", { slug, ...body }, {
        messages: { failure: fallback, network: fallback },
        onError: (status, data) => new Error(describeReviewRefusal(status, data, fallback).message),
      });
      const parsed = editorialReviewSchema.shape.flags.safeParse(payload.flags);
      if (!parsed.success || !parsed.data) throw new Error(fallback);
      onFlagsChange(slug, parsed.data);
      return true;
    } catch (writeError) {
      setError(writeError instanceof Error ? writeError.message : fallback);
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
      return false;
    } finally {
      setSaving(null);
    }
  };

  const words = labelWordCount(label);
  const labelValid = words >= 1 && words <= 3;
  const problem = flagLabelProblem(label);

  const addFlag = async () => {
    const trimmed = label.trim();
    const ok = await writeFlags(
      { action: "add-flag", flag: { label: trimmed, severity, note, ...(section ? { section } : {}) } },
      "Unable to add the flag.",
      "add",
    );
    if (ok) {
      setNote("");
      setLabel("");
      setSeverity("minor");
      setSection("");
      setAdded(trimmed);
      setAdding(false);
    }
  };

  const deleteFlag = (flag: ReviewFlag) => confirm({
    title: `Delete “${flag.label}” from ${name}?`,
    description: flag.source === "human"
      ? `This permanently removes the flag and note from ${flag.created_by || "an editor"}. The review status stays the same.`
      : "This removes the flag and note. A future review run may add the flag again.",
    body: flag.note ? <p className="max-h-40 overflow-y-auto whitespace-pre-wrap wrap-anywhere text-sm">{flag.note}</p> : undefined,
    destructive: true,
    confirmLabel: "Delete flag",
    onConfirm: async () => {
      await writeFlags(
        { action: "delete-flag", identity: { created_at: flag.created_at, label: flag.label, source: flag.source } },
        "Unable to delete the flag.",
        `${flag.source}-${flag.created_at}-${flag.label}`,
      );
    },
  });

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || confirming || event.defaultPrevented) return;
      if (!(event.target instanceof Element) || !event.target.closest(`#${NOTES_PANEL_ID}`)) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [confirming, onClose]);

  const headingId = `${NOTES_PANEL_ID}-heading`;

  return (
    <section
      id={NOTES_PANEL_ID}
      aria-label="Notes and flags"
      className="theme-review-drawer rounded-card border"
    >
      <div className="flex items-center gap-3 border-b border-dose-border px-4 py-2">
        <h2 id={headingId} className="theme-text-primary min-w-0 flex-1 text-sm font-semibold">
          Notes and flags <span className="theme-text-muted font-normal">for {name}</span>
        </h2>
        <p className="theme-text-faint hidden text-xs md:block">Each flag saves when you add it. Flags never block a review.</p>
        <Button
          variant="ghost"
          size="iconInline"
          className={TOUCH_ICON}
          onClick={onClose}
          title="Close notes and flags (F or Esc)"
          aria-label="Close notes and flags"
        >
          <Icon icon="lucide:x" size={16} />
        </Button>
      </div>

      {dialog}
      <div ref={scrollRef} className="max-h-[min(44dvh,30rem)] overflow-y-auto overscroll-contain lg:max-h-[min(52dvh,30rem)]">
        {error ? <Notice tone="danger" message={error} className="m-3 text-sm" /> : null}
        {added ? <Notice placement="inline" tone="success" message={`Added “${added}”.`} className="mx-4 mt-2 text-sm" /> : null}
        <div className="grid gap-x-6 gap-y-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {showForm ? (
            <form
              className="min-w-0 space-y-3"
              aria-labelledby={headingId}
              onSubmit={(event) => {
                event.preventDefault();
                if (labelValid && !saving) void addFlag();
              }}
            >
              <EditorField label="Note" htmlFor={`${NOTES_PANEL_ID}-note`} description="Saved with the flag you add. It stays here if you close the panel.">
                <Textarea
                  ref={noteRef}
                  id={`${NOTES_PANEL_ID}-note`}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="What needs checking?"
                  className="min-h-20 text-[16px] [field-sizing:content] max-h-[40vh] md:text-sm"
                />
              </EditorField>
              <div className="grid gap-3 sm:grid-cols-3">
                <EditorField
                  label="Flag label"
                  htmlFor={`${NOTES_PANEL_ID}-label`}
                  description={problem ? undefined : "One to three words."}
                  error={problem ?? undefined}
                >
                  {(controlProps) => (
                    <>
                      <Input
                        {...controlProps}
                        list={`${NOTES_PANEL_ID}-labels`}
                        value={label}
                        onChange={(event) => setLabel(event.target.value)}
                        placeholder="missing citations"
                        autoComplete="off"
                        className="text-[16px] md:text-sm"
                      />
                      <datalist id={`${NOTES_PANEL_ID}-labels`}>
                        {CANONICAL_REVIEW_FLAG_LABELS.map((value) => <option key={value} value={value} />)}
                      </datalist>
                    </>
                  )}
                </EditorField>
                <EditorField label="Severity" htmlFor={`${NOTES_PANEL_ID}-severity`}>
                  <EditorSelect
                    id={`${NOTES_PANEL_ID}-severity`}
                    value={severity}
                    onChange={(event) => setSeverity(event.target.value as ReviewFlagSeverity)}
                    options={SEVERITY_OPTIONS}
                  />
                </EditorField>
                <EditorField label="Section" htmlFor={`${NOTES_PANEL_ID}-section`}>
                  <EditorSelect
                    id={`${NOTES_PANEL_ID}-section`}
                    value={section}
                    onChange={(event) => setSection(event.target.value)}
                    options={SECTION_OPTIONS}
                  />
                </EditorField>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" variant={labelValid ? "accent" : "outline"} size="sm" disabled={saving !== null || !labelValid}>
                  {saving === "add" ? "Adding" : "Add flag"}
                </Button>
                {!labelValid && !problem ? (
                  <p className="theme-text-faint text-xs">Name the flag to add it; the note is optional.</p>
                ) : null}
                {!wide && flags.length > 0 ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => setAdding(false)}>Back to flags</Button>
                ) : null}
              </div>
            </form>
          ) : null}

          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="type-meta-label theme-text-muted">
                On this article{flags.length > 0 ? <span className="tabular-nums">, {flags.length}</span> : null}
              </h3>
              {!showForm ? (
                <Button ref={addButtonRef} type="button" variant="outline" size="sm" className="min-h-11" onClick={() => setAdding(true)}>
                  {isEmptyNotesDraft({ note, label, section, severity }) ? "Add flag" : "Resume draft"}
                </Button>
              ) : null}
            </div>
            {flags.length > 0 ? (
              <ul className="divide-y divide-[var(--theme-border-subtle)]">
                {flags.map((flag) => {
                  const key = `${flag.source}-${flag.created_at}-${flag.label}`;
                  return (
                    <li key={key} className="space-y-1 py-2.5 wrap-anywhere first:pt-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="theme-text-primary text-sm font-semibold">{flag.label}</span>
                        <EditorStatusPill inline tone={FLAG_SEVERITY_TONE[flag.severity]}>
                          {FLAG_SEVERITY_LABEL[flag.severity]}
                        </EditorStatusPill>
                        {flag.section ? (
                          <span className="theme-text-muted text-xs">{SECTION_LABELS.get(flag.section) ?? flag.section}</span>
                        ) : null}
                        <Button
                          type="button"
                          variant="ghostDestructive"
                          size="sm"
                          className="ml-auto"
                          disabled={saving !== null}
                          onClick={() => deleteFlag(flag)}
                          aria-label={`Delete flag ${flag.label}`}
                        >
                          <Icon icon="lucide:trash-2" size={14} />
                          {saving === key ? "Deleting" : "Delete"}
                        </Button>
                      </div>
                      <p className="theme-text-secondary whitespace-pre-wrap text-sm">{flag.note || "No note."}</p>
                      <p className="theme-text-faint text-xs">
                        {flag.created_by ? `Added by ${flag.created_by}` : flag.source === "agent" ? "Added by the review run" : "Added by an editor"}
                        {flag.created_at ? <>, <RelativeDay iso={flag.created_at} /></> : null}
                      </p>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="theme-text-muted text-sm">No flags on this article.</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
