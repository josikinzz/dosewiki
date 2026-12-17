"use client";

import type { ReactNode } from "react";
import Link from "next/link";

import { Icon } from "@/components/common/Icon";
import { cn } from "@/lib/utils";

export function SessionLine({ icon, tone = "neutral", children, actions }: {
  icon: string;
  tone?: "neutral" | "accent" | "warning";
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <li className="flex min-w-0 flex-wrap items-start gap-x-2.5 gap-y-1 py-2 text-sm">
      <Icon
        icon={icon}
        size={15}
        aria-hidden
        className={cn(
          "mt-0.5 shrink-0",
          tone === "accent" ? "theme-icon-accent" : tone === "warning" ? "theme-warning-text" : "theme-text-faint",
        )}
      />
      <span className="theme-text-secondary min-w-0 flex-1 basis-56">{children}</span>
      {actions ? <span className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1">{actions}</span> : null}
    </li>
  );
}

export function SessionStrip({ children }: { children: ReactNode }) {
  const lines = (Array.isArray(children) ? children : [children]).filter(Boolean);
  if (lines.length === 0) return null;
  return (
    <ul aria-label="About this draft" className="theme-portal-rule divide-y divide-[color:var(--theme-border-subtle)] border-b px-4 sm:px-5">
      {lines}
    </ul>
  );
}

export function SessionLink({ href, children, external = false }: { href: string; children: ReactNode; external?: boolean }) {
  const className = "theme-accent-underline inline-flex items-center gap-1 font-medium text-dose-accent-strong underline-offset-4 hover:underline";
  if (external) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={className}>
        {children}
        <span className="sr-only"> (opens in a new tab)</span>
        <Icon icon="lucide:arrow-up-right" size={13} aria-hidden />
      </a>
    );
  }
  return <Link href={href} className={className}>{children}</Link>;
}

export function DraftStatePhrase({ text, unsaved }: { text: string; unsaved: boolean }) {
  return (
    <p aria-live="polite" className={cn("flex min-w-0 items-center gap-2 text-xs", unsaved ? "theme-text-secondary" : "theme-text-faint")}>
      {unsaved ? <span aria-hidden className="theme-dev-unsaved-dot inline-block size-1.5 shrink-0 rounded-full" /> : null}
      {text}
    </p>
  );
}

export function ButtonKeyCap({ label }: { label: string }) {
  return (
    <span aria-hidden className="[@media(pointer:coarse)]:hidden">
      <kbd className="theme-dev-kbd !text-current opacity-70">{label}</kbd>
    </span>
  );
}

export function SaveDock({ result, pending, blocker, actions, state, saveLine }: {
  result?: ReactNode;
  pending?: string | null;
  blocker?: ReactNode;
  actions: ReactNode;
  state: ReactNode;
  saveLine?: ReactNode;
}) {
  return (
    <footer
      aria-label="Save"
      className="theme-portal-rule [@media(min-height:24rem)]:sticky bottom-0 z-30 space-y-1 sm:space-y-2.5 rounded-b-[inherit] border-t bg-[var(--editor-panel-bg)]/95 px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur sm:px-5 sm:pt-3"
    >
      {result}
      {pending ? (
        <p aria-live="polite" className="theme-text-muted flex items-center gap-2 text-sm">
          <Icon icon="lucide:loader-circle" size={14} className="animate-spin motion-reduce:animate-none" aria-hidden />
          {pending}
        </p>
      ) : null}
      {blocker}
      <div className="flex flex-wrap items-center gap-1 sm:gap-2 max-sm:[&>button]:min-h-11 max-sm:[&>button]:px-2 max-sm:[&>button]:whitespace-normal max-sm:[&>button]:h-auto max-sm:[&>button:first-child]:grow">
        {actions}
      </div>
      <div className="flex items-center justify-between gap-x-3 gap-y-1.5 sm:flex-wrap">
        {state}
        {saveLine ? <span className="min-w-0 max-w-full max-sm:max-w-[55%] max-sm:shrink-0 [&_*]:max-w-full">{saveLine}</span> : null}
      </div>
    </footer>
  );
}

export function DockBlocker({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <p role="status" className="theme-text-secondary flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
      <Icon icon="lucide:circle-pause" size={14} className="theme-warning-text shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 basis-56">{children}</span>
      {action}
    </p>
  );
}


export function SaveModeSwitch({ live, paused, disabled, onChange, title }: {
  live: boolean;
  paused: boolean;
  disabled?: boolean;
  onChange: (live: boolean) => void;
  title?: string;
}) {
  const label = !live ? "Private draft" : paused ? "Live paused" : "Editing live";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={live}
      aria-label={`Save mode: ${label}`}
      disabled={disabled}
      title={title}
      data-save-mode={!live ? "draft" : paused ? "paused" : "live"}
      onClick={() => onChange(!live)}
      className={cn(
        "theme-focus-ring inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60",
        live && !paused
          ? "border-[color:var(--theme-warning-border)] theme-warning-text"
          : "border-[var(--theme-border-subtle)] theme-text-primary",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors",
          live ? "[background:var(--theme-selected-control-bg)] ring-1 ring-[var(--theme-selected-control-border)]" : "bg-[var(--theme-surface-muted)] ring-1 ring-[var(--theme-border-subtle)]",
        )}
      >
        <span className={cn("absolute size-3 rounded-full bg-current transition-[left] motion-reduce:transition-none", live ? "left-3.5" : "left-0.5")} />
      </span>
      <Icon icon={!live ? "lucide:file-pen-line" : paused ? "lucide:circle-pause" : "lucide:zap"} size={14} aria-hidden />
      <span>{label}</span>
    </button>
  );
}

export function LivePausedStrip({ children, actions, compact = false }: { children: ReactNode; actions?: ReactNode; compact?: boolean }) {
  return (
    <div
      role="status"
      data-live-paused
      className={cn(
        "theme-text-secondary flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm",
        compact ? "mt-1.5 border-t border-[var(--theme-border-subtle)] px-1 pt-1.5 text-xs" : undefined,
      )}
    >
      <Icon icon="lucide:circle-pause" size={14} className="theme-warning-text shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 basis-56">{children}</span>
      {actions ? <span className="flex shrink-0 flex-wrap items-center gap-1.5">{actions}</span> : null}
    </div>
  );
}
