import type { ReactNode } from "react";

import { ExpandIndicator } from "@/components/common/ExpandButton";
import { TOUCH_PILL } from "@/components/ui/touchTargets";
import { cn } from "@/lib/utils";

const DETAILS_BASE_CLASS =
  "group/disclosure min-w-0 rounded-card border p-2 transition-colors [overflow-wrap:anywhere] motion-reduce:transition-none";

const DETAILS_VARIANT_CLASS = {
  card: "theme-card-surface border-dose-border open:border-dose-card-border-strong open:bg-dose-surface-muted/30",
  subtle:
    "theme-public-card-subtle hover:border-dose-card-border open:border-dose-card-border",
} as const;

const SUMMARY_CLASS = cn(
  "theme-accent-heading theme-focus-ring flex cursor-pointer list-none items-center justify-between gap-3 rounded-control px-3 py-2.5 text-pretty text-base font-semibold leading-snug transition-colors hover:bg-dose-surface-muted/60 group-open/disclosure:bg-dose-surface-muted/45 motion-reduce:transition-none [&::marker]:content-[''] [&::-webkit-details-marker]:hidden",
  TOUCH_PILL,
);

const BODY_CLASS = "px-3 pb-3 pt-3";

export type DisclosureCardProps = {
  summary: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  id?: string;
  variant?: keyof typeof DETAILS_VARIANT_CLASS;
  className?: string;
  summaryClassName?: string;
  bodyClassName?: string;
};

export function DisclosureCard({
  summary,
  children,
  defaultOpen = false,
  id,
  variant = "card",
  className,
  summaryClassName,
  bodyClassName,
}: DisclosureCardProps) {
  return (
    <details
      id={id}
      open={defaultOpen || undefined}
      className={cn(DETAILS_BASE_CLASS, DETAILS_VARIANT_CLASS[variant], className)}
    >
      <summary className={cn(SUMMARY_CLASS, summaryClassName)}>
        <span className="min-w-0">{summary}</span>
        <ExpandIndicator
          iconSize={16}
          className="theme-text-muted group-open/disclosure:text-dose-accent-strong"
        />
      </summary>
      <div className={cn(BODY_CLASS, bodyClassName)}>{children}</div>
    </details>
  );
}
