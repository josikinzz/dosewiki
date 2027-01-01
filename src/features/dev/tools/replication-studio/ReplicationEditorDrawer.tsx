"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ExpandIndicator } from "@/components/common/ExpandButton";
import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  EditorField,
  EditorPanel,
  EditorSelect,
  EditorStatusPill,
  Notice,
  useConfirm,
  useUnsavedWork,
  type DevShortcut,
} from "@/features/dev/components";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { isReplicationSourceUrl, replicationProvenanceGaps } from "@/types/replications";

import { publicationSummary, SelectedWorks } from "./SelectedWorks";
import type { StudioFeedback } from "./useReplicationCorpus";
import { EffectTagInput } from "./EffectTagInput";
import { ReplicationMediaPreview, ReplicationThumb } from "./ReplicationThumb";
import {
  NO_EFFECT_KEY,
  RIGHTS_STATUS_LABELS,
  STUDIO_SETTABLE_RIGHTS,
  isUnpublished,
  type StudioEffectOption,
  type StudioRightsStatus,
  type StudioRole,
  type StudioRow,
} from "./replicationStudioModel";

export type SingleEditDraft = {
  title: string;
  artist: string;
  role: StudioRole;
  effect_slug: string | null;
  credit_line: string | null;
  effect_tags: string[];
  rights_status?: StudioRightsStatus | null;
  source_url?: string | null;
};

export type BulkEdit = {
  effectSlug?: string;
  artist?: string;
  role?: StudioRole;
  addEffectTags?: string[];
  rightsStatus?: StudioRightsStatus;
  sourceUrl?: string;
  creditLine?: string;
  publish?: true;
};

export type ReplicationEditorDrawerProps = {
  selected: readonly StudioRow[];
  effects: readonly StudioEffectOption[];
  artists: readonly string[];
  busy: boolean;
  placement: "column" | "sheet";
  hiddenIds: ReadonlySet<string>;
  onReturnFocus: () => void;
  feedback: StudioFeedback | null;
  onDismissFeedback: () => void;
  onSaveSingle: (row: StudioRow, draft: SingleEditDraft) => void;
  onApplyBulk: (rows: readonly StudioRow[], edit: BulkEdit) => Promise<boolean> | void;
  onPublish?: (rows: readonly StudioRow[]) => Promise<boolean> | void;
  onDeselect: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onOpenPlacement?: (row: StudioRow) => void;
};

const ROLE_OPTIONS: StudioRole[] = ["replication", "figure"];

export function draftOf(row: StudioRow): SingleEditDraft {
  return {
    title: row.title,
    artist: row.artist,
    role: row.role,
    effect_slug: row.effect_slug,
    credit_line: row.credit_line,
    effect_tags: [...row.effect_tags],
    rights_status: row.rights_status ?? null,
    source_url: row.source_url ?? null,
  };
}

const RIGHTS_HELP =
  "Explicit license, permission granted and public domain need license or permission details; record those with the rights metadata scripts.";

function rightsOptions(current: StudioRightsStatus | null | undefined, unchanged?: string) {
  const statuses: StudioRightsStatus[] = [...STUDIO_SETTABLE_RIGHTS];
  if (current && !statuses.includes(current)) statuses.push(current);
  return [
    ...(unchanged !== undefined ? [{ value: "", label: unchanged }] : []),
    ...statuses.map((status) => ({ value: status, label: RIGHTS_STATUS_LABELS[status] })),
  ];
}

function sourceError(value: string | null | undefined): string | undefined {
  return value?.trim() && !isReplicationSourceUrl(value)
    ? "Enter a full address that starts with https:// or http://."
    : undefined;
}

function provenanceNeeds(row: Pick<StudioRow, "rights_status" | "source_url">): string | null {
  const gaps = replicationProvenanceGaps(row);
  if (gaps.length === 0) return null;
  return gaps.map((gap) => (gap === "rights" ? "a known rights status" : "a source")).join(" and ");
}

function draftsEqual(a: SingleEditDraft, b: SingleEditDraft): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

const ROLE_HELP =
  "A replication recreates an experience. A figure is an explanatory diagram or illustration; figures stay out of galleries and showcases.";

