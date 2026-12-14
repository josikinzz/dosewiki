import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { AppImage } from "@/components/common/AppImage";
import { Icon } from "@/components/common/Icon";
import { TOUCH_HALO_Y } from "@/components/ui/touchTargets";
import { cn } from "@/lib/utils";

export type ExternalSourcePillProps = Omit<
  ComponentPropsWithoutRef<"div">,
  "children" | "aria-label"
> & {
  ariaLabel?: string;
  href?: string;
  label: ReactNode;
  prefix?: ReactNode;
  suffix?: ReactNode;
  faviconSrc?: string;
  faviconAlt?: string;
  rel?: ComponentPropsWithoutRef<"a">["rel"];
  target?: ComponentPropsWithoutRef<"a">["target"];
  variant?: "inline" | "credit";
};

export function ExternalSourcePill({
  ariaLabel,
  label,
  prefix = "Powered by",
  suffix,
  faviconSrc,
  faviconAlt = "",
  className,
  href,
  target = "_blank",
  rel = "noopener noreferrer",
  variant = "inline",
  ...props
}: ExternalSourcePillProps) {
  const fallbackAriaLabel =
    typeof label === "string"
      ? typeof prefix === "string" ? `${prefix} ${label}` : label
      : href;
  const isCredit = variant === "credit";

  return (
    <div
      className={cn(
        "theme-external-source-pill relative inline-flex min-w-0 max-w-full items-center gap-1.5 px-3 text-xs ring-1 transition",
        href && "group",
        isCredit
          ? "w-full rounded-card py-2 leading-relaxed sm:w-auto"
          : "min-h-7 rounded-pill py-1 leading-snug",
        className,
      )}
      data-external-source-variant={variant}
      data-external-source-linked={href ? "" : undefined}
      {...props}
    >
      {href ? (
        <a
          href={href}
          target={target}
          rel={rel}
          aria-label={ariaLabel ?? fallbackAriaLabel}
          className={cn(TOUCH_HALO_Y, "theme-focus-ring absolute inset-0 z-10 rounded-[inherit]")}
        />
      ) : null}
      <span className={cn("min-w-0 text-pretty wrap-anywhere", isCredit && "grow")}>
        {prefix ? (
          <span className="theme-text-muted">{prefix}{" "}</span>
        ) : null}
        {faviconSrc ? (
          <AppImage
            src={faviconSrc}
            alt={faviconAlt}
            width={16}
            height={16}
            unoptimized={faviconSrc.startsWith("/favicons/")}
            className="me-1 inline-block size-4 rounded-chip bg-[rgb(var(--c-white))] object-contain align-text-bottom"
          />
        ) : null}
        <span className={isCredit ? "inline-block max-w-full align-bottom" : undefined}>
          <span className="font-semibold">{label}</span>
          {suffix ? <span className="theme-text-muted"> {suffix}</span> : null}
        </span>
      </span>
      {href ? (
        <Icon
          icon="lucide:external-link"
          size={13}
          className="theme-external-link-badge-icon shrink-0"
        />
      ) : null}
    </div>
  );
}
