"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";

import { Icon } from "@/components/common/Icon";
import { clickedCaret } from "../clickedCaret";
import { invalidRange, rangeInput, RangeInputs, rangeText, type RangeInput } from "../RangeInputs";
import { ReaderValue } from "../EditSlots";
import frame from "../InlineField.module.css";
import { Textarea } from "@/components/ui/textarea";
import { TOUCH_PILL } from "@/components/ui/touchTargets";
import { cn } from "@/lib/utils";
import {
  FieldMarkerProvider,
  isArticleFieldConflict,
  useArticleEdit,
  type EditableFieldValue,
  type EditableValueInput,
} from "./ArticleEditContext";
import { CitePopover } from "./CitePopover";
import { ConvertLinksButton, EscapeConfirm, FieldConflictPanel, FinishButtons, MULTILINE_APPLY_HINT, RestoreDiscardedChip } from "./EditableValueControls";
import {
  parseCitationMarkers,
  type CitationMarkerSpan,
} from "@/lib/citations/citationTokens";
import { findInlineCitationLinks, resolveInlineCitationLinks } from "@/lib/citations/bulkCitationPaste";
import { useT, type MessageValues } from "@/i18n/client";
import type { Reference } from "@/schema";
import { findEquivalentReference } from "../../../../lib/citations/referenceIdentity.mjs";

interface EditableValueProps<T extends EditableValueInput = string> {
  path: string;
  value: T;
  format?: (value: T) => string;
  parse?: (raw: string) => T | null;
  parseErrorLabel?: string;
  citeHint?: string;
  children: ReactNode;
  as?: "span" | "div";
  label?: string;
  labelValues?: MessageValues;
  emptyLabel?: string;
  className?: string;
}

export function withoutMarker(
  text: string,
  marker: Pick<CitationMarkerSpan, "start" | "end">,
): string {
  let before = text.slice(0, marker.start);
  let after = text.slice(marker.end);
  if (before.endsWith(" ") && (after === "" || /^[\s.,;:!?)]/.test(after))) {
    before = before.slice(0, -1);
  } else if (before === "" && after.startsWith(" ")) {
    after = after.slice(1);
  }
  return `${before}${after}`;
}

function rowsFor(text: string): number {
  const lines = text.split("\n").length + Math.floor(text.length / 90);
  return Math.min(12, Math.max(2, lines));
}

type FieldConflict<T> = { stored: T; storedText: string };

