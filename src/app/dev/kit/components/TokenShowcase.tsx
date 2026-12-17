import { Icon } from "@/components/common/Icon";
import { cn } from "@/lib/utils";

const colors = [
  "body-bg", "frosted-panel-bg", "nested-panel-bg", "frosted-control-bg", "selected-control-bg",
  "surface-muted", "surface-soft", "surface-strong", "border-subtle", "danger-field-border",
  "text-primary", "text-secondary", "text-muted", "text-faint",
  "accent", "accent-strong", "success-text", "warning-text", "danger-text",
];
const corners = [
  ["Chip", "rounded-chip"],
  ["Control", "rounded-control"],
  ["Card", "rounded-card"],
  ["Panel", "rounded-panel"],
  ["Pill", "rounded-pill"],
];
const spacing = [
  ["xs", "w-3", "p-3"],
  ["sm", "w-4", "p-4"],
  ["md", "w-5", "p-5"],
  ["lg", "w-6", "p-6"],
  ["xl", "w-6 sm:w-8", "p-6 sm:p-8"],
];

export function TokenShowcase() {
  return (
    <details id="tokens" className="group scroll-mt-[calc(var(--site-header-height)+4.5rem)] lg:scroll-mt-24 border-y border-[var(--theme-border-subtle)]">
      <summary className="theme-focus-ring flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-control [&::-webkit-details-marker]:hidden">
        <h2 className="text-base font-semibold">Design tokens</h2>
        <span aria-hidden="true" className="ml-auto flex -space-x-1">
          {["accent-strong", "accent", "text-muted", "text-primary"].map((name) => (
            <span key={name} className="size-5 rounded-full border-2 border-[var(--theme-body-bg)]" style={{ backgroundColor: `var(--theme-${name})` }} />
          ))}
        </span>
        <Icon icon="lucide:chevron-down" size={16} className="theme-text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="flex flex-col gap-6 pt-3 pb-6">
        <section className="flex flex-col gap-3">
          <h3 className="type-meta-label theme-text-muted">Color</h3>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-3">
            {colors.map((name) => (
              <div key={name} className="flex items-center gap-2">
                <span className="size-7 shrink-0 rounded-chip border border-[var(--theme-border-subtle)]" style={{ backgroundColor: `var(--theme-${name})` }} />
                <code className="theme-text-secondary text-xs wrap-anywhere select-all">--theme-{name}</code>
              </div>
            ))}
          </div>
        </section>
        <div className="grid gap-6 sm:grid-cols-2">
          <section className="flex flex-col gap-3">
            <h3 className="type-meta-label theme-text-muted">Type</h3>
            <span className="type-doc-section-title">Section heading</span>
            <p className="type-supporting-copy">Body copy follows the reader’s text size.</p>
            <span className="type-control-label">Control label</span>
            <span className="type-chip-label">Chip label</span>
          </section>
          <section className="flex flex-col gap-3">
            <h3 className="type-meta-label theme-text-muted">Corners</h3>
            <div className="flex flex-wrap gap-3">
              {corners.map(([name, cls]) => (
                <span key={name} className={cn("theme-text-secondary flex h-11 min-w-14 items-center justify-center border border-[var(--theme-border-subtle)] bg-dose-surface-muted px-2 text-xs", cls)}>
                  {name}
                </span>
              ))}
            </div>
            <h3 className="type-meta-label theme-text-muted mt-2">Surface padding</h3>
            <div className="flex flex-wrap gap-5">
              {spacing.map(([size, width, utility]) => (
                <span key={size} className="theme-text-secondary flex flex-col gap-1 text-xs">
                  <span className={cn("h-1.5 rounded-pill bg-dose-accent", width)} />
                  <code>{size} · {utility}</code>
                </span>
              ))}
            </div>
          </section>
        </div>
      </div>
    </details>
  );
}
