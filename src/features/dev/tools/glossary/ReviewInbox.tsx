"use client";

import { diffWords } from "diff";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { Icon, type IconName } from "@/components/common/Icon";
import { StateCard } from "@/components/common/StateCard";
import { Button } from "@/components/ui/button";
import { focusRingClassName } from "@/components/ui/surface";
import { EditorCheckbox, EditorPanel, EditorSelect, EditorStatusPill, LoadErrorState, Notice, useDevShortcuts, useScrollToDetail, type DevShortcut, type NoticeMessage } from "@/features/dev/components";
import { cn } from "@/lib/utils";
import type { GlossaryRendering } from "@server/translation/glossaryConflicts";
import { INBOX_CHECK_LABEL, INBOX_PAGE_SIZE, INBOX_REASON_LABEL, INBOX_SCOPE_LABEL, type InboxItem, type InboxReason, type InboxResponse, type InboxScope } from "@server/translation/reviewInboxTypes";
import { describeWriteRefusal, kindLabel } from "./glossaryModel";
import {
  acceptInboxItem,
  fetchInbox,
  glossaryConflictsOf,
  inboxItemKey,
  markFineHere,
  readShortcutsEnabled,
  readSkipped,
  writeShortcutsEnabled,
  writeSkipped,
} from "./reviewInboxModel";
import { BackToList, KeyCap, PaneDock, RowSkeletons } from "./workbenchParts";
import { CheckGroupDetail } from "./ConsistencyChecks";

export const UNDO_WINDOW_MS = 10_000;

const REASON_TONE: Partial<Record<InboxReason, "info" | "warning" | "danger">> = {
  "segment-rejected": "danger",
  "glossary-never-checked": "info",
  "reader-suggestion": "info",
  "narrative-approval-changed": "info",
};
const SCOPE_ICON: Record<InboxScope, IconName> = {
  glossary: "lucide:book-a",
  ui: "lucide:panels-top-left",
  narrative: "lucide:file-text",
  segment: "lucide:languages",
  feedback: "lucide:message-square-text",
  note: "lucide:sticky-note",
  model: "lucide:sparkles",
  check: "lucide:list-checks",
};
const acceptLabel = (item: InboxItem) => (item.accept?.kind === "feedback-resolve" ? "Resolve" : item.accept?.kind === "suggestion-accept" ? "Accept as draft" : item.accept?.kind === "approval-change-seen" ? "Seen" : "Accept");
const acceptMeans = (item: InboxItem) => {
  switch (item.accept?.kind) {
    case "glossary-confirm": return "Accept records that you checked this wording as readers see it. Nothing on the site changes.";
    case "ui-approve": return "Accept approves the wording readers see now for the changed English. It ships with the next site release.";
    case "narrative-approve": return item.reason === "narrative-glossary-changed"
      ? "Accept keeps the approved wording and records today's glossary for this paragraph."
      : item.reason === "narrative-source-changed"
        ? "Accept approves the earlier wording for the new English. Read the English change first; Edit to correct it."
        : "Accept approves the wording readers see now for this paragraph.";
    case "feedback-resolve": return "Resolve closes the reader's suggestion. To use their wording, Edit the term first.";
    case "suggestion-accept": return "Accept as draft saves the model's sentence as a Fluency draft in Articles. It never approves.";
    case "approval-change-seen": return "Seen closes this note for both of you. Nothing on the site changes. To keep your wording, Edit the paragraph and approve it again.";
    default: return item.group ? "Show the paragraphs to retranslate machine wording or dismiss findings. Edit opens the style guide." : item.exception ? "Nothing to accept here. Mark it fine here, or Edit the wording." : "Nothing to accept here. Edit opens the place to fix it.";
  }
};
const acceptedMessage = (item: InboxItem) =>
  item.accept?.kind === "feedback-resolve" ? `Resolved the suggestion on "${item.english}".`
    : item.accept?.kind === "suggestion-accept" ? "Saved as a Fluency draft. Review and approve it in Articles; published wording is unchanged."
      : item.accept?.kind === "approval-change-seen" ? "Marked as seen."
      : `Accepted "${item.english}".`;
