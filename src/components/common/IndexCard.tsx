"use client";

import { SmartLink } from "@/components/common/SmartLink";
import { useT } from "@/i18n/client";
import { useCallback, useId, useRef, useState, memo, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Surface } from "@/components/ui/surface";
import { TOUCH_HALO, TOUCH_HALO_Y, TOUCH_PILL } from "@/components/ui/touchTargets";
import { ExpandIndicator } from "./ExpandButton";
import { Icon, type IconName } from "./Icon";
import { cn } from "@/lib/utils";

interface IndexCardProps {
  title: string;
  icon: IconName;
  count: number;
  children: ReactNode;
  defaultExpanded?: boolean;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  contentId?: string;
  description?: ReactNode;
  titleHref?: string;
  onTitleClick?: () => void;
  onIconClick?: () => void;
  iconActionLabel?: string;
  iconActiveState?: boolean;
  substance?: boolean;
  hasGuide?: boolean;
  copyState?: "idle" | "copied" | "error";
  toggleLabel?: string;
  tone?: "default" | "dim";
  hideIcon?: boolean;
  actions?: ReactNode;
}

export function IndexCardCountBadge({
  count,
  size = "md",
}: {
  count: number;
  size?: "sm" | "md";
}) {
  return (
    <span
      className={cn(
        "theme-index-card-count inline-flex min-h-5 min-w-5 shrink-0 items-center justify-center rounded-chip px-1.5 align-middle text-xs font-semibold leading-tight tabular-nums tracking-normal",
        size === "sm" && "theme-index-card-count-sm",
      )}
      aria-label={`${count} item${count === 1 ? "" : "s"}`}
    >
      <span className="block [text-box:trim-both_cap_alphabetic]">{count}</span>
    </span>
  );
}

type CardHeaderProps = IndexCardProps & {
  collapsible: boolean;
  isExpanded: boolean;
  resolvedContentId: string;
  resolvedToggleLabel: string;
  handleToggle: () => void;
};

