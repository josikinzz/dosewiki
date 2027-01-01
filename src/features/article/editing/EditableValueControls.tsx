"use client";

import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";

export function FinishButtons({
  showApply,
  isPending,
  onApply,
  onCancel,
}: {
  showApply: boolean;
  isPending: boolean;
  onApply: () => void;
  onCancel: () => void;
}) {
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={isPending}
        onPointerDown={(event) => event.preventDefault()}
        onClick={(event) => {
          event.stopPropagation();
          onCancel();
        }}
      >
        Cancel
      </Button>
      {showApply && (
        <Button
          type="button"
          variant="accent"
          size="sm"
          disabled={isPending}
          onPointerDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            onApply();
          }}
        >
          <Icon icon="lucide:check" size={16} />
          Apply
        </Button>
      )}
    </>
  );
}

export function ConvertLinksButton({
  label,
  busy,
  disabled,
  onConvert,
}: {
  label: string;
  busy: boolean;
  disabled: boolean;
  onConvert: () => void;
}) {
  return (
    <Button
      type="button"
      variant="secondary" shape="pill"
      size="quiet"
      className="min-h-11 [@media(pointer:fine)]:min-h-0"
      disabled={disabled || busy}
      aria-busy={busy}
      onPointerDown={(event) => event.preventDefault()}
      onClick={(event) => {
        event.stopPropagation();
        onConvert();
      }}
    >
      <Icon
        icon={busy ? "lucide:loader-circle" : "lucide:link-2"}
        size={14}
        className={busy ? "animate-spin motion-reduce:animate-none" : undefined}
      />
      {label}
    </Button>
  );
}

export const MULTILINE_APPLY_HINT = "Cmd/Ctrl+Enter applies · Enter adds a line · Esc cancels";

export function EscapeConfirm({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  return (
    <span role="alert" className="theme-warning-text mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-snug">
      <span>Press Esc again to discard your changes to this field.</span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onPointerDown={(event) => event.preventDefault()}
        onClick={(event) => {
          event.stopPropagation();
          onKeep();
        }}
      >
        Keep editing
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onPointerDown={(event) => event.preventDefault()}
        onClick={(event) => {
          event.stopPropagation();
          onDiscard();
        }}
      >
        Discard
      </Button>
    </span>
  );
}

export function RestoreDiscardedChip({ onRestore, onForget }: { onRestore: () => void; onForget: () => void }) {
  return (
    <span data-restore-discarded className="ms-1.5 inline-flex items-center gap-0.5 align-middle">
      <Button
        type="button"
        variant="outline"
        size="chip"
        onClick={(event) => {
          event.stopPropagation();
          onRestore();
        }}
      >
        <Icon icon="lucide:undo-2" size={14} aria-hidden />
        Restore discarded text
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Forget discarded text"
        title="Forget discarded text"
        onClick={(event) => {
          event.stopPropagation();
          onForget();
        }}
      >
        <Icon icon="lucide:x" size={14} aria-hidden />
      </Button>
    </span>
  );
}

export function FieldConflictPanel({
  storedText,
  isPending,
  onApplyMine,
  onUseStored,
}: {
  storedText: string;
  isPending: boolean;
  onApplyMine: () => void;
  onUseStored: () => void;
}) {
  return (
    <Surface
      asChild
      variant="subtle"
      padding="xs"
      radius="md"
      className="mt-2"
    >
      <span className="block">
        <span className="theme-text-faint block text-sm font-semibold">
          Current preview
        </span>
        <span className="theme-text-secondary mt-1 block max-h-24 overflow-y-auto whitespace-pre-wrap break-words text-sm leading-snug">
          {storedText.trim() || (
            <span className="theme-text-faint italic">(empty)</span>
          )}
        </span>
        <span className="mt-2 flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary" shape="pill"
            size="quiet"
            className="h-auto max-w-full whitespace-normal text-left"
            onPointerDown={(event) => event.preventDefault()}
            onClick={(event) => {
              event.stopPropagation();
              onApplyMine();
            }}
            disabled={isPending}
          >
            <Icon icon="lucide:check" size={14} />
            Apply my text to preview
          </Button>
          <Button
            type="button"
            variant="secondary" shape="pill"
            size="quiet"
            className="h-auto max-w-full whitespace-normal text-left"
            onPointerDown={(event) => event.preventDefault()}
            onClick={(event) => {
              event.stopPropagation();
              onUseStored();
            }}
            disabled={isPending}
          >
            <Icon icon="lucide:corner-down-left" size={14} />
            Use current preview text
          </Button>
        </span>
      </span>
    </Surface>
  );
}
