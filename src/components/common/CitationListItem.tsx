import { type ComponentPropsWithoutRef, type ReactNode } from "react";
import { AppImage } from "@/components/common/AppImage";
import { Icon } from "@/components/common/Icon";
import { NewTabHint } from "@/components/common/NewTabHint";
import { PublicNameChip } from "@/components/common/PublicTokens";
import { cn } from "@/lib/utils";

export type CitationListItemProps = Omit<
  ComponentPropsWithoutRef<"li">,
  "children"
> & {
  number?: number;
  label?: ReactNode;
  href?: string;
  faviconSrc?: string | null;
  showHref?: boolean;
  truncateLabel?: boolean;
};

export function CitationListItem({
  number,
  label,
  href,
  faviconSrc,
  showHref = false,
  truncateLabel = true,
  className,
  ...props
}: CitationListItemProps) {
  const displayLabel = label == null || label === "" ? href : label;
  const chipClassName = cn(
    "min-w-0 max-w-full gap-2 pe-2.5",
    number == null && !faviconSrc ? "ps-2.5" : "ps-1.5",
    truncateLabel ? "whitespace-nowrap" : "items-start whitespace-normal text-start leading-relaxed",
  );
  const content = (
    <>
      {number != null && (
        <span className="theme-reference-number flex min-h-5 min-w-5 shrink-0 items-center justify-center rounded-chip px-1 text-xs font-semibold leading-none tabular-nums">
          {number}
        </span>
      )}
      {number != null && " "}
      {faviconSrc ? (
        <AppImage
          src={faviconSrc}
          alt=""
          width={16}
          height={16}
          unoptimized={faviconSrc.startsWith("/favicons/")}
          className={cn(
            "size-4 shrink-0 rounded-chip bg-[rgb(var(--c-white))] object-contain",
            !truncateLabel && "mt-0.5",
          )}
        />
      ) : null}
      {displayLabel != null ? (
        <span
          title={truncateLabel && typeof displayLabel === "string" ? displayLabel : undefined}
          className={cn("min-w-0", truncateLabel ? "truncate" : "text-pretty wrap-anywhere")}
        >
          {displayLabel}
        </span>
      ) : null}
      {href && showHref ? (
        <Icon
          icon="lucide:external-link"
          size={13}
          className={cn("theme-external-link-badge-icon shrink-0", !truncateLabel && "mt-1")}
        />
      ) : null}
    </>
  );

  return (
    <li
      className={cn(
        "theme-navigation-target inline-flex min-w-0 flex-none scroll-mt-20 align-top",
        truncateLabel ? "max-w-[min(18rem,100%)]" : "max-w-full",
        className,
      )}
      {...props}
    >
      {href ? (
        <PublicNameChip
          as="a"
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          interactive
          className={chipClassName}
        >
          {content}
          <NewTabHint />
        </PublicNameChip>
      ) : (
        <PublicNameChip className={chipClassName}>
          {content}
        </PublicNameChip>
      )}
    </li>
  );
}