function RolePills({
  value,
  onChange,
  includeUnchanged = false,
}: {
  value: StudioRole | "";
  onChange: (role: StudioRole | "") => void;
  includeUnchanged?: boolean;
}) {
  const options: (StudioRole | "")[] = includeUnchanged ? ["", ...ROLE_OPTIONS] : ROLE_OPTIONS;
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((option) => (
        <Button
          key={option || "unchanged"}
          type="button"
          size="pill"
          variant="secondary" shape="pill" selected={option === value}
          aria-pressed={option === value}
          onClick={() => onChange(option)}
        >
          {option === "" ? "Unchanged" : option === "figure" ? "Figure" : "Replication"}
        </Button>
      ))}
    </div>
  );
}

export function ReplicationSingleEditor({
  row,
  effects,
  artists,
  busy,
  onSave,
  onDraftChange,
  showRights = true,
  saveLabel = "Save",
  value,
  showPreview = true,
  showActions = true,
}: {
  row: StudioRow;
  effects: readonly StudioEffectOption[];
  artists: readonly string[];
  busy: boolean;
  onSave: (row: StudioRow, draft: SingleEditDraft) => void;
  onDraftChange?: (draft: SingleEditDraft, dirty: boolean) => void;
  showRights?: boolean;
  saveLabel?: string;
  value?: SingleEditDraft;
  showPreview?: boolean;
  showActions?: boolean;
}) {
  const [localDraft, setLocalDraft] = useState<SingleEditDraft>(() => draftOf(row));
  const draft = value ?? localDraft;
  const setDraft = (next: SingleEditDraft) => {
    setLocalDraft(next);
    onDraftChange?.(next, !draftsEqual(next, draftOf(row)));
  };

  useEffect(() => {
    setLocalDraft(draftOf(row));
  }, [row]);

  const effectOptions = useMemo(
    () => [
      { value: NO_EFFECT_KEY, label: "No owning effect" },
      ...effects.map((effect) => ({ value: effect.slug, label: effect.name })),
    ],
    [effects],
  );

  return (
    <div className="space-y-4">
      {showPreview ? <ReplicationThumb row={row} className="aspect-[4/3]" /> : null}

      <EditorField label="Title" htmlFor="studio-title">
        <Input
          id="studio-title"
          inputSize="sm"
          value={draft.title}
          onChange={(event) => setDraft({ ...draft, title: event.target.value })}
        />
      </EditorField>

      <EditorField label="Artist" htmlFor="studio-artist">
        <Input
          id="studio-artist"
          inputSize="sm"
          list="studio-artist-list"
          value={draft.artist}
          onChange={(event) => setDraft({ ...draft, artist: event.target.value })}
        />
      </EditorField>
      <datalist id="studio-artist-list">
        {artists.map((artist) => (
          <option key={artist} value={artist} />
        ))}
      </datalist>

      <EditorField label="Primary effect" htmlFor="studio-effect">
        <EditorSelect
          id="studio-effect"
          value={draft.effect_slug ?? NO_EFFECT_KEY}
          options={effectOptions}
          onChange={(event) =>
            setDraft({
              ...draft,
              effect_slug: event.target.value === NO_EFFECT_KEY ? null : event.target.value,
            })
          }
        />
      </EditorField>

      <EditorField label="Role" description={ROLE_HELP}>
        <RolePills value={draft.role} onChange={(role) => setDraft({ ...draft, role: (role || "replication") as StudioRole })} />
      </EditorField>

      <EditorField
        label="Other effects shown"
        htmlFor="studio-tags"
        description="Everything else this work depicts. Stored on the row; no public page reads them yet."
      >
        <EffectTagInput
          id="studio-tags"
          value={draft.effect_tags}
          options={effects}
          onChange={(next) => setDraft({ ...draft, effect_tags: next })}
        />
      </EditorField>

      <section aria-label="Provenance" className="space-y-4 border-t border-[color:var(--editor-panel-border)] pt-4">
        <h4 className="theme-text-secondary text-sm font-medium">Provenance</h4>
        {showRights ? (
          <EditorField label="Rights status" htmlFor="studio-rights" description={RIGHTS_HELP}>
            <EditorSelect
              id="studio-rights"
              value={draft.rights_status ?? "unknown"}
              options={rightsOptions(row.rights_status)}
              onChange={(event) =>
                setDraft({ ...draft, rights_status: event.target.value as StudioRightsStatus })
              }
            />
          </EditorField>
        ) : null}

        <EditorField label="Source" htmlFor="studio-source" error={sourceError(draft.source_url)}>
          <Input
            id="studio-source"
            inputSize="sm"
            type="url"
            placeholder="https://"
            value={draft.source_url ?? ""}
            onChange={(event) => setDraft({ ...draft, source_url: event.target.value || null })}
          />
        </EditorField>

        <EditorField label="Credit line" htmlFor="studio-credit">
          <Textarea
            id="studio-credit"
            rows={2}
            placeholder="As it should appear beside the work"
            value={draft.credit_line ?? ""}
            onChange={(event) => setDraft({ ...draft, credit_line: event.target.value })}
          />
        </EditorField>
      </section>

      {showActions ? (
        <div className="flex items-center gap-2">
          <Button type="button" variant="accent" disabled={busy} onClick={() => onSave(row, draft)}>
            {saveLabel}
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => setDraft(draftOf(row))}>
            Revert
          </Button>
        </div>
      ) : null}
    </div>
  );
}

