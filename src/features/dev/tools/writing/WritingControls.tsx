"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm, useDevShortcuts } from "@/features/dev/components";
import { isDialogOpen } from "@/features/dev/components/devShortcuts";
import { useModifierKeyLabel } from "../../pages/DevCommandPalette";

export function useWritingShortcut({
  canApprove, enabled, page, review, onSave, loaded = true,
}: {
  canApprove: boolean;
  enabled: boolean;
  page: string;
  review: ReactNode;
  onSave: () => void;
  loaded?: boolean;
}) {
  const { confirm, dialog } = useConfirm();
  const key = useModifierKeyLabel("S");
  const label = canApprove ? "Review changes before saving" : "Review changes before submitting";
  useDevShortcuts([{ keys: "Cmd+S or Ctrl+S", label }], loaded);
  const handleSave = useRef<() => void>(() => {});
  handleSave.current = () => {
    if (!enabled) return;
    if (canApprove) return onSave();
    confirm({
      title: `Submit ${page} for review?`,
      description: "An admin reviews submitted changes. The live page stays unchanged until approval.",
      body: review,
      wide: true,
      confirmLabel: "Submit for review",
      cancelLabel: "Keep editing",
      onConfirm: onSave,
    });
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      if (!event.repeat && !event.isComposing && !isDialogOpen()) handleSave.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const hint = (
    <span className="theme-text-muted text-xs [@media(pointer:coarse)]:hidden">
      <kbd className="theme-dev-kbd">{key}</kbd> {canApprove ? "Review before saving" : "Review before submitting"}
    </span>
  );
  return { confirm, dialog, hint };
}

export function JumpToPreview({ id }: { id: string }) {
  return (
    <Button
      type="button"
      variant="link"
      size="sm"
      className="xl:hidden"
      onClick={() => {
        const preview = document.getElementById(id);
        preview?.focus({ preventScroll: true });
        preview?.scrollIntoView({ block: "start" });
      }}
    >
      Jump to preview
    </Button>
  );
}
