import { useRef } from "react";
import { HighlightedText } from "@/components/common/HighlightedText";
import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { TOUCH_HALO_Y } from "@/components/ui/touchTargets";
import { EditorList, EditorListRow, EditorPanel, EditorStatusPill, SaveLine } from "@/features/dev/components";
import { cn } from "@/lib/utils";
import { COPY_PUBLISH_SAVE_COPY } from "./CopyBlockPane";
import { copyBlockFlavorLabel, copySearchExcerpt, type CopyStudioBlock } from "./copyStudioUtils";

export function SectionChoices({
  sections,
  value,
  onChange,
}: {
  sections: readonly { value: string; count: number }[];
  value: string;
  onChange: (section: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Copy sections"
      className="grid grid-cols-3 gap-1 rounded-card border border-[color:var(--editor-panel-border)] bg-[var(--editor-panel-bg-subtle)] p-1"
    >
      {sections.map((section) => {
        const selected = section.value === value;
        return (
          <Button
            key={section.value}
            type="button"
            variant="secondary" shape="pill" selected={selected}
            size="pill"
            aria-pressed={selected}
            onClick={() => onChange(section.value)}
            className={cn("h-auto min-h-9 w-full flex-col gap-0 rounded-control px-1.5 py-1 leading-tight [@media(pointer:coarse)]:min-h-11", TOUCH_HALO_Y)}
          >
            <span className="text-xs font-medium">{section.value}</span>
            <span className={cn("text-xs tabular-nums", selected ? "opacity-80" : "theme-text-faint")}>
              <span className="sr-only">, </span>
              {section.count}
            </span>
          </Button>
        );
      })}
    </div>
  );
}

export function CopyStudioResults({
  blocks, selectedKey, onSelect, dirty, isPending, query, editedOnly, placeOf, onClear,
}: {
  blocks: readonly CopyStudioBlock[];
  selectedKey: string | null;
  onSelect: (key: string, enter: boolean) => void;
  dirty: boolean;
  isPending: (key: string) => boolean;
  query: string;
  editedOnly: boolean;
  placeOf?: (block: CopyStudioBlock) => string;
  onClear: () => void;
}) {
  // EditorList sends both arrow navigation and clicks through the same callback.
  const keyboard = useRef(false);
  if (query && !blocks.length) {
    return (
      <p className="theme-text-muted wrap-anywhere text-sm">
        No {editedOnly ? "edited " : ""}block matches “{query}”.{" "}
        <Button type="button" variant="link" size="auto" className={cn("text-sm", TOUCH_HALO_Y)} onClick={onClear}>
          Clear the search
        </Button>
      </p>
    );
  }
  return (
    <div
      className="[&_[role=listbox]]:scroll-mt-24"
      onClickCapture={() => { keyboard.current = false; }}
      onKeyDownCapture={(event) => {
        keyboard.current = true;
        if (event.key === "Enter" && selectedKey && blocks.some((block) => block.key === selectedKey)) {
          event.preventDefault();
          onSelect(selectedKey, true);
        }
      }}
    >
      <EditorList
        label="Copy blocks"
        items={blocks}
        getKey={(block) => block.key}
        selectedKey={selectedKey}
        onSelect={(key) => onSelect(key, !keyboard.current)}
        estimateRowHeight={64}
        maxHeight="clamp(12rem, 100dvh - 26rem, 640px)"
        emptyText={editedOnly ? "No blocks have been edited yet." : "No copy blocks in this group."}
        renderItem={(block, { selected }) => (
          <CopyBlockRowView
            block={block}
            active={selected}
            dirty={selected && dirty}
            pending={isPending(block.key)}
            query={query}
            place={placeOf?.(block)}
          />
        )}
      />
    </div>
  );
}

function CopyBlockRowView({
  block,
  active,
  dirty,
  pending,
  query,
  place,
}: {
  block: CopyStudioBlock;
  active: boolean;
  dirty: boolean;
  pending: boolean;
  query: string;
  place?: string;
}) {
  const flavor = copyBlockFlavorLabel(block.flavor);
  const excerpt = query ? copySearchExcerpt(block, query) : null;
  return (
    <EditorListRow active={active} className="min-h-[3.75rem] py-2" data-copy-key={block.key}>
      <span className="min-w-0 flex-1 space-y-0.5">
        <span className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
          <span className={cn("min-w-0 wrap-anywhere text-sm font-medium", active ? "theme-accent-heading" : "theme-text-primary")}>
            {query ? <HighlightedText text={block.label} query={query} /> : block.label}
          </span>
          <span className="flex flex-wrap items-center gap-1">
            {dirty ? (
              <span className="theme-text-muted flex items-center gap-1.5 text-xs">
                <span className="sr-only">, </span>
                <span aria-hidden className="theme-dev-unsaved-dot inline-block size-1.5 rounded-full" />
                <span>Unsaved</span>
              </span>
            ) : null}
            {flavor ? (
              <EditorStatusPill tone="neutral" inline>
                <span className="sr-only">, </span>
                {flavor}
              </EditorStatusPill>
            ) : null}
            {block.source === "data" ? (
              <EditorStatusPill tone="info" inline>
                <span className="sr-only">, </span>
                Edited
              </EditorStatusPill>
            ) : null}
            {pending ? (
              <EditorStatusPill tone="neutral" inline>
                <span className="sr-only">, </span>
                Pending
              </EditorStatusPill>
            ) : null}
          </span>
        </span>
        <span className={cn("theme-text-faint block text-xs", place ? "wrap-anywhere" : "truncate")}>
          <span className="sr-only">, </span>
          {place ? `${place} · ` : null}
          <span className="font-mono" title={block.key}>{query ? <HighlightedText text={block.key} query={query} /> : block.key}</span>
        </span>
        {excerpt ? (
          <span className="theme-text-secondary block wrap-anywhere pt-1 text-xs leading-relaxed">
            {excerpt.defaultMatch ? <span className="theme-text-muted">Default wording · </span> : null}
            {excerpt.before}<mark className="rounded-chip bg-[var(--theme-search-highlight-bg)] box-decoration-clone text-[var(--theme-search-highlight-text)]">{excerpt.match}</mark>{excerpt.after}
          </span>
        ) : null}
      </span>
    </EditorListRow>
  );
}

export function IdlePane({ canApprove }: { canApprove: boolean }) {
  return (
    <EditorPanel variant="subtle" className="space-y-3 px-5 py-6">
      <p className="theme-text-primary flex items-center gap-2 text-base font-semibold">
        <Icon icon="lucide:type" size={20} className="theme-icon-accent shrink-0" />
        Pick a block to edit
      </p>
      <p className="theme-text-muted max-w-[60ch] text-sm">
        Search for a phrase or key, then choose a block to preview your edits and compare them with the live wording.
      </p>
      <SaveLine model="record" destination={canApprove ? "live" : "proposal"} copy={canApprove ? COPY_PUBLISH_SAVE_COPY : undefined} />
    </EditorPanel>
  );
}

export function groupLabel(group: string, section: string): string {
  const prefix = `${section} · `;
  return group.startsWith(prefix) ? group.slice(prefix.length) : group;
}