type BulkState = {
  effectSlug: string;
  artist: string;
  role: StudioRole | "";
  addTags: string[];
  rightsStatus: StudioRightsStatus | "";
  sourceUrl: string;
  creditLine: string;
};

const EMPTY_BULK: BulkState = {
  effectSlug: "",
  artist: "",
  role: "",
  addTags: [],
  rightsStatus: "",
  sourceUrl: "",
  creditLine: "",
};

function bulkEditOf(state: BulkState): BulkEdit {
  return {
    effectSlug: state.effectSlug || undefined,
    artist: state.artist.trim() || undefined,
    role: state.role || undefined,
    addEffectTags: state.addTags.length > 0 ? state.addTags : undefined,
    rightsStatus: state.rightsStatus || undefined,
    sourceUrl: state.sourceUrl.trim() || undefined,
    creditLine: state.creditLine.trim() || undefined,
  };
}

function bulkChangeLines(edit: BulkEdit, effects: readonly StudioEffectOption[]): string[] {
  const name = (slug: string) => effects.find((effect) => effect.slug === slug)?.name ?? slug;
  const lines: string[] = [];
  if (edit.effectSlug) lines.push(`Effect: ${name(edit.effectSlug)}`);
  if (edit.artist) lines.push(`Artist: ${edit.artist}`);
  if (edit.role) lines.push(`Role: ${edit.role === "figure" ? "Figure" : "Replication"}`);
  if (edit.addEffectTags) lines.push(`Add effects shown: ${edit.addEffectTags.map(name).join(", ")}`);
  if (edit.rightsStatus) lines.push(`Rights status: ${RIGHTS_STATUS_LABELS[edit.rightsStatus]}`);
  if (edit.sourceUrl) lines.push(`Source: ${edit.sourceUrl}`);
  if (edit.creditLine) lines.push(`Credit line: ${edit.creditLine}`);
  return lines;
}