function EnglishChange({ before, after }: { before: string; after: string }) {
  return diffWords(before, after).map((part, index) => part.added
    ? <ins key={index} className="rounded-chip bg-[var(--editor-code-line-add-bg)] text-[var(--editor-code-line-add-text)] no-underline"><span className="sr-only">added: </span>{part.value}</ins>
    : part.removed
      ? <del key={index} className="rounded-chip bg-[var(--editor-code-line-remove-bg)] text-[var(--editor-code-line-remove-text)]"><span className="sr-only">removed: </span>{part.value}</del>
      : <span key={index}>{part.value}</span>);
}
const whereOf = (item: InboxItem) => (item.scope === "glossary" ? kindLabel(item.where) : item.where);

type ReviewInboxProps = {
  locale: string;
  onOpen?: (href: string) => void;
  onTotalChange?: (total: number | null) => void;
  active?: boolean;
};

const openHref = (href: string) => window.location.assign(href);

const REVIEW_INBOX_SHORTCUTS: readonly DevShortcut[] = [
  { keys: "j / k", label: "Next and previous waiting item" },
  { keys: "a", label: "Accept, with 10 seconds to undo" },
  { keys: "u", label: "Undo the accept" },
  { keys: "e", label: "Edit the item" },
  { keys: "f", label: "Fine here" },
  { keys: "s", label: "Skip" },
];

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

