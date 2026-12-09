"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { ExpandButton } from "@/components/common/ExpandButton";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/client";
import type { LegalityRowVariant, LegalityTone } from "./LegalitySectionView";

export type { LegalityRowVariant, LegalityTone } from "./LegalitySectionView";

const ROW_VARIANT = {
  country: {
    header:
      "flex min-w-0 items-center gap-2 rounded-lg py-2.5 transition-colors hover:bg-dose-surface-muted/40",
    name: "shrink-0 whitespace-nowrap text-sm font-medium theme-text-primary",
    status: "text-[10px] tracking-[0.09em]",
    toggle: "px-2 py-1",
    details: "min-w-0 pb-3 pl-7",
  },
  state: {
    header:
      "-mx-2 flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 transition-colors hover:bg-dose-surface-muted/40",
    name: "shrink-0 whitespace-nowrap text-xs font-medium theme-text-primary",
    status: "text-[9px] tracking-[0.08em]",
    toggle: "px-1.5 py-0.5",
    details: "mt-2 min-w-0",
  },
  city: {
    header:
      "-mx-2 flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 transition-colors hover:bg-dose-surface-muted/40",
    name: "shrink-0 whitespace-nowrap text-xs font-medium theme-text-primary",
    status: "text-[9px] tracking-[0.08em]",
    toggle: "px-1.5 py-0.5",
    details: "mt-2 min-w-0",
  },
} as const;

export function LegalityRowView({
  anchorId,
  name,
  variant,
  flag,
  statusLabel,
  statusTitle,
  statusTone,
  details,
}: {
  anchorId?: string;
  name: string;
  variant: LegalityRowVariant;
  flag?: ReactNode;
  statusLabel?: ReactNode;
  statusTitle?: string;
  statusTone: LegalityTone;
  details: ReactNode;
}) {
  const t = useT();
  const detailsId = useId();
  const detailsRef = useRef<HTMLDivElement | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const styles = ROW_VARIANT[variant];
  useEffect(() => {
    const el = detailsRef.current;
    if (!el) return;
    const expand = () => setIsExpanded(true);
    el.addEventListener("beforematch", expand);
    return () => el.removeEventListener("beforematch", expand);
  }, []);
  useEffect(() => {
    if (!anchorId) return;
    const reveal = () => {
      const hash = decodeURIComponent(window.location.hash.slice(1));
      const target = hash ? document.getElementById(hash) : null;
      if (
        target &&
        (target.id === anchorId || detailsRef.current?.contains(target))
      )
        setIsExpanded(true);
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, [anchorId]);
  useEffect(() => {
    const el = detailsRef.current;
    if (!el) return;
    if (isExpanded) el.removeAttribute("hidden");
    else el.setAttribute("hidden", "until-found");
  }, [isExpanded]);
  return (
    <div
      id={anchorId}
      className={cn(
        "min-w-0",
        anchorId && "scroll-mt-24",
        variant === "city" && "pl-4",
        variant === "country" &&
          "-mx-2 rounded-xl px-2 transition-colors motion-reduce:transition-none",
        variant === "country" && isExpanded && "my-1 bg-dose-surface-muted/55",
      )}
    >
      <div
        className={cn(
          styles.header,
          "cursor-pointer select-none motion-reduce:transition-none",
          variant !== "country" && isExpanded && "bg-dose-surface-muted/40",
        )}
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest("a, button"))
            setIsExpanded((value) => !value);
        }}
      >
        {flag}
        <span className={styles.name}>{t(name)}</span>
        {statusLabel ? (
          <span
            className={cn(
              "theme-status-text inline-flex min-w-0 max-w-[60%] items-center gap-1.5 font-semibold uppercase",
              styles.status,
            )}
            data-badge-tone={statusTone}
            title={statusTitle ? t(statusTitle) : undefined}
          >
            <span
              aria-hidden
              className="h-1 w-1 shrink-0 rounded-full bg-current"
            />
            <span className="truncate">{statusLabel}</span>
          </span>
        ) : null}
        <ExpandButton
          variant="inline"
          isExpanded={isExpanded}
          onToggle={() => setIsExpanded((value) => !value)}
          ariaControls={detailsId}
          ariaLabel={
            isExpanded
              ? t("Hide details for {{name}}", { name: t(name) })
              : t("Show details for {{name}}", { name: t(name) })
          }
          className={cn("theme-text-muted ml-auto shrink-0", styles.toggle)}
        />
      </div>
      <div id={detailsId} ref={detailsRef} hidden className={styles.details}>
        {details}
      </div>
    </div>
  );
}