function BulkFields({
  rows,
  effects,
  artists,
  value,
  onChange,
}: {
  rows: readonly StudioRow[];
  effects: readonly StudioEffectOption[];
  artists: readonly string[];
  value: BulkState;
  onChange: (next: BulkState) => void;
}) {
  const effectOptions = useMemo(
    () => [
      { value: "", label: "Leave unchanged" },
      ...effects.map((effect) => ({ value: effect.slug, label: effect.name })),
    ],
    [effects],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {rows.slice(0, 11).map((row) => (
          <ReplicationThumb key={row.id} row={row} showGlyph={false} className="size-12" />
        ))}
        {rows.length > 11 ? (
          <span className="theme-text-faint flex size-12 items-center justify-center rounded-control border border-[color:var(--editor-panel-border)] font-mono text-xs">
            +{rows.length - 11}
          </span>
        ) : null}
      </div>

      <EditorField label="Set effect for all" htmlFor="studio-bulk-effect">
        <EditorSelect
          id="studio-bulk-effect"
          value={value.effectSlug}
          options={effectOptions}
          onChange={(event) => onChange({ ...value, effectSlug: event.target.value })}
        />
      </EditorField>

      <EditorField label="Set artist for all" htmlFor="studio-bulk-artist">
        <Input
          id="studio-bulk-artist"
          inputSize="sm"
          list="studio-artist-list"
          placeholder="Leave unchanged"
          value={value.artist}
          onChange={(event) => onChange({ ...value, artist: event.target.value })}
        />
      </EditorField>
      <datalist id="studio-artist-list">
        {artists.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      <EditorField label="Set role for all" description={ROLE_HELP}>
        <RolePills value={value.role} onChange={(role) => onChange({ ...value, role })} includeUnchanged />
      </EditorField>

      <EditorField
        label="Add effects shown to all"
        htmlFor="studio-bulk-tags"
        description="Added, never replaced: the works in a selection rarely depict the same things."
      >
        <EffectTagInput
          id="studio-bulk-tags"
          value={value.addTags}
          options={effects}
          onChange={(addTags) => onChange({ ...value, addTags })}
        />
      </EditorField>

      <section aria-label="Provenance" className="space-y-4 border-t border-[color:var(--editor-panel-border)] pt-4">
        <h4 className="theme-text-secondary text-sm font-medium">Provenance</h4>
        <EditorField label="Set rights status for all" htmlFor="studio-bulk-rights" description={RIGHTS_HELP}>
          <EditorSelect
            id="studio-bulk-rights"
            value={value.rightsStatus}
            options={rightsOptions(null, "Leave unchanged")}
            onChange={(event) =>
              onChange({ ...value, rightsStatus: event.target.value as StudioRightsStatus | "" })
            }
          />
        </EditorField>
        <EditorField
          label="Set source for all"
          htmlFor="studio-bulk-source"
          error={sourceError(value.sourceUrl)}
        >
          <Input
            id="studio-bulk-source"
            inputSize="sm"
            type="url"
            placeholder="Leave unchanged"
            value={value.sourceUrl}
            onChange={(event) => onChange({ ...value, sourceUrl: event.target.value })}
          />
        </EditorField>
        <EditorField label="Set credit line for all" htmlFor="studio-bulk-credit">
          <Input
            id="studio-bulk-credit"
            inputSize="sm"
            placeholder="Leave unchanged"
            value={value.creditLine}
            onChange={(event) => onChange({ ...value, creditLine: event.target.value })}
          />
        </EditorField>
      </section>
    </div>
  );
}

export const REPLICATION_STUDIO_SHORTCUTS: readonly DevShortcut[] = [
  { keys: "/", label: "search" },
  { keys: "← ↑ → ↓", label: "move through the grid" },
  { keys: "Shift + arrow", label: "extend the selection" },
  { keys: "Esc", label: "clear the selection" },
  { keys: "Shift + click", label: "select a range" },
  { keys: "Ctrl / ⌘ + click", label: "add or remove one" },
];

export function KeyboardHints() {
  return (
    <ul className="space-y-1.5">
      {REPLICATION_STUDIO_SHORTCUTS.map(({ keys: key, label: description }) => (
        <li key={key} className="flex items-center gap-2 text-sm">
          <kbd className="theme-dev-kbd">{key}</kbd>
          <span className="theme-text-faint">{description}</span>
        </li>
      ))}
    </ul>
  );
}

function useSingleDraft(row: StudioRow | null) {
  const [draft, setDraft] = useState<SingleEditDraft | null>(() => (row ? draftOf(row) : null));
  const previous = useRef<StudioRow | null>(row);

  useEffect(() => {
    const before = previous.current;
    previous.current = row;
    if (!row) {
      setDraft(null);
      return;
    }
    setDraft((current) => {
      if (!current || !before || before.id !== row.id) return draftOf(row);
      const wasClean = draftsEqual(current, draftOf(before));
      const saved = draftsEqual(current, draftOf(row));
      return wasClean || saved ? draftOf(row) : current;
    });
  }, [row]);

  const dirty = Boolean(row && draft && !draftsEqual(draft, draftOf(row)));
  return { draft, setDraft, dirty };
}

export function ReplicationEditorDrawer({
  selected,
  effects,
  artists,
  busy,
  placement,
  hiddenIds,
  onReturnFocus,
  feedback,
  onDismissFeedback,
  onSaveSingle,
  onApplyBulk,
  onPublish,
  onDeselect,
  onDirtyChange,
  onOpenPlacement,
}: ReplicationEditorDrawerProps) {
  const single = selected.length === 1 ? selected[0] : null;
  const { draft, setDraft, dirty } = useSingleDraft(single);
  const [previewOpen, setPreviewOpen] = useState(placement === "column" || single?.type === "audio");
  const [hintsOpen, setHintsOpen] = useState(false);
  const [bulk, setBulk] = useState(EMPTY_BULK);
  const resetBulk = () => setBulk(EMPTY_BULK);
  const bulkDirty = selected.length > 1 && bulkChangeLines(bulkEditOf(bulk), []).length > 0;
  const { confirm, dialog } = useConfirm();

  const anyDirty = dirty || bulkDirty;
  useEffect(() => {
    onDirtyChange?.(anyDirty);
  }, [anyDirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  useUnsavedWork({
    kind: "discard-only",
    because: "Review and save these replication changes from the tool.",
    id: "replications/inspector",
    tab: "replications",
    label: `Replications: ${single?.title ?? "open work"}`,
    dirty,
    discard: () => {
      if (single) setDraft(draftOf(single));
    },
  });
  useUnsavedWork({
    kind: "discard-only",
    because: "Review and save these replication changes from the tool.",
    id: "replications/bulk",
    tab: "replications",
    label: `Replications: bulk edit of ${selected.length} works`,
    dirty: bulkDirty,
    discard: resetBulk,
  });

  const unpublished = selected.filter(isUnpublished);
  const publishable = unpublished.filter((row) => replicationProvenanceGaps(row).length === 0);
  const requestPublish = (targets: readonly StudioRow[]) => {
    if (!onPublish || targets.length === 0) return;
    const count = targets.length;
    confirm({
      title: count === 1 ? `Publish ${targets[0].title || targets[0].slug}?` : `Publish ${count} works?`,
      description: "Publishing puts these works on the public site: their effect galleries, permalinks and the replication collections.",
      confirmLabel: count === 1 ? "Publish" : `Publish ${count}`,
      affected: targets.map((row) => row.title || row.slug),
      onConfirm: async () => {
        await onPublish(targets);
      },
    });
  };
  const bulkSourceInvalid = Boolean(sourceError(bulk.sourceUrl));

  const requestApplyBulk = () => {
    const targets = selected;
    const edit = bulkEditOf(bulk);
    const count = targets.length;
    confirm({
      title: `Apply to ${count} works?`,
      description: (
        <>
          <span className="block">{publicationSummary(targets)}</span>
          {hiddenIds.size > 0 ? <span className="block">{hiddenIds.size} hidden by filters.</span> : null}
          {bulkChangeLines(edit, effects).map((line) => (
            <span key={line} className="theme-text-primary block font-medium wrap-anywhere">
              {line}
            </span>
          ))}
        </>
      ),
      confirmLabel: `Apply to ${count}`,
      body: <SelectedWorks rows={targets} hiddenIds={hiddenIds} />,
      onConfirm: async () => {
        const applied = await onApplyBulk(targets, edit);
        if (applied) resetBulk();
      },
    });
  };

  const title = selected.length === 0
    ? "Nothing selected"
    : single
      ? single.title || "Untitled"
      : `${selected.length} selected`;

  // The dialog portals its controls. Keep draft hooks above that boundary and
  // transfer the active field (including its caret) when the controls move.
  const panel = useRef<HTMLDivElement | null>(null);
  const focus = useRef<{ selector: string; index: number; start?: number | null; end?: number | null } | null>(null);
  const attachPanel = useCallback((node: HTMLDivElement | null) => {
    const active = document.activeElement;
    if (!node && active instanceof HTMLElement && panel.current?.contains(active)) {
      const selector = active.id ? `#${CSS.escape(active.id)}` : active.tagName.toLowerCase();
      const index = Array.from(panel.current.querySelectorAll(selector)).indexOf(active);
      focus.current = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement
        ? { selector, index, start: active.selectionStart, end: active.selectionEnd }
        : { selector, index };
    }
    panel.current = node;
    if (node && focus.current) {
      const { selector, index, start, end } = focus.current;
      focus.current = null;
      const target = node.querySelectorAll<HTMLElement>(selector)[index];
      target?.focus();
      if (start != null && end != null && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
        target.setSelectionRange(start, end);
      }
    }
  }, []);

  const editor = (
    <EditorPanel
      ref={attachPanel}
      data-studio-inspector=""
      aria-label="Inspector"
      role="region"
      className={cn(
        "flex min-h-0 flex-col overflow-hidden",
        placement === "column" ? "h-full" : "h-full rounded-none border-0 bg-transparent shadow-none",
      )}
    >
      <header className="flex items-start gap-3 border-b border-[color:var(--editor-panel-border)] px-4 py-3">
        {single ? (
          <button
            type="button"
            aria-expanded={previewOpen}
            aria-label={previewOpen ? "Hide the large preview" : "Show a large preview"}
            onClick={() => setPreviewOpen((open) => !open)}
            className="shrink-0 rounded-control"
          >
            <ReplicationThumb row={single} showGlyph={false} className="h-12 w-16" />
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          <h3 className="theme-text-primary truncate font-display text-base font-semibold leading-6">
            {title}
          </h3>
          {single ? (
            <div className="theme-text-faint flex min-w-0 items-center gap-2 text-xs">
              <span className="truncate font-mono" title="The slug is the public URL and the gallery-order key; rename it with the replication maintenance scripts.">
                {single.slug}
              </span>
              <Badge variant="secondary" className="shrink-0">{single.format}</Badge>
              {isUnpublished(single) ? (
                <Badge variant="outline" className="shrink-0">Unpublished</Badge>
              ) : null}
            </div>
          ) : selected.length === 0 ? (
            <p className="theme-text-faint text-xs">Select a work to edit it. Use Upload or drop files anywhere.</p>
          ) : (
            <p className="theme-text-secondary text-xs">
              {hiddenIds.size > 0 ? `${hiddenIds.size} hidden by filters. ` : null}
              Blank fields leave existing values unchanged.
            </p>
          )}
        </div>
        {selected.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="-mr-1 size-8"
            data-inspector-close=""
            aria-label={placement === "sheet" ? "Close the inspector" : "Clear the selection"}
            title="Esc"
            onClick={onDeselect}
          >
            <Icon icon="lucide:x" size={16} />
          </Button>
        ) : null}
      </header>

      {placement === "sheet" && feedback ? (
        <div className="max-h-[25%] overflow-y-auto">
          <Notice placement="inline" tone={feedback.tone} dismiss={onDismissFeedback}>{feedback.message}</Notice>
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        {selected.length === 0 ? (
          <div className="space-y-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={hintsOpen}
              aria-controls="studio-inspector-hints"
              onClick={() => setHintsOpen((open) => !open)}
            >
              <Icon icon="lucide:keyboard" size={16} />
              Keyboard shortcuts
              <ExpandIndicator isExpanded={hintsOpen} />
            </Button>
            {hintsOpen ? (
              <div id="studio-inspector-hints">
                <KeyboardHints />
              </div>
            ) : null}
          </div>
        ) : single && draft ? (
          <div className="space-y-6">
            {previewOpen ? <ReplicationMediaPreview row={single} /> : null}
            <ReplicationSingleEditor
              row={single}
              effects={effects}
              artists={artists}
              busy={busy}
              value={draft}
              onDraftChange={(next) => setDraft(next)}
              onSave={onSaveSingle}
              showPreview={false}
              showActions={false}
            />
            {isUnpublished(single) ? (
              <section aria-label="Publication" className="space-y-2 border-t border-[color:var(--editor-panel-border)] pt-4">
                <h4 className="theme-text-secondary text-sm font-medium">Unpublished</h4>
                <p className="theme-text-faint text-sm">
                  No public page shows this work yet. It can publish once its rights status is known and its source is set.
                </p>
                {provenanceNeeds(single) ? (
                  <p className="theme-text-secondary text-sm">Publishing is blocked: it needs {provenanceNeeds(single)}.</p>
                ) : dirty ? (
                  <p className="theme-text-secondary text-sm">Save your changes before publishing.</p>
                ) : null}
                <Button
                  type="button"
                  variant="accent"
                  size="sm"
                  disabled={busy || dirty || Boolean(provenanceNeeds(single)) || !onPublish}
                  onClick={() => requestPublish([single])}
                >
                  Publish
                </Button>
              </section>
            ) : null}
            {onOpenPlacement ? (
              <section className="space-y-2 border-t border-[color:var(--editor-panel-border)] pt-4">
                <h4 className="theme-text-secondary text-sm font-medium">Drug articles</h4>
                <p className="theme-text-faint text-sm">
                  Which drug articles show this work, and in what order, is curated in Showcases.
                </p>
                <Button type="button" variant="secondary" size="sm" onClick={() => onOpenPlacement(single)}>
                  <Icon icon="lucide:images" size={16} />
                  Manage in Showcases
                </Button>
              </section>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            <details className="text-sm">
              <summary className="theme-focus-ring cursor-pointer">
                Show selected works
              </summary>
              <SelectedWorks rows={selected} hiddenIds={hiddenIds} />
            </details>
            <BulkFields rows={selected} effects={effects} artists={artists} value={bulk} onChange={setBulk} />
            {unpublished.length > 0 ? (
              <section aria-label="Publication" className="space-y-1 border-t border-[color:var(--editor-panel-border)] pt-4">
                <h4 className="theme-text-secondary text-sm font-medium">
                  {unpublished.length} unpublished
                </h4>
                <p className="theme-text-faint text-sm">
                  {publishable.length === unpublished.length
                    ? "Every unpublished work here has a known rights status and a source, so all can publish."
                    : `${unpublished.length - publishable.length} of ${unpublished.length} still need a known rights status or a source; Publish skips them. Apply provenance first, then publish.`}
                </p>
              </section>
            ) : null}
          </div>
        )}
      </div>

      {single && draft ? (
        <footer className="flex items-center gap-2 border-t border-[color:var(--editor-panel-border)] px-4 py-3">
          <Button
            type="button"
            variant={isUnpublished(single) ? "secondary" : "accent"}
            size="sm"
            disabled={busy || !dirty || Boolean(sourceError(draft.source_url))}
            onClick={() => onSaveSingle(single, draft)}
          >
            {busy ? "Saving" : "Save"}
          </Button>
          <Button type="button" variant="ghost" size="sm" disabled={busy || !dirty} onClick={() => setDraft(draftOf(single))}>
            Revert
          </Button>
          <span className="flex-1" />
          <EditorStatusPill tone={dirty ? "warning" : "neutral"}>
            {dirty ? "Unsaved changes" : "Saved"}
          </EditorStatusPill>
        </footer>
      ) : selected.length > 1 ? (
        <footer className="flex flex-wrap items-center gap-2 border-t border-[color:var(--editor-panel-border)] px-4 py-3">
          <Button
            type="button"
            variant="accent"
            size="sm"
            disabled={busy || !bulkDirty || bulkSourceInvalid}
            onClick={requestApplyBulk}
          >
            Apply to {selected.length}
          </Button>
          {unpublished.length > 0 && onPublish ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy || bulkDirty || publishable.length === 0}
              onClick={() => requestPublish(publishable)}
            >
              Publish {publishable.length}
            </Button>
          ) : null}
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onDeselect}>
            Deselect
          </Button>
        </footer>
      ) : null}
    </EditorPanel>
  );

  return (
    <>
      {placement === "sheet" ? (
        <Dialog open onOpenChange={(open) => { if (!open) onDeselect(); }}>
          <DialogContent
            showClose={false}
            aria-describedby={undefined}
            className="theme-replication-sheet inset-y-0 right-0 left-auto block h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 overflow-hidden rounded-none border-0 border-l p-0 sm:w-[26rem]"
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              panel.current?.querySelector<HTMLElement>("[data-inspector-close]")?.focus();
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (!panel.current) onReturnFocus();
            }}
            onEscapeKeyDown={(event) => {
              // Radix listens in capture, before the combobox can consume Escape.
              if (event.target instanceof Element && event.target.matches('[role="combobox"][aria-expanded="true"]')) {
                event.preventDefault();
              }
            }}
          >
            <DialogTitle className="sr-only">Inspector · {title}</DialogTitle>
            {editor}
          </DialogContent>
        </Dialog>
      ) : editor}
      {dialog}
    </>
  );
}
