"use client";

import { useState } from "react";

import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";

export function CopyValueButton({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
  };

  return (
    <span className="inline-flex items-center gap-1">
      <Button type="button" variant="ghost" size="xs" aria-label={label} title={label} onClick={() => void copy()}>
        <Icon icon={state === "copied" ? "lucide:check" : "lucide:copy"} size={14} />
      </Button>
      <span role="status" className="theme-text-muted text-xs">
        {state === "copied" ? "Copied" : state === "failed" ? "Copy failed" : ""}
      </span>
    </span>
  );
}