export function ReviewInbox({ locale, onOpen = openHref, onTotalChange, active = true }: ReviewInboxProps) {
  const [data, setData] = useState<InboxResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [offset, setOffset] = useState(0);
  const [reason, setReason] = useState<InboxReason | null>(null);
  const [skipped, setSkipped] = useState<Set<string>>(() => (typeof window === "undefined" ? new Set() : readSkipped(locale)));
  const [focusIndex, setFocusIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [accepting, setAccepting] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const [glossaryConflict, setGlossaryConflict] = useState<{ key: string; conflicts: GlossaryRendering[] } | null>(null);
  const [shortcutsOn, setShortcutsOn] = useState(() => (typeof window === "undefined" ? true : readShortcutsEnabled()));
  useDevShortcuts(REVIEW_INBOX_SHORTCUTS, shortcutsOn && active);
  const [undoable, setUndoable] = useState<InboxItem | null>(null);
  const undoableRef = useRef<{ item: InboxItem; timer: number } | null>(null);
  const [held, setHeld] = useState<ReadonlySet<string>>(() => new Set());
  const writes = useRef<Promise<void>>(Promise.resolve());
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);
  const listRef = useRef<HTMLElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const focusPending = useRef(false);

  const load = useCallback(async (at: number, only: InboxReason | null) => {
    setError(null);
    setLoading(true);
    try {
      setData(await fetchInbox(locale, at, only));
      setOffset(at);
      setReason(only);
      setFocusIndex(0);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load the waiting list.");
    } finally {
      setLoading(false);
    }
  }, [locale]);
  useEffect(() => { void load(0, null); }, [load]);

  const visible = useMemo(() => data?.items.filter((item) => !skipped.has(inboxItemKey(item)) && !held.has(inboxItemKey(item))) ?? [], [data, skipped, held]);
  const current = Math.min(focusIndex, Math.max(visible.length - 1, 0));
  const item = visible[current] ?? null;
  const everything = data ? Object.values(data.counts).reduce((sum, count) => sum + (count ?? 0), 0) : null;
  useEffect(() => { onTotalChange?.(data ? (reason ? everything : data.total) : null); }, [data, everything, onTotalChange, reason]);
  useScrollToDetail(paneRef, picked);

  useEffect(() => {
    if (!focusPending.current) return;
    focusPending.current = false;
    itemRefs.current[current]?.focus();
  }, [current, visible]);

  const moveTo = (index: number) => {
    focusPending.current = true;
    setFocusIndex(Math.max(0, Math.min(index, visible.length - 1)));
  };

  const release = (key: string) => setHeld((prev) => {
    if (!prev.has(key)) return prev;
    const next = new Set(prev);
    next.delete(key);
    return next;
  });

  const act = (target: InboxItem, write: () => Promise<void>, done: string, scheduled = false) => {
    if (accepting && !scheduled) return;
    const key = inboxItemKey(target);
    const run = async () => {
      setAccepting(key);
      setNotice(null);
      setGlossaryConflict(null);
      try {
        await write();
        if (!scheduled) focusPending.current = true;
        setData((prev) => prev && {
          ...prev,
          items: prev.items.filter((other) => inboxItemKey(other) !== key),
          total: Math.max(prev.total - 1, 0),
          counts: { ...prev.counts, [target.reason]: Math.max((prev.counts[target.reason] ?? 1) - 1, 0) },
        });
        setNotice({ tone: "success", message: done });
      } catch (cause) {
        const conflicts = glossaryConflictsOf(cause);
        if (conflicts?.length) {
          setGlossaryConflict({ key, conflicts });
          return;
        }
        const refusal = describeWriteRefusal(cause, "The change did not go through. Reload the waiting list and review the latest revision.");
        setNotice({ tone: "danger", message: refusal.message });
      } finally {
        release(key);
        setAccepting(null);
      }
    };
    writes.current = writes.current.then(run, run);
    return writes.current;
  };
  const accept = (target: InboxItem, glossaryExceptions: readonly string[] = [], scheduled = false) => {
    const how = target.accept;
    if (!how) return;
    void act(target, () => acceptInboxItem(locale, how, glossaryExceptions), acceptedMessage(target), scheduled);
  };

  const commitUndoable = () => {
    const waiting = undoableRef.current;
    if (!waiting) return;
    window.clearTimeout(waiting.timer);
    undoableRef.current = null;
    setUndoable(null);
    accept(waiting.item, [], true);
  };
  const commitRef = useRef(commitUndoable);
  useEffect(() => {
    commitRef.current = commitUndoable;
  });
  useEffect(() => () => commitRef.current(), []);

  const scheduleAccept = (target: InboxItem) => {
    if (!target.accept) return;
    commitUndoable();
    const key = inboxItemKey(target);
    focusPending.current = true;
    setHeld((prev) => new Set(prev).add(key));
    setNotice(null);
    setGlossaryConflict(null);
    undoableRef.current = { item: target, timer: window.setTimeout(() => commitRef.current(), UNDO_WINDOW_MS) };
    setUndoable(target);
  };
  const undoAccept = () => {
    const waiting = undoableRef.current;
    if (!waiting) return;
    window.clearTimeout(waiting.timer);
    undoableRef.current = null;
    setUndoable(null);
    const key = inboxItemKey(waiting.item);
    release(key);
    const index = (data?.items ?? []).filter((other) => !skipped.has(inboxItemKey(other)) && (inboxItemKey(other) === key || !held.has(inboxItemKey(other)))).findIndex((other) => inboxItemKey(other) === key);
    if (index >= 0) {
      focusPending.current = true;
      setFocusIndex(index);
    }
    setNotice({ tone: "neutral", message: `Undone. "${waiting.item.english}" was not accepted.` });
  };

  const toggleShortcuts = (on: boolean) => {
    setShortcutsOn(on);
    writeShortcutsEnabled(on);
  };
  const fineHere = (target: InboxItem) => {
    const exception = target.exception;
    if (!exception) return;
    void act(target, () => markFineHere(locale, exception), "Marked fine here. It comes back if the English, the term's translation, or this translation changes.");
  };

  const skip = (target: InboxItem) => {
    focusPending.current = true;
    setSkipped((prev) => {
      const next = new Set(prev).add(inboxItemKey(target));
      writeSkipped(locale, next);
      return next;
    });
  };

  const showSkipped = () => {
    const none = new Set<string>();
    writeSkipped(locale, none);
    setSkipped(none);
  };

  const pick = (index: number, key: string) => {
    setFocusIndex(index);
    setPicked(key);
  };
  const backToList = () => {
    listRef.current?.scrollIntoView({ block: "start" });
    itemRefs.current[current]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!shortcutsOn || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || isTyping(event.target)) return;
    const target = visible[current];
    const key = event.key.toLowerCase();
    if (key === "j") moveTo(current + 1);
    else if (key === "k") moveTo(current - 1);
    else if (key === "a" && target?.accept && !event.repeat) scheduleAccept(target);
    else if (key === "u" && undoable) undoAccept();
    else if (key === "e" && target) onOpen(target.href);
    else if (key === "f" && target?.exception) fineHere(target);
    else if (key === "s" && target) skip(target);
    else return;
    event.preventDefault();
  };

  const skippedHere = data ? data.items.filter((entry) => skipped.has(inboxItemKey(entry))).length : 0;
  const allClear = data !== null && data.total === 0 && !reason;
  const conflicts = item && glossaryConflict?.key === inboxItemKey(item) ? glossaryConflict.conflicts : null;
  const busyHere = accepting !== null;

  const liveRegion = (
    <div role="status" aria-live="polite" aria-label="Waiting messages" className="space-y-2 empty:hidden">
      {undoable ? (
        <Notice
          tone="info" placement="inline" message={`Accepting "${undoable.english}" in 10 seconds.`} actions={<Button type="button" variant="outline" size="sm" aria-keyshortcuts="u" onClick={undoAccept}>Undo<KeyCap>u</KeyCap></Button>}
        />
      ) : null}
      {notice ? <Notice {...notice} placement="inline" dismiss={() => setNotice(null)} /> : null}
    </div>
  );

  let paneBody: ReactNode;
  if (error) {
    paneBody = <div className="p-4 sm:p-5"><LoadErrorState what="the waiting list" message={error} onRetry={() => void load(offset, reason)} busy={loading} /></div>;
  } else if (!data) {
    paneBody = <div className="p-4 sm:p-5"><RowSkeletons rows={2} label="the waiting list" /></div>;
  } else if (allClear) {
    paneBody = (
      <div className="space-y-3 px-4 py-6 sm:px-5">
        <p className="theme-text-primary flex items-center gap-2 text-base font-semibold"><Icon icon="lucide:check-check" size={18} className="text-[color:var(--theme-success-text)]" />All clear</p>
        <p className="theme-text-secondary text-sm">Nothing needs a person right now. New findings, reader suggestions and changed English land here.</p>
        <details className="theme-text-muted text-xs">
          <summary className="cursor-pointer select-none">What was checked</summary>
          <p className="mt-1 max-w-prose">Checked {data.checked.map((check) => INBOX_CHECK_LABEL[check]).join(", ")}.</p>
        </details>
      </div>
    );
  } else if (item) {
    paneBody = <InboxItemDetail item={item} locale={locale} position={{ index: current, total: visible.length }} onMove={(delta) => moveTo(current + delta)} onBack={backToList} />;
  } else {
    paneBody = (
      <div className="space-y-3 px-4 py-6 sm:px-5">
        <p className="theme-text-primary flex items-center gap-2 text-base font-semibold">
          <Icon icon="lucide:languages" size={18} className="theme-icon-accent shrink-0" />
          Pick an item to review it here
        </p>
        <p className="theme-text-muted max-w-[62ch] text-sm">
          It opens with the English beside what readers see now, and Accept, Fine here, Edit and Skip in the dock.
        </p>
      </div>
    );
  }

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- J/K/A/U/E/F/S shortcuts for the roving-focus list; every action also has a button.
    <section aria-label="Waiting for review" className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(19rem,24rem)_minmax(0,1fr)] lg:items-start xl:gap-8" onKeyDown={onKeyDown}>
      <section ref={listRef} aria-labelledby={`inbox-list-${locale}`} className="scroll-mt-24 space-y-3 lg:sticky lg:top-24">
        <div className="flex items-center justify-between gap-3">
          <h3 id={`inbox-list-${locale}`} className="type-meta-label theme-text-muted">Waiting</h3>
          <div className="flex items-center gap-1">
            <p className="theme-text-muted text-xs tabular-nums" data-testid="inbox-summary">
              {!data ? "Loading" : data.total === 0 ? "No items" : `${data.total} ${data.total === 1 ? "item needs" : "items need"} a person`}
              {data && data.total > INBOX_PAGE_SIZE ? ` · showing ${offset + 1} to ${offset + data.items.length}` : ""}
              {skippedHere > 0 ? ` · ${skippedHere} skipped this session` : ""}
            </p>
            <Button type="button" variant="ghost" size="icon" className="-mr-2 size-8" aria-label="Refresh the waiting list" title="Refresh the waiting list" disabled={loading} aria-busy={loading || undefined} onClick={() => void load(offset, reason)}>
              <Icon icon="lucide:refresh-cw" size={14} className={loading ? "motion-safe:animate-spin" : undefined} />
            </Button>
          </div>
        </div>
        {data && !allClear ? (
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              <label htmlFor={`inbox-reason-${locale}`} className="theme-text-secondary block text-xs font-medium">Reason</label>
              <EditorSelect
                id={`inbox-reason-${locale}`}
                aria-label="Show items listed for"
                selectSize="sm"
                value={reason ?? ""}
                onChange={(event) => void load(0, (event.target.value || null) as InboxReason | null)}
                options={[
                  { value: "", label: `Every reason (${everything})` },
                  ...data.checked.map((check) => ({ value: check, label: `${INBOX_REASON_LABEL[check]} (${data.counts[check] ?? 0})` })),
                ]}
              />
            </div>
            {skippedHere > 0 ? <Button type="button" variant="ghost" size="sm" onClick={showSkipped}>Show skipped</Button> : null}
          </div>
        ) : null}

        {!data && !error ? <RowSkeletons rows={5} label="the waiting list" /> : null}
        {data && data.total === 0 && reason ? (
          <StateCard compact tone="neutral" icon="lucide:inbox" title={`Nothing listed for "${INBOX_REASON_LABEL[reason]}"`} description={`Checked ${INBOX_CHECK_LABEL[reason]}.`} actions={<Button variant="outline" size="sm" onClick={() => void load(0, null)}>Show every reason</Button>} />
        ) : data && data.total === 0 ? (
          <StateCard compact tone="success" icon="lucide:check-check" title="Nothing needs a person right now" description="The pane lists what was checked." />
        ) : data && visible.length === 0 && held.size > 0 && skippedHere === 0 ? null : data && visible.length === 0 ? (
          <StateCard compact tone="neutral" icon="lucide:inbox" title="Everything on this page is skipped" description="Skips last for this browser session." actions={<Button variant="outline" size="sm" onClick={showSkipped}>Show skipped</Button>} />
        ) : data ? (
          <ul aria-label="Items that need a person" className="theme-dev-link-list -mx-2.5 max-h-[min(calc(100dvh-16rem),720px)] overflow-y-auto overscroll-contain lg:pr-1">
            {visible.map((entry, index) => {
              const key = inboxItemKey(entry);
              const selected = index === current;
              return (
                // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex -- focus tracks the roving item the shortcuts act on; a click picks it.
                <li key={key} tabIndex={selected ? 0 : -1}
                  ref={(element) => { itemRefs.current[index] = element; }}
                  aria-current={selected ? "true" : undefined}
                  aria-label={`${INBOX_SCOPE_LABEL[entry.scope]}: ${entry.english}`}
                  data-inbox-item={key}
                  onFocus={() => setFocusIndex(index)}
                  onClick={() => pick(index, key)}
                  onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); pick(index, key); } }}
                  className={cn("theme-dev-link-row cursor-pointer space-y-1 rounded-control px-2.5 py-2.5", selected && "theme-dev-link-lead", focusRingClassName)}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Icon icon={SCOPE_ICON[entry.scope]} size={13} className="theme-text-faint shrink-0" />
                    <span className="theme-text-muted shrink-0 text-xs">{INBOX_SCOPE_LABEL[entry.scope]}</span>
                    <EditorStatusPill tone={REASON_TONE[entry.reason] ?? "warning"} inline>{INBOX_REASON_LABEL[entry.reason]}</EditorStatusPill>
                  </div>
                  <p className="theme-text-primary line-clamp-2 break-words text-sm">{entry.english}</p>
                  {entry.detail ? <p className="theme-text-muted line-clamp-1 break-words text-xs">{entry.detail}</p> : <p className="theme-text-faint truncate text-xs">{whereOf(entry)}</p>}
                </li>
              );
            })}
          </ul>
        ) : null}

        {data && data.total > INBOX_PAGE_SIZE ? (
          <nav className="flex flex-wrap items-center gap-2" aria-label="Waiting pages">
            <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => void load(offset - INBOX_PAGE_SIZE, reason)}>Previous items</Button>
            <Button variant="outline" size="sm" disabled={offset + INBOX_PAGE_SIZE >= data.total} onClick={() => void load(offset + INBOX_PAGE_SIZE, reason)}>Next items</Button>
          </nav>
        ) : null}

        {data && !allClear ? (
          <div className="space-y-1 pt-1">
            <EditorCheckbox label="Single-key shortcuts" checked={shortcutsOn} onChange={(event) => toggleShortcuts(event.target.checked)} />
            {shortcutsOn ? (
              <p className="theme-text-faint text-xs [@media(pointer:coarse)]:hidden">
                <kbd className="theme-dev-kbd">j</kbd> <kbd className="theme-dev-kbd">k</kbd> move, <kbd className="theme-dev-kbd">a</kbd> accept, <kbd className="theme-dev-kbd">?</kbd> every key
              </p>
            ) : (
              <p className="theme-text-faint text-xs">Letter keys do nothing here; use the buttons.</p>
            )}
          </div>
        ) : null}
      </section>

      <section ref={paneRef} aria-label={item ? `Review: ${item.english}` : "Review"} className={cn("min-w-0 scroll-mt-24 lg:sticky lg:top-24", !picked && !notice && !undoable && "max-lg:hidden")}>
        <EditorPanel className="overflow-visible">
          {paneBody}
          <PaneDock label="Decision">
            {liveRegion}
            {item && conflicts ? (
              <div role="status" className="theme-text-secondary space-y-2 text-sm">
                <p>This wording leaves out {conflicts.map(({ term, target }) => `${term} (${target})`).join(", ")} from the glossary.</p>
                <Button type="button" variant="outline" size="sm" disabled={busyHere} aria-label={`Fine here: accept without ${conflicts.map(({ term }) => term).join(", ")}`} onClick={() => accept(item, conflicts.map(({ term }) => term))}>Fine here</Button>
              </div>
            ) : null}
            {item ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {item.accept ? (
                    <Button type="button" variant="accent" size="sm" disabled={busyHere} aria-keyshortcuts="a" aria-busy={accepting === inboxItemKey(item) || undefined} onClick={() => accept(item)}>
                      {accepting === inboxItemKey(item) ? "Saving" : acceptLabel(item)}
                      {shortcutsOn ? <KeyCap>a</KeyCap> : null}
                    </Button>
                  ) : null}
                  {item.exception ? (
                    <Button type="button" variant={item.accept ? "outline" : "accent"} size="sm" disabled={busyHere} aria-keyshortcuts="f" onClick={() => fineHere(item)}>
                      Fine here{shortcutsOn ? <KeyCap>f</KeyCap> : null}
                    </Button>
                  ) : null}
                  <Button asChild variant={item.accept || item.exception ? "outline" : "accent"} size="sm">
                    <a href={item.href} aria-keyshortcuts="e" onClick={(event) => { if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey) { event.preventDefault(); onOpen(item.href); } }}>
                      Edit{shortcutsOn ? <KeyCap>e</KeyCap> : null}
                    </a>
                  </Button>
                  <Button type="button" variant="ghost" size="sm" aria-keyshortcuts="s" onClick={() => skip(item)}>
                    Skip{shortcutsOn ? <KeyCap>s</KeyCap> : null}
                  </Button>
                </div>
                <p className="theme-text-muted text-xs">{acceptMeans(item)}</p>
              </>
            ) : null}
          </PaneDock>
        </EditorPanel>
      </section>
    </section>
  );
}

