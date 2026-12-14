"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { ExpandIndicator } from "@/components/common/ExpandButton";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/client";
import type { LegalityRowVariant, LegalityTone } from "./LegalitySectionView";

export type { LegalityRowVariant, LegalityTone } from "./LegalitySectionView";

export function LegalityRowView({
  anchorId,
  name,
  variant,
  flag,
  statusLabel,
  statusTitle,
  statusTone,
  details,
  hasDetails = true,
}: {
  anchorId?: string;
  name: string;
  variant: LegalityRowVariant;
  flag?: ReactNode;
  statusLabel?: ReactNode;
  statusTitle?: string;
  statusTone: LegalityTone;
  details: ReactNode;
  hasDetails?: boolean;
}) {
  const t = useT();
  const detailsId = useId();
  const detailsRef = useRef<HTMLDivElement | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const country = variant === "country";
  const statusId = useId();
  useEffect(() => {
    const el = detailsRef.current;
    if (!el) return;
    const expand = () => setIsExpanded(true);
    el.addEventListener("beforematch", expand);
    return () => el.removeEventListener("beforematch", expand);
  }, [hasDetails]);
  useEffect(() => {
    if (!anchorId || !hasDetails) return;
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
  }, [anchorId, hasDetails]);
  useEffect(() => {
    const el = detailsRef.current;
    if (!el) return;
    if (isExpanded) el.removeAttribute("hidden");
    else el.setAttribute("hidden", "until-found");
  }, [hasDetails, isExpanded]);
  return (
    <div
      id={anchorId}
      tabIndex={anchorId && !hasDetails ? -1 : undefined}
      className={cn(
        "min-w-0",
        anchorId && "scroll-mt-24",
        variant === "city" && "ps-4",
        country && "-mx-2 rounded-card px-2",
        country && isExpanded && "bg-dose-surface-muted/55",
      )}
    >
      <div
        className={cn(
          "relative isolate flex min-h-11 min-w-0 items-center gap-2 rounded-control py-1.5",
          hasDetails &&
            "pe-12 transition-colors hover:bg-dose-surface-muted/40 motion-reduce:transition-none",
          !country && isExpanded && "bg-dose-surface-muted/40",
        )}
      >
        {flag}
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 wrap-anywhere">
          <span
            className={cn(
              "theme-text-primary min-w-0 font-medium",
              country ? "text-sm" : "text-xs",
            )}
          >
            {t(name)}
          </span>
          {statusLabel ? (
            <span
              id={statusId}
              className="theme-status-text type-chip-label inline-flex min-w-0 items-center gap-1.5 leading-snug [&_a]:relative [&_a]:z-10"
              data-badge-tone={statusTone}
              title={statusTitle ? t(statusTitle) : undefined}
            >
              <span
                aria-hidden
                className="size-1 shrink-0 rounded-full bg-current"
              />
              <span className="min-w-0">
                {typeof statusLabel === "string" ? t(statusLabel) : statusLabel}
              </span>
            </span>
          ) : null}
        </div>
        {/* Status text can include a citation. Keep those links outside and above the row button. */}
        {hasDetails && (
          <button
            type="button"
            aria-controls={detailsId}
            aria-expanded={isExpanded}
            aria-describedby={statusLabel ? statusId : undefined}
            aria-label={
              isExpanded
                ? t("Hide details for {{name}}", { name: t(name) })
                : t("Show details for {{name}}", { name: t(name) })
            }
            className="theme-focus-ring theme-text-muted absolute inset-0 flex w-full cursor-pointer items-center justify-end rounded-control pe-2 hover:text-dose-accent-strong"
            onClick={() => setIsExpanded((value) => !value)}
          >
            <ExpandIndicator isExpanded={isExpanded} />
          </button>
        )}
      </div>
      {hasDetails ? (
        <div
          id={detailsId}
          ref={detailsRef}
          hidden
          className={cn(
            "min-w-0 wrap-anywhere",
            isExpanded && (country ? "pb-3 sm:ps-7" : "pb-2"),
          )}
        >
          {details}
        </div>
      ) : (
        details
      )}
    </div>
  );
}