export function EditableValue<T extends EditableValueInput = string>({
  path,
  value,
  format,
  parse,
  parseErrorLabel,
  citeHint: citeHintKey = "Cite this value in the notes beside it.",
  children,
  as = "span",
  label: labelKey,
  labelValues,
  emptyLabel: emptyLabelKey,
  className,
}: EditableValueProps<T>) {
  const t = useT();
  const label = labelKey === undefined ? undefined : t(labelKey, labelValues);
  const emptyLabel =
    emptyLabelKey === undefined ? undefined : t(emptyLabelKey, labelValues);
  const citeHint = t(citeHintKey);
  const parseError = t(
    parseErrorLabel ?? "That is not a value this field can hold.",
    labelValues,
  );
  const editing = useArticleEdit();
  const toText = useCallback(
    (next: T): string =>
      format ? format(next) : typeof next === "string" ? next : "",
    [format],
  );
  const text = toText(value);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  const [parts, setParts] = useState<RangeInput | null>(null);
  const invalid = !!parts && draft !== text && invalidRange(parts);
  const isRange = parts !== null;
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatusState] = useState({ text: "", shown: false });
  const setStatus = useCallback(
    (text: string, shown = false) => setStatusState({ text, shown }),
    [],
  );
  useEffect(() => {
    if (!status.shown) return;
    const timer = window.setTimeout(
      () => setStatusState((current) => ({ ...current, shown: false })),
      4000,
    );
    return () => window.clearTimeout(timer);
  }, [status]);
  const fieldId = useId();
  const editorRef = useRef<HTMLElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const restoreFocusRef = useRef(false);
  const [conflict, setConflict] = useState<FieldConflict<T> | null>(null);
  const cancelledRef = useRef(false);
  const pendingCaretRef = useRef<number | null>(null);
  const replaceRangeRef = useRef<{ start: number; end: number } | null>(null);
  const [citeOpen, setCiteOpen] = useState(false);
  const pendingReferencesRef = useRef<Reference[]>([]);
  const [lookupWarning, setLookupWarning] = useState("");
  const [converting, setConverting] = useState(false);
  const convertingRef = useRef(false);
  const [convertStatus, setConvertStatus] = useState("");
  const openedTextRef = useRef(text);
  const [escapeArmed, setEscapeArmed] = useState(false);
  const [discarded, setDiscarded] = useState<{ draft: string; parts: RangeInput | null } | null>(null);

  useEffect(() => {
    if (!isEditing) setDraft(text);
  }, [isEditing, text]);

  const insertAtCaret = useCallback((marker: string) => {
    const field = textareaRef.current;
    const replacing = replaceRangeRef.current;
    replaceRangeRef.current = null;
    setDraft((current) => {
      const at = replacing
        ? replacing.start
        : field
          ? Math.max(field.selectionStart, field.selectionEnd)
          : current.length;
      const after = replacing ? replacing.end : at;
      const next = `${current.slice(0, at)}${marker}${current.slice(after)}`;
      if (field) {
        const caret = at + marker.length;
        requestAnimationFrame(() => {
          field.focus();
          field.setSelectionRange(caret, caret);
        });
      }
      return next;
    });
  }, []);

  const addDraftReference = useCallback(
    (reference: Reference): string => {
      const known = [
        ...(editing?.references ?? []),
        ...pendingReferencesRef.current,
      ];
      const existing = findEquivalentReference(known, reference);
      if (existing?.id) return existing.id;
      pendingReferencesRef.current = [
        ...pendingReferencesRef.current,
        reference,
      ];
      return reference.id;
    },
    [editing?.references],
  );

  const commitPendingReferences = useCallback(
    (applied: string) => {
      const pendingReferences = pendingReferencesRef.current;
      pendingReferencesRef.current = [];
      if (!editing?.addReference) return;
      for (const reference of pendingReferences) {
        if (applied.includes(`[cite:${reference.id}]`)) {
          editing.addReference(reference);
        }
      }
    },
    [editing],
  );

  const finish = useCallback(() => {
    setEscapeArmed(false);
    setParts(null);
    pendingReferencesRef.current = [];
    setLookupWarning("");
    setConvertStatus("");
    restoreFocusRef.current =
      document.activeElement === document.body ||
      !!editorRef.current?.contains(document.activeElement);
    setIsEditing(false);
    setIsPending(false);
    setConflict(null);
  }, []);

  const focusTriggerOnMount = useCallback((node: HTMLElement | null) => {
    if (!node || !restoreFocusRef.current) return;
    restoreFocusRef.current = false;
    node.focus();
  }, []);

  useEffect(() => {
    if (
      isEditing &&
      !isPending &&
      error &&
      document.activeElement === document.body
    ) {
      textareaRef.current?.focus();
    }
  }, [error, isEditing, isPending]);
  const baseValue = conflict ? conflict.stored : value;
  const baseText = conflict ? conflict.storedText : text;

  const commitDraft = useCallback(
    (next: string) => {
      if (!editing || isPending || convertingRef.current) return;
      if (next === baseText && !invalid) {
        setError(null);
        finish();
        return;
      }
      const parsed = invalid ? null : parse ? parse(next) : (next as T);
      if (parsed === null) {
        setError(parseError);
        return;
      }
      setIsPending(true);
      setError(null);
      setStatus(t("Applying to preview…"));
      editing
        .commit(
          path,
          parsed as EditableFieldValue,
          baseValue as EditableFieldValue,
        )
        .then(() => {
          commitPendingReferences(next);
          setDiscarded(null);
          setStatus(t("Applied"), true);
          finish();
        })
        .catch((reason: unknown) => {
          setIsPending(false);
          setStatus("");
          setError(
            reason instanceof Error
              ? reason.message
              : t("Unable to apply this edit locally."),
          );

          if (!isArticleFieldConflict(reason)) {
            return;
          }
          const stored =
            editing.refreshStoredValue?.(
              path,
              baseValue as EditableFieldValue,
            ) ?? null;
          if (stored === null) {
            setConflict(null);
            return;
          }
          const storedText = toText(stored as T);
          if (storedText === baseText) {
            setConflict(null);
            return;
          }
          setConflict({ stored: stored as T, storedText });
        });
    },
    [
      baseText,
      invalid,
      baseValue,
      commitPendingReferences,
      editing,
      finish,
      isPending,
      parse,
      parseError,
      path,
      setStatus,
      t,
      toText,
    ],
  );
  const { registerDraft, commit } = editing ?? {};
  useEffect(() => {
    if (!registerDraft || !commit || !isEditing || (draft === baseText && !invalid)) return;
    return registerDraft(path, {
      save: async () => {
        const parsed = invalid ? null : parse ? parse(draft) : (draft as T);
        if (parsed === null)
          throw new Error(
            parseErrorLabel === undefined
              ? t("{{field}}: correct this value before saving.", {
                  field: label ?? path,
                })
              : parseError,
          );
        await commit(
          path,
          parsed as EditableFieldValue,
          baseValue as EditableFieldValue,
        );
        commitPendingReferences(draft);
        finish();
      },
      discard: () => {
        cancelledRef.current = true;
        setDraft(text);
        finish();
      },
    });
  }, [
    registerDraft,
    commit,
    isEditing,
    invalid,
    draft,
    baseText,
    baseValue,
    parse,
    parseErrorLabel,
    parseError,
    label,
    path,
    t,
    text,
    commitPendingReferences,
    finish,
  ]);

  const flushOnUnmount = useRef<() => void>(() => {});
  flushOnUnmount.current = () => {
    if (!commit || !isEditing || isPending || cancelledRef.current || invalid || draft === baseText) return;
    const parsed = parse ? parse(draft) : (draft as T);
    if (parsed === null) return;
    void commit(path, parsed as EditableFieldValue, baseValue as EditableFieldValue)
      .then(() => commitPendingReferences(draft), () => {});
  };
  useEffect(() => {
    const flush = flushOnUnmount;
    return () => flush.current();
  }, []);

  const focusOnMount = useCallback((node: HTMLTextAreaElement | null) => {
    textareaRef.current = node;
    if (!node) return;
    node.focus();
    const at = pendingCaretRef.current ?? node.value.length;
    pendingCaretRef.current = null;
    node.setSelectionRange(at, at);
  }, []);

  useLayoutEffect(() => {
    if (isEditing && isRange) editorRef.current?.querySelector("input")?.focus();
  }, [isEditing, isRange]);

  const startEditing = useCallback(() => {
    setParts(typeof value === "string" ? null : rangeInput(value));
    openedTextRef.current = text;
    setEscapeArmed(false);
    cancelledRef.current = false;
    pendingReferencesRef.current = [];
    setLookupWarning("");
    setConvertStatus("");
    setDraft(text);
    setStatus("");
    setError(null);
    setConflict(null);
    setIsEditing(true);
  }, [setStatus, text, value]);
  const citeAtMarker = useCallback(
    (marker: CitationMarkerSpan) => {
      openedTextRef.current = text;
      setEscapeArmed(false);
      cancelledRef.current = false;
      pendingReferencesRef.current = [];
      setLookupWarning("");
      setConvertStatus("");
      setDraft(text);
      setStatus("");
      setError(null);
      setConflict(null);
      pendingCaretRef.current = marker.start;
      replaceRangeRef.current = { start: marker.start, end: marker.end };
      setCiteOpen(true);
      setIsEditing(true);
    },
    [setStatus, text],
  );
  const removeMarker = useCallback(
    (marker: CitationMarkerSpan) => {
      if (!editing) return;
      const next = withoutMarker(text, marker);
      const parsed = parse ? parse(next) : (next as T);
      if (parsed === null) return;
      setStatus(t("Applying to preview…"));
      editing
        .commit(path, parsed as EditableFieldValue, value as EditableFieldValue)
        .then(() => setStatus(t("Citation removed"), true))
        .catch((reason: unknown) => {
          setStatus("");
          setError(
            reason instanceof Error
              ? reason.message
              : t("Unable to remove this citation."),
          );
        });
    },
    [editing, parse, path, setStatus, t, text, value],
  );
  const markerContext = useMemo(
    () => ({ markers: parseCitationMarkers(text), citeAtMarker, removeMarker }),
    [text, citeAtMarker, removeMarker],
  );
  const cancelEditing = () => {
    cancelledRef.current = true;
    setError(null);
    setStatus(t("Edit cancelled."));
    finish();
  };
  const discardEditing = () => {
    setDiscarded({ draft, parts });
    cancelEditing();
  };
  const requestCancel = (source: "escape" | "button") => {
    if (convertingRef.current) return;
    if (draft === openedTextRef.current && !invalid) {
      cancelEditing();
      return;
    }
    if (source === "escape" && !escapeArmed) {
      setEscapeArmed(true);
      return;
    }
    discardEditing();
  };
  const restoreDiscarded = () => {
    if (!discarded) return;
    openedTextRef.current = text;
    cancelledRef.current = false;
    pendingReferencesRef.current = [];
    pendingCaretRef.current = null;
    setLookupWarning("");
    setConvertStatus("");
    setParts(discarded.parts);
    setDraft(discarded.draft);
    setDiscarded(null);
    setStatus("");
    setError(null);
    setConflict(null);
    setEscapeArmed(false);
    setIsEditing(true);
  };
  const canCite = !!editing?.addReference && !conflict && !parse;
  const inlineLinkCount = useMemo(
    () => (isEditing && canCite ? findInlineCitationLinks(draft).length : 0),
    [canCite, draft, isEditing],
  );
  const convertInlineLinks = async () => {
    if (!editing || convertingRef.current || inlineLinkCount === 0) return;
    const source = draft;
    convertingRef.current = true;
    setConverting(true);
    setConvertStatus("");
    setLookupWarning("");
    try {
      const result = await resolveInlineCitationLinks({
        text: source,
        references: [...(editing.references ?? []), ...pendingReferencesRef.current],
        addReference: addDraftReference,
      });
      textareaRef.current?.focus();
      setDraft((current) => (current === source ? result.text : current));
      setEscapeArmed(false);
      setConvertStatus(
        t(result.replacedCount === 1 ? "Converted 1 link ({{added}} added, {{reused}} reused)." : "Converted {{count}} links ({{added}} added, {{reused}} reused).", {
          count: result.replacedCount,
          added: result.addedCount,
          reused: result.reusedCount,
        }),
      );
      if (result.failedLookups.length > 0) {
        setLookupWarning(
          t("Metadata could not be loaded for {{count}} sources: {{sources}}. They were cited and need review.", {
            count: result.failedLookups.length,
            sources: result.failedLookups.join(", "),
          }),
        );
      }
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : t("Unable to convert these links."));
    } finally {
      convertingRef.current = false;
      setConverting(false);
    }
  };
  const multiline = !parse && (as === "div" || draft.includes("\n"));

  if (!editing) {
    return <ReaderValue path={path} as={as}>{children}</ReaderValue>;
  }

  const fieldLabel = label ?? path;
  const editLabel = t("Edit {{field}}", { field: fieldLabel });
  const Wrapper = as;
  const statusMessage = (
    <span
      role="status"
      data-editable-status
      className={
        status.shown && !isEditing
          ? "theme-text-muted ms-1.5 text-xs font-normal not-italic"
          : "sr-only"
      }
    >
      {status.text}
    </span>
  );
  const changed = editing.isChanged?.(path) ?? false;
  const issue =
    !isEditing && (changed || !editing.isChanged)
      ? (editing.fieldIssue?.(path) ?? null)
      : null;

  if (isEditing) {
    return (
      <>
        <Wrapper
          ref={(node) => {
            editorRef.current = node;
          }}
          className={cn(className, frame.field)}
          data-editable-path={path}
          aria-busy={isPending}
          onBlur={(event) => {
            if (event.currentTarget.contains(event.relatedTarget)) return;
            if (cancelledRef.current || isPending || conflict || citeOpen || convertingRef.current) return;
            commitDraft(draft);
          }}
        >
          <span className={frame.heading}>
            <Icon icon="lucide:pencil-line" size={16} />
            {fieldLabel}
          </span>
          {parts ? <span role="group" aria-label={editLabel}>
            <RangeInputs value={parts} disabled={isPending} invalid={invalid}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key !== "Enter" && event.key !== "Escape") return;
                event.preventDefault();
                event.stopPropagation();
                if (event.key === "Escape") requestCancel("escape");
                else commitDraft(draft);
              }}
              onChange={(next) => { setError(null); setEscapeArmed(false); setParts(next); setDraft(rangeText(next)); }} />
          </span> : <Textarea
            ref={focusOnMount}
            aria-label={editLabel}
            aria-describedby={`${fieldId}-hint${error ? ` ${fieldId}-error` : ""}`}
            aria-invalid={!!error}
            variant={error ? "error" : "default"}
            textareaSize="sm"
            rows={rowsFor(draft)}
            value={draft}
            disabled={isPending}
            readOnly={converting}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => { setEscapeArmed(false); setDraft(event.target.value); }}
            onKeyDown={(event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                requestCancel("escape");
                return;
              }
              if (event.key !== "Enter") return;
              if (event.metaKey || event.ctrlKey || (!multiline && !event.shiftKey)) {
                event.preventDefault();
                commitDraft(draft);
              }
            }}
          />}
          <span className={frame.actions}>
            <span id={`${fieldId}-hint`} className={frame.hint}>
              {isPending
                ? t("Applying to preview…")
                : <span className="[@media(pointer:coarse)]:hidden">{multiline ? MULTILINE_APPLY_HINT : t("Enter applies · Esc cancels")}</span>}
              {parse && editing.addReference ? <span className="block">{citeHint}</span> : null}
            </span>
            {canCite ? (
              <CitePopover
                open={citeOpen}
                onOpenChange={setCiteOpen}
                references={editing.references ?? []}
                addReference={addDraftReference}
                onLookupWarning={setLookupWarning}
                onInsert={insertAtCaret}
                disabled={isPending || converting}
              />
            ) : null}
            {canCite && (inlineLinkCount > 0 || converting) ? (
              <ConvertLinksButton
                busy={converting}
                disabled={isPending}
                onConvert={() => { void convertInlineLinks(); }}
                label={
                  converting
                    ? t("Converting links…")
                    : inlineLinkCount === 1
                      ? t("Convert 1 link to a citation")
                      : t("Convert {{count}} links to citations", { count: inlineLinkCount })
                }
              />
            ) : null}
            <FinishButtons
              showApply={!conflict}
              isPending={isPending || converting}
              onApply={() => commitDraft(draft)}
              onCancel={() => requestCancel("button")}
            />
          </span>
          {escapeArmed ? (
            <EscapeConfirm
              onKeep={() => {
                setEscapeArmed(false);
                textareaRef.current?.focus();
              }}
              onDiscard={discardEditing}
            />
          ) : null}
          {convertStatus ? (
            <span
              role="status"
              data-convert-status
              className="theme-text-muted mt-1 block text-sm leading-snug"
            >
              {convertStatus}
            </span>
          ) : null}
          {lookupWarning ? (
            <span
              role="status"
              className="theme-warning-text mt-1 block text-sm leading-snug"
            >
              {lookupWarning}
            </span>
          ) : null}
          {error && !invalid ? (
            <span
              id={`${fieldId}-error`}
              role="alert"
              className="theme-danger-text mt-1 block text-sm leading-snug"
            >
              {error}
            </span>
          ) : null}
          {conflict ? (
            <FieldConflictPanel
              storedText={conflict.storedText}
              isPending={isPending}
              onApplyMine={() => commitDraft(draft)}
              onUseStored={() => {
                setDraft(conflict.storedText);
                if (typeof conflict.stored !== "string") setParts(rangeInput(conflict.stored));
                setError(null);
                textareaRef.current?.focus();
              }}
            />
          ) : null}
        </Wrapper>
        {statusMessage}
      </>
    );
  }

  return (
    <>
      <Wrapper
        ref={focusTriggerOnMount}
        role="button"
        tabIndex={0}
        aria-label={editLabel}
        aria-describedby={
          [changed && `${fieldId}-changed`, issue && `${fieldId}-issue`]
            .filter(Boolean)
            .join(" ") || undefined
        }
        data-invalid={issue ? true : undefined}
        data-editable-path={path}
        data-editable-affordance="resting"
        data-changed={changed || undefined}
        className={cn(
          "group relative cursor-text rounded-control transition-colors duration-fast",
          frame.target,
          "motion-reduce:transition-none",
          TOUCH_PILL,
          "[@media(pointer:coarse)]:min-w-11 [@media(pointer:coarse)]:py-2",
          as === "span" ? "[@media(pointer:coarse)]:inline-block" : "pe-5",
          className,
        )}
        onClick={(event: ReactMouseEvent<HTMLElement>) => {
          if (
            event.target instanceof Element &&
            (event.target.closest("a") !== null ||
              event.target.closest("[data-citation-control]") !== null)
          ) {
            return;
          }
          event.stopPropagation();
          pendingCaretRef.current = typeof value === "string" ? clickedCaret(event, text) : null;
          startEditing();
        }}
        onKeyDown={(event: ReactKeyboardEvent<HTMLElement>) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            event.stopPropagation();
            startEditing();
          }
        }}
      >
        <FieldMarkerProvider value={markerContext}>
          {text.trim() || !emptyLabel ? (
            children
          ) : (
            <span className="theme-text-faint italic">{emptyLabel}</span>
          )}
        </FieldMarkerProvider>
        {changed ? (
          <span id={`${fieldId}-changed`} className="sr-only">
            {t("Changed from the published article")}
          </span>
        ) : null}
        <Icon
          icon="lucide:pencil-line"
          size={14}
          className={frame.pen}
        />
      </Wrapper>
      {discarded ? (
        <RestoreDiscardedChip onRestore={restoreDiscarded} onForget={() => setDiscarded(null)} />
      ) : null}
      {changed && editing.resetField && (
        <button type="button" className={frame.reset} aria-label={t("Undo") + " · " + fieldLabel}
          onClick={() => editing.resetField?.(path, value as EditableFieldValue)}>
          {t("Edited")} · {t("Undo")}
        </button>
      )}
      {statusMessage}
      {issue ? (
        <span
          id={`${fieldId}-issue`}
          role="alert"
          className="theme-danger-text mt-1 block text-xs font-normal not-italic leading-snug"
        >
          {issue}
        </span>
      ) : null}
    </>
  );
}