function InboxItemDetail({ item, locale, position, onMove, onBack }: {
  item: InboxItem;
  locale: string;
  position: { index: number; total: number };
  onMove: (delta: number) => void;
  onBack: () => void;
}) {
  const pager = (
    <div className="flex items-center gap-1">
      <span className="theme-text-muted px-1 text-xs tabular-nums">{position.index + 1} of {position.total}</span>
      <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Previous item" aria-keyshortcuts="k" title="Previous item (k)" disabled={position.index <= 0} onClick={() => onMove(-1)}>
        <Icon icon="lucide:chevron-up" size={16} />
      </Button>
      <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Next item" aria-keyshortcuts="j" title="Next item (j)" disabled={position.index >= position.total - 1} onClick={() => onMove(1)}>
        <Icon icon="lucide:chevron-down" size={16} />
      </Button>
    </div>
  );
  return (
    <>
      <header className="theme-portal-rule space-y-3 border-b px-4 py-3.5 sm:px-5">
        <BackToList onBack={onBack}>{pager}</BackToList>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="theme-text-muted flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 text-sm">
            <Icon icon={SCOPE_ICON[item.scope]} size={14} className="theme-text-faint shrink-0" />
            <span className="theme-text-secondary font-medium">{INBOX_SCOPE_LABEL[item.scope]}</span>
            <span aria-hidden>·</span>
            <span className="break-words">{whereOf(item)}</span>
            <EditorStatusPill tone={REASON_TONE[item.reason] ?? "warning"} inline>{INBOX_REASON_LABEL[item.reason]}</EditorStatusPill>
          </div>
          <span className="hidden lg:contents">{pager}</span>
        </div>
      </header>
      {item.group ? <CheckGroupDetail group={item.group} locale={locale} /> : (
      <dl className="grid gap-x-6 gap-y-4 px-4 py-5 text-sm sm:px-5 md:grid-cols-2">
        <div className="min-w-0 space-y-1">
          <dt className="type-meta-label theme-text-muted">English</dt>
          <dd lang="en" className="theme-text-primary whitespace-pre-wrap break-words text-base leading-relaxed">{item.english}</dd>
        </div>
        <div className="min-w-0 space-y-1">
          <dt className="type-meta-label theme-text-muted">Readers see</dt>
          <dd lang={item.live ? locale : undefined} dir="auto" className="theme-text-primary whitespace-pre-wrap break-words text-base leading-relaxed">{item.live ?? <span lang="en" className="theme-text-faint">English (not translated yet)</span>}</dd>
        </div>
        {item.previous ? (
          <>
            {item.previous.english !== item.english ? (
              <div className="min-w-0 space-y-1 md:col-span-2">
                <dt className="type-meta-label theme-text-muted">English change since approval</dt>
                <dd lang="en" className="theme-text-secondary whitespace-pre-wrap break-words"><EnglishChange before={item.previous.english} after={item.english} /></dd>
              </div>
            ) : null}
            <div className="min-w-0 space-y-1 md:col-span-2">
              <dt className="type-meta-label theme-text-muted">Earlier approved wording</dt>
              <dd lang={locale} dir="auto" className="theme-text-primary whitespace-pre-wrap break-words">{item.previous.target}</dd>
            </div>
          </>
        ) : null}
        {item.terms?.length ? (
          <div className="min-w-0 space-y-1 md:col-span-2">
            <dt className="type-meta-label theme-text-muted">Glossary since approval</dt>
            <dd className="theme-text-secondary">
              <ul className="space-y-0.5">
                {item.terms.map((move) => (
                  <li key={move.term} className="break-words">
                    <span lang="en" className="theme-text-primary">{move.term}</span>
                    <span className="theme-text-faint">: </span>
                    {move.before === null && move.beforeRecorded ? <span className="theme-text-faint">not in the glossary</span> : move.before === null ? <span className="theme-text-faint">earlier rendering not recorded</span> : <span lang={locale} dir="auto">{move.before}</span>}
                    <span className="theme-text-faint"> now </span>
                    {move.after === null ? <span className="theme-text-faint">removed</span> : <span lang={locale} dir="auto">{move.after}</span>}
                    {move.before !== null && move.before === move.after ? <span className="theme-text-faint"> (variants or note changed)</span> : null}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        ) : null}
        {item.glossary?.length ? (
          <div className="min-w-0 space-y-1 md:col-span-2">
            <dt className="type-meta-label theme-text-muted">Glossary rows involved</dt>
            <dd className="theme-text-secondary">
              <ul className="space-y-0.5">
                {item.glossary.map((row) => (
                  <li key={row.term} className="break-words">
                    <a href={row.href} lang="en" className="theme-text-primary underline decoration-dotted underline-offset-2">{row.term}</a>
                    <span className="theme-text-faint">: </span>
                    <span lang={locale} dir="auto">{[row.target, ...row.variants].join(" / ")}</span>
                    <span className="theme-text-faint">{` (earlier used ${row.earlier ?? "none"}, now ${row.next ?? "none"})`}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        ) : null}
        {item.suggestion ? (
          <div className="min-w-0 space-y-1 md:col-span-2">
            <dt className="type-meta-label theme-text-muted">Suggestion</dt>
            <dd lang={locale} dir="auto" className="theme-text-primary whitespace-pre-wrap break-words rounded-control bg-[var(--editor-panel-bg-subtle)] px-3 py-2 text-base">{item.suggestion}</dd>
          </div>
        ) : null}
        {item.detail ? (
          <div className="min-w-0 space-y-1 md:col-span-2">
            <dt className="type-meta-label theme-text-muted">Found</dt>
            <dd className="theme-text-secondary whitespace-pre-wrap break-words">{item.detail}</dd>
          </div>
        ) : null}
        {item.origin ? (
          <div className="min-w-0 space-y-1">
            <dt className="type-meta-label theme-text-muted">Written by</dt>
            <dd className="theme-text-secondary break-words" title={`${item.origin.model} · run ${item.origin.runId.slice(0, 8)} · prompt ${item.origin.promptVersion}`}>Machine</dd>
          </div>
        ) : null}
      </dl>
      )}
    </>
  );
}