function SubstanceCardHeader({
  title,
  icon,
  count,
  titleHref,
  hasGuide,
  hideIcon,
  actions,
  description,
  onIconClick,
  iconActionLabel,
  copyState = "idle",
  collapsible,
  isExpanded,
  resolvedContentId,
  resolvedToggleLabel,
  handleToggle,
}: CardHeaderProps) {
  const t = useT();
  const total = count === 1 ? t("1 substance") : t("{{count}} substances", { count });
  const countId = `${resolvedContentId}-count`;
  const titleId = `${resolvedContentId}-title`;
  const labelClass = cn("substance-card-label min-h-10", TOUCH_PILL);
  const titleContent = (
    <>
      <span id={titleId} className="min-w-0 text-pretty">{title}</span>
      <span title={total} className="shrink-0">
        <span aria-hidden="true"><IndexCardCountBadge count={count} /></span>
        <span className="sr-only" id={countId}>{total}</span>
      </span>
    </>
  );

  const classLinkRef = useRef<HTMLAnchorElement>(null);
  const classLinkLabel = hasGuide ? t("Class guide") : t("Class list");
  const menuLabel = [title, classLinkLabel, onIconClick && count > 0 && t("Copy list")].filter(Boolean).join(" · ");
  const copied = copyState === "copied";
  const failed = copyState === "error";
  const feedback = copied ? t("Copied") : failed ? t("Copy failed") : "";
  const copyLabel = iconActionLabel ?? t("Copy {{category}} list to clipboard", { category: title });
  return (
    <header>
      <div className="flex min-w-0 items-center gap-1 sm:gap-2">
        {titleHref ? (
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="substance-class-actions theme-focus-ring inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-control [@media(pointer:coarse)]:size-11"
                title={menuLabel}
                aria-label={menuLabel}
              >
                <Icon icon={icon} size={26} className="theme-index-card-icon-glyph" />
              </button>
            </PopoverTrigger>
            <PopoverContent
              align="start"
              aria-label={title}
              className="w-fit min-w-40 p-1"
              onOpenAutoFocus={(event) => {
                event.preventDefault();
                classLinkRef.current?.focus({ preventScroll: true });
              }}
            >
              <SmartLink
                ref={classLinkRef}
                href={titleHref}
                aria-label={`${classLinkLabel} · ${title}`}
                className="theme-focus-ring theme-menu-row flex items-center gap-1.5 rounded-control px-2 text-sm"
              >
                <Icon icon={hasGuide ? "lucide:book-open" : "lucide:list"} size={16} />
                {classLinkLabel}
              </SmartLink>
              {onIconClick && count > 0 && (
                <button
                  type="button"
                  onClick={onIconClick}
                  aria-label={`${t("Copy list")} · ${title}`}
                  title={copyLabel}
                  data-copy-state={copyState}
                  className="substance-card-copy theme-focus-ring theme-menu-row flex w-full cursor-pointer items-center gap-1.5 rounded-control px-2 text-sm"
                >
                  <Icon icon={copied ? "lucide:check" : failed ? "lucide:triangle-alert" : "lucide:copy"} size={16} />
                  <span role="status">{feedback || t("Copy list")}</span>
                </button>
              )}
            </PopoverContent>
          </Popover>
        ) : !hideIcon && <Icon icon={icon} size={26} className="theme-index-card-icon-glyph shrink-0" />}
        <h2
          id={`${resolvedContentId}-heading`}
          tabIndex={-1}
          aria-labelledby={titleId}
          aria-describedby={collapsible ? undefined : countId}
          className="theme-index-card-title theme-focus-ring min-w-0 flex-1 scroll-mt-24 rounded-control text-start text-base font-semibold leading-snug tracking-tight sm:text-lg"
        >
          {collapsible ? (
            <button
              type="button"
              onClick={handleToggle}
              aria-expanded={isExpanded}
              aria-controls={resolvedContentId}
              aria-label={resolvedToggleLabel}
              aria-describedby={countId}
              className={cn(
                labelClass,
                "theme-index-card-toggle theme-focus-ring cursor-pointer rounded-control transition-colors motion-reduce:transition-none",
              )}
            >
              {titleContent}
              <ExpandIndicator isExpanded={isExpanded} iconSize={16} className="theme-text-secondary ms-auto" />
            </button>
          ) : (
            <span className={labelClass}>{titleContent}</span>
          )}
        </h2>
        {actions ? <div data-index-card-actions className="contents">{actions}</div> : null}
      </div>
      {description && <p className="theme-text-muted mt-1 text-pretty text-xs leading-normal">{description}</p>}
    </header>
  );
}

function DefaultCardHeader({
  title,
  icon,
  count,
  description,
  titleHref,
  onTitleClick,
  onIconClick,
  iconActionLabel,
  iconActiveState = false,
  hideIcon,
  actions,
  isExpanded,
  resolvedContentId,
  resolvedToggleLabel,
  handleToggle,
}: CardHeaderProps) {
  const iconContent = (
    <Icon
      icon={iconActiveState ? "lucide:check" : icon}
      size={28}
      className={
        iconActiveState
          ? "text-dose-success"
          : "theme-index-card-icon-glyph transition-colors"
      }
    />
  );

  const iconElement = onIconClick ? (
    <button
      type="button"
      className={cn(
        "theme-index-card-icon theme-focus-ring flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-control transition-colors hover:[background:var(--theme-frosted-control-on-panel-hover-bg)] motion-reduce:transition-none",
        TOUCH_HALO,
      )}
      onClick={onIconClick}
      aria-label={iconActionLabel ?? `${title} action`}
    >
      {iconContent}
    </button>
  ) : (
    <div className="flex size-8 shrink-0 items-center justify-center">{iconContent}</div>
  );

  const titleElement = (
    <>
      <span>{title}</span>{"\u00a0"}
      <span className="ms-1"><IndexCardCountBadge count={count} /></span>
    </>
  );
  const titleActionClass = cn(
    "theme-focus-ring block max-w-full cursor-pointer rounded-chip text-start underline-offset-4 hover:[&>span:first-child]:underline",
    TOUCH_HALO_Y,
  );

  return (
    <header className="flex min-w-0 items-center gap-2.5">
      {hideIcon ? null : iconElement}
      <div className="min-w-0 flex-1">
        <h2 className="theme-index-card-title theme-index-card-title-accent text-pretty text-start text-base font-semibold leading-snug tracking-tight sm:text-lg">
          {titleHref ? (
            <SmartLink href={titleHref} className={titleActionClass}>
              {titleElement}
            </SmartLink>
          ) : onTitleClick ? (
            <button type="button" onClick={onTitleClick} className={titleActionClass}>
              {titleElement}
            </button>
          ) : (
            titleElement
          )}
        </h2>
        {description ? (
          <p className="theme-text-muted mt-1 text-pretty text-xs leading-normal">{description}</p>
        ) : null}
      </div>
      {actions ? <div data-index-card-actions className="contents">{actions}</div> : null}
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={isExpanded}
        aria-controls={resolvedContentId}
        aria-label={resolvedToggleLabel}
        className={cn("theme-index-card-toggle theme-focus-ring flex h-8 min-w-10 shrink-0 cursor-pointer items-center justify-center rounded-control transition-colors motion-reduce:transition-none", TOUCH_HALO)}
      >
        <ExpandIndicator isExpanded={isExpanded} iconSize={16} />
      </button>
    </header>
  );
}

