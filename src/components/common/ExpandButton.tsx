import { forwardRef, type ReactNode } from "react";
import { useT } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { TOUCH_HALO } from "@/components/ui/touchTargets";
import { DisclosureGlyph } from "./DisclosureGlyph";

type ExpandButtonVariant =
  | "floating"
  | "inline"
  | "count"
  | "chip"
  | "card"
  | "faint"
  | "pill"
  | "compact"
  | "badge";

interface ExpandButtonProps {
  isExpanded: boolean;
  onToggle: () => void;
  className?: string;
  variant?: ExpandButtonVariant;
  count?: number;
  label?: string;
  children?: ReactNode;
  ariaLabel?: string;
  ariaControls?: string;
}

type CanonicalExpandButtonVariant = Exclude<ExpandButtonVariant, "pill" | "compact" | "badge">;

const CANONICAL_VARIANT_CLASSES = {
  floating:
    "theme-control-pill min-h-8 gap-1.5 rounded-pill px-3",
  inline:
    "min-h-6 gap-1 rounded-control px-1 py-0.5 transition-colors hover:text-dose-accent-strong",
  count:
    "theme-control-pill theme-control-pill-expander min-h-7 gap-1.5 rounded-pill px-2.5",
  chip:
    "theme-control-pill min-h-7 gap-1.5 rounded-chip px-2.5",
  card:
    "theme-control-pill-quiet min-h-7 gap-1.5 rounded-pill px-2.5",
  faint:
    "theme-control-pill-faint min-h-7 gap-1.5 rounded-pill px-2.5",
} as const satisfies Record<CanonicalExpandButtonVariant, string>;

const BUTTON_VARIANT_CLASSES = {
  ...CANONICAL_VARIANT_CLASSES,
  pill: CANONICAL_VARIANT_CLASSES.floating,
  compact: CANONICAL_VARIANT_CLASSES.inline,
  badge: CANONICAL_VARIANT_CLASSES.chip,
} as const satisfies Record<ExpandButtonVariant, string>;

export function ExpandIndicator({
  isExpanded,
  className,
  variant = "inline",
  iconSize,
}: {
  /** Omit inside a native summary so the browser drives both directions. */
  isExpanded?: boolean;
  className?: string;
  variant?: Extract<ExpandButtonVariant, "floating" | "inline" | "card" | "pill" | "compact">;
  iconSize?: number;
}) {
  return (
    <span
      aria-hidden="true"
      data-expand-indicator=""
      className={cn(
        "inline-flex shrink-0 items-center",
        variant === "floating" || variant === "pill"
          ? "theme-control-pill min-h-8 rounded-pill px-3"
          : undefined,
        variant === "card" ? "theme-control-pill-quiet min-h-7 rounded-pill px-2.5" : undefined,
        className,
      )}
    >
      <DisclosureGlyph isExpanded={isExpanded} size={iconSize} />
    </span>
  );
}

/** `data-article-expand` lets citation backlinks find disclosures without reading labels. */
export const ExpandButton = forwardRef<HTMLButtonElement, ExpandButtonProps>(function ExpandButton({
  isExpanded,
  onToggle,
  className = "",
  variant = "floating",
  count,
  label,
  children,
  ariaLabel,
  ariaControls,
}, ref) {
  const t = useT();
  const fallbackLabel = label
    ? isExpanded
      ? t("Collapse {{base}}", { base: label })
      : t("Expand {{base}}", { base: label })
    : isExpanded ? t("Collapse section") : t("Expand section");

  return (
    <button
      ref={ref}
      type="button"
      data-article-expand=""
      onClick={onToggle}
      aria-expanded={isExpanded}
      aria-controls={ariaControls}
      aria-label={ariaLabel ?? fallbackLabel}
      className={cn(
        "theme-focus-ring inline-flex max-w-full cursor-pointer items-center justify-center py-1 text-xs leading-snug font-medium wrap-anywhere",
        TOUCH_HALO,
        BUTTON_VARIANT_CLASSES[variant],
        className
      )}
    >
      {variant === "count" ? (
        <>
          {children != null ? (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              {children}
            </span>
          ) : label ? (
            <span className="min-w-0">{label}</span>
          ) : null}
          <span dir="ltr" className="shrink-0 font-semibold tabular-nums">
            {isExpanded ? "−" : "+"}
            {count ?? 0}
          </span>
        </>
      ) : label ? (
        <span className="min-w-0">{label}</span>
      ) : (
        children
      )}
      <ExpandIndicator isExpanded={isExpanded} />
    </button>
  );
});

/** An icon-only continuation at the end of a sentence. */
export function ProseDisclosure({
  isExpanded,
  onToggle,
  ariaControls,
  ariaLabel,
}: Pick<ExpandButtonProps, "isExpanded" | "onToggle"> & {
  ariaControls: string;
  ariaLabel: string;
}) {
  return (
    <span className="theme-prose-disclosure whitespace-nowrap">
      <ExpandButton
        variant="inline"
        className="ms-[3px] h-[18px] min-h-0 rounded-pill py-0 align-[-0.25em] text-dose-accent-strong hover:bg-dose-accent/10"
        ariaControls={ariaControls}
        ariaLabel={ariaLabel}
        isExpanded={isExpanded}
        onToggle={onToggle}
      />
    </span>
  );
}