export const IndexCard = memo(function IndexCard(props: IndexCardProps) {
  const {
    title,
    count,
    children,
    defaultExpanded = true,
    expanded,
    onExpandedChange,
    contentId,
    toggleLabel,
    tone = "default",
    substance,
  } = props;
  const t = useT();
  const generatedId = useId();
  const [uncontrolledExpanded, setUncontrolledExpanded] =
    useState(defaultExpanded);
  const collapsible = !substance || count > 3;
  const isExpanded = !collapsible || (expanded ?? uncontrolledExpanded);
  const resolvedContentId = contentId ?? `index-card-${generatedId}`;
  const resolvedToggleLabel = toggleLabel ?? (isExpanded
    ? t("Collapse {{base}}", { base: title })
    : t("Expand {{base}}", { base: title }));

  const handleToggle = useCallback(() => {
    const nextExpanded = !isExpanded;
    if (expanded === undefined) {
      setUncontrolledExpanded(nextExpanded);
    }
    onExpandedChange?.(nextExpanded);
  }, [expanded, isExpanded, onExpandedChange]);

  const Header = substance ? SubstanceCardHeader : DefaultCardHeader;

  return (
    <Surface
      asChild
      variant={tone === "dim" ? "indexDim" : "index"}
      padding="sm"
      radius="index"
      className={cn("group w-full [overflow-wrap:anywhere]", substance && "substance-card")}
    >
      <section>
        <Header
          {...props}
          collapsible={collapsible}
          isExpanded={isExpanded}
          resolvedContentId={resolvedContentId}
          resolvedToggleLabel={resolvedToggleLabel}
          handleToggle={handleToggle}
        />

        <div
          id={resolvedContentId}
          aria-hidden={!isExpanded}
          inert={!isExpanded}
          className={cn(
            "grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-[var(--motion-base)] motion-reduce:transition-none",
            isExpanded
              ? "grid-rows-[1fr] opacity-100"
              : "grid-rows-[0fr] opacity-0",
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <div className={substance ? "mt-3" : "mt-3 border-t border-dose-divider pt-3"}>{children}</div>
          </div>
        </div>
      </section>
    </Surface>
  );
});

interface IndexCardSectionProps {
  id?: string;
  title?: string;
  icon?: IconName;
  count?: number;
  children: ReactNode;
  showDivider?: boolean;
  substance?: boolean;
  titleHref?: string;
}

export const IndexCardSection = memo(function IndexCardSection({
  id,
  title,
  icon,
  count,
  children,
  showDivider = false,
  substance,
  titleHref,
}: IndexCardSectionProps) {
  const Heading = substance ? "h3" : "p";
  return (
    <div
      id={id}
      className={cn(
        showDivider && !substance &&
          "relative pt-6 before:absolute before:left-0 before:right-0 before:top-0 before:h-px before:bg-[image:var(--theme-horizontal-divider-image)] before:content-['']",
        id && "scroll-mt-24",
      )}
    >
      {title && (
        <Heading className={cn(
          "theme-index-card-section-label type-meta-label flex min-w-0 items-center gap-x-2 px-1",
          substance ? "mb-1 min-h-5" : "mb-1.5 flex-wrap gap-y-1",
        )}>
          {icon && (
            <Icon icon={icon} size={16} className="theme-icon-accent" />
          )}
          {titleHref ? (
            <SmartLink
              href={titleHref}
              className="theme-focus-ring min-w-0 rounded-chip underline-offset-4 hover:underline"
            >
              {title}
            </SmartLink>
          ) : (
            substance ? <span className="min-w-0 text-pretty">{title}</span> : title
          )}
          {count !== undefined && (substance ? (
            <>
              {" "}
              <span className="theme-text-muted shrink-0 font-medium tracking-normal tabular-nums">{count}</span>
            </>
          ) : (
            <IndexCardCountBadge count={count} size="sm" />
          ))}
        </Heading>
      )}
      {children}
    </div>
  );
});

interface IndexCardListProps {
  children: ReactNode;
}

export const IndexCardList = memo(function IndexCardList({
  children,
}: IndexCardListProps) {
  return <ul className="-mb-1 space-y-0.5 pb-1">{children}</ul>;
});

interface IndexCardListItemProps {
  id?: string;
  label: string;
  icon?: IconName;
  href?: string;
  onClick?: () => void;
  slug?: string;
  onSelect?: (slug: string) => void;
  meta?: ReactNode;
  actions?: ReactNode;
  depth?: 0 | 1;
}

export const IndexCardListItem = memo(function IndexCardListItem({
  id,
  label,
  icon,
  href,
  onClick,
  slug,
  onSelect,
  meta,
  actions,
  depth = 0,
}: IndexCardListItemProps) {
  const handleClick = useCallback(() => {
    if (onClick) {
      onClick();
    } else if (slug && onSelect) {
      onSelect(slug);
    }
  }, [onClick, slug, onSelect]);

  const selectable = onClick || (slug && onSelect);
  const className = cn(
    "theme-text-secondary mx-1 flex w-[calc(100%-0.5rem)] min-w-0 items-start gap-2 rounded-control py-2 pe-2 text-start text-sm leading-normal",
    depth === 1 ? "ps-7" : "ps-1",
    (href || selectable) && [
      "theme-index-card-link theme-focus-ring group/item cursor-pointer transition-colors motion-reduce:transition-none",
      TOUCH_PILL,
    ],
  );

  const content = (
    <>
      <span className="flex h-lh w-4 shrink-0 items-center justify-center" aria-hidden="true">
        {icon ? (
          <Icon icon={icon} size={16} />
        ) : (
          <span
            className={cn(
              "size-1.5 rounded-full",
              depth === 1 ? "border border-current opacity-60" : "theme-index-card-bullet",
            )}
          />
        )}
      </span>
      <span className="theme-index-card-label min-w-0 text-pretty">{label}</span>
      {meta ? (
        <span className="theme-text-muted ms-auto max-w-[45%] shrink-0 text-end text-xs leading-relaxed tabular-nums">
          {meta}
        </span>
      ) : null}
    </>
  );

  return (
    <li id={id} className={cn("flex min-w-0 items-center", id && "scroll-mt-24")}>
      {href ? (
        <SmartLink href={href} className={className}>
          {content}
        </SmartLink>
      ) : selectable ? (
        <button type="button" onClick={handleClick} className={className}>
          {content}
        </button>
      ) : (
        <span className={className}>{content}</span>
      )}
      {actions ? <div data-index-item-actions className="contents">{actions}</div> : null}
    </li>
  );
});
