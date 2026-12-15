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

const EDITOR_BUILD = process.env.NEXT_PUBLIC_EDITOR_BUILD !== "false";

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
  /**
   * Title, count and chevron form one disclosure button. A `titleHref` moves into
   * the glyph menu; with `hideIcon`, render any link inside the card body instead.
   * Implied when a non-substance card has both `titleHref` and `onIconClick`.
   */
  unifiedDisclosureHeader?: boolean;
  /** Label for the `titleHref` row in the glyph menu of a non-substance card. */
  titleLinkLabel?: string;
}

export function IndexCardCountBadge({
  count,
  size = "md",
  id,
}: {
  count: number;
  size?: "sm" | "md";
  id?: string;
}) {
  const t = useT();
  const label = count === 1 ? t("1 item") : t("{{count}} items", { count });
  return (
    <span
      className={cn(
        "theme-index-card-count inline-flex min-h-5 min-w-5 shrink-0 items-center justify-center rounded-chip px-1.5 align-middle text-xs font-semibold leading-tight tabular-nums tracking-normal",
        size === "sm" && "theme-index-card-count-sm",
      )}
    >
      <span aria-hidden="true" className="block [text-box:trim-both_cap_alphabetic]">{count}</span>
      <span id={id} className="sr-only">{label}</span>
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

function CardGlyphMenu({
  title,
  icon,
  iconSize,
  triggerClassName,
  linkHref,
  linkLabel,
  linkIcon,
  onCopy,
  copyLabel,
  copyState = "idle",
}: {
  title: string;
  icon: IconName;
  iconSize: number;
  triggerClassName?: string;
  linkHref?: string;
  linkLabel: string;
  linkIcon: IconName;
  onCopy?: () => void;
  copyLabel?: string;
  copyState?: "idle" | "copied" | "error";
}) {
  const t = useT();
  const firstItemRef = useRef<HTMLElement | null>(null);
  const menuLabel = [title, linkHref && linkLabel, onCopy && t("Copy list")].filter(Boolean).join(" · ");
  const copied = copyState === "copied";
  const failed = copyState === "error";
  const feedback = copied ? t("Copied") : failed ? t("Copy failed") : "";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "theme-focus-ring inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-control [@media(pointer:coarse)]:size-11",
            triggerClassName,
          )}
          title={menuLabel}
          aria-label={menuLabel}
        >
          <Icon icon={icon} size={iconSize} className="theme-index-card-icon-glyph" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={title}
        className="w-fit min-w-40 p-1"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          firstItemRef.current?.focus({ preventScroll: true });
        }}
      >
        {linkHref ? (
          <SmartLink
            ref={(node: HTMLAnchorElement | null) => {
              firstItemRef.current = node;
            }}
            href={linkHref}
            aria-label={`${linkLabel} · ${title}`}
            className="theme-focus-ring theme-menu-row flex items-center gap-1.5 rounded-control px-2 text-sm"
          >
            <Icon icon={linkIcon} size={16} />
            {linkLabel}
          </SmartLink>
        ) : null}
        {onCopy ? (
          <button
            ref={(node) => {
              if (!linkHref) firstItemRef.current = node;
            }}
            type="button"
            onClick={onCopy}
            aria-label={`${t("Copy list")} · ${title}`}
            title={copyLabel ?? t("Copy {{category}} list to clipboard", { category: title })}
            data-copy-state={copyState}
            className="substance-card-copy theme-focus-ring theme-menu-row flex w-full cursor-pointer items-center gap-1.5 rounded-control px-2 text-sm"
          >
            <Icon icon={copied ? "lucide:check" : failed ? "lucide:triangle-alert" : "lucide:copy"} size={16} />
            <span role="status">{feedback || t("Copy list")}</span>
          </button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

/** Keeps the count on the same line as the title's last word. */
function TitleWithCount({ title, count, countId }: { title: string; count: number; countId?: string }) {
  const split = title.lastIndexOf(" ") + 1;
  return (
    <span data-index-card-title-text className="min-w-0 [overflow-wrap:break-word]">
      {title.slice(0, split)}
      <span className="whitespace-nowrap">
        {title.slice(split)}
        {"\u00a0"}
        <IndexCardCountBadge count={count} id={countId} />
      </span>
    </span>
  );
}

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

  const classLinkLabel = hasGuide ? t("Class guide") : t("Class list");
  return (
    <header>
      <div className="flex min-w-0 items-center gap-1 sm:gap-2">
        {titleHref ? (
          <CardGlyphMenu
            title={title}
            icon={icon}
            iconSize={26}
            triggerClassName="substance-class-actions"
            linkHref={titleHref}
            linkLabel={classLinkLabel}
            linkIcon={hasGuide ? "lucide:book-open" : "lucide:list"}
            onCopy={count > 0 ? onIconClick : undefined}
            copyLabel={iconActionLabel}
            copyState={copyState}
          />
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
  copyState = "idle",
  hideIcon,
  actions,
  unifiedDisclosureHeader,
  titleLinkLabel,
  isExpanded,
  resolvedContentId,
  resolvedToggleLabel,
  handleToggle,
}: CardHeaderProps) {
  const t = useT();
  const unified = unifiedDisclosureHeader || Boolean(titleHref && onIconClick && !hideIcon);
  const menuHref = unified ? titleHref : undefined;
  const countId = `${resolvedContentId}-count`;
  const glyph = (
    <Icon
      icon={iconActiveState ? "lucide:check" : icon}
      size={28}
      className={iconActiveState ? "text-dose-success" : "theme-index-card-icon-glyph transition-colors"}
    />
  );

  const iconElement = hideIcon ? null : onIconClick || menuHref ? (
    <CardGlyphMenu
      title={title}
      icon={iconActiveState ? "lucide:check" : icon}
      iconSize={28}
      triggerClassName="theme-index-card-icon transition-colors hover:[background:var(--theme-frosted-control-on-panel-hover-bg)] motion-reduce:transition-none"
      linkHref={menuHref}
      linkLabel={titleLinkLabel ?? t("Category page")}
      linkIcon="lucide:list"
      onCopy={onIconClick}
      copyLabel={iconActionLabel}
      copyState={iconActiveState && copyState === "idle" ? "copied" : copyState}
    />
  ) : (
    <div className="flex size-8 shrink-0 items-center justify-center">{glyph}</div>
  );

  if (unified) {
    return (
      <header>
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          {iconElement}
          <h2
            id={`${resolvedContentId}-heading`}
            className="theme-index-card-title min-w-0 flex-1 text-start text-base font-semibold leading-snug tracking-tight sm:text-lg"
          >
            <button
              type="button"
              onClick={handleToggle}
              aria-expanded={isExpanded}
              aria-controls={resolvedContentId}
              aria-label={resolvedToggleLabel}
              aria-describedby={countId}
              data-index-card-disclosure=""
              className={cn(
                "theme-focus-ring flex min-h-10 w-full cursor-pointer items-start gap-2 rounded-control py-1.5 text-start transition-colors hover:[background:var(--theme-frosted-control-on-panel-hover-bg)] motion-reduce:transition-none",
                TOUCH_PILL,
              )}
            >
              <span className="min-w-0 flex-1 text-pretty">
                <TitleWithCount title={title} count={count} countId={countId} />
              </span>
              <span className="theme-index-card-toggle flex h-lh min-w-8 shrink-0 items-center justify-center">
                <ExpandIndicator isExpanded={isExpanded} iconSize={16} />
              </span>
            </button>
          </h2>
          {actions ? <div data-index-card-actions className="contents">{actions}</div> : null}
        </div>
        {description ? (
          <p className="theme-text-muted mt-1 text-pretty text-xs leading-normal">{description}</p>
        ) : null}
      </header>
    );
  }

  const titleElement = <TitleWithCount title={title} count={count} />;
  const titleActionClass = cn(
    "theme-focus-ring block max-w-full cursor-pointer rounded-chip text-start underline-offset-4 hover:[&_[data-index-card-title-text]]:underline",
    TOUCH_HALO_Y,
  );

  return (
    <header className="flex min-w-0 items-center gap-2.5">
      {iconElement}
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
      className={cn("group w-full [overflow-wrap:break-word]", substance && "substance-card")}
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
  /** Prefixed to the link's accessible name, so repeated labels stay distinct. */
  parentTitle?: string;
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
  parentTitle,
}: IndexCardSectionProps) {
  const linked = Boolean(titleHref) && !substance;
  const countBadge = count === undefined ? null : substance ? (
    <>
      {" "}
      <span className="theme-text-muted shrink-0 font-medium tracking-normal tabular-nums">{count}</span>
    </>
  ) : (
    <IndexCardCountBadge count={count} size="sm" />
  );
  const label = (
    <>
      {icon && <Icon icon={icon} size={16} className="theme-icon-accent shrink-0" />}
      <span data-section-title className="min-w-0 text-pretty">
        {parentTitle && linked ? <><span className="sr-only">{`${parentTitle} —`}</span>{" "}</> : null}
        {title}
      </span>
      {" "}
      {countBadge}
    </>
  );
  return (
    <div
      id={id}
      className={cn(
        showDivider && !substance &&
          cn(
            "relative before:absolute before:left-0 before:right-0 before:top-0 before:h-px before:bg-[image:var(--theme-horizontal-divider-image)] before:content-['']",
            linked ? "pt-3" : "pt-6",
          ),
        id && "scroll-mt-24",
      )}
    >
      {title && (
        <h3 className={cn(
          "theme-index-card-section-label type-meta-label flex min-w-0 items-center gap-x-2",
          substance ? "mb-1 min-h-5 px-1" : linked ? "mb-0.5" : "mb-1.5 flex-wrap gap-y-1 px-1",
        )}>
          {linked && titleHref ? (
            <SmartLink
              href={titleHref}
              className={cn(
                "theme-focus-ring flex min-h-8 min-w-0 flex-1 items-center gap-x-2 rounded-chip px-1 py-1.5 underline-offset-4 hover:[&_[data-section-title]]:underline",
                TOUCH_PILL,
              )}
            >
              {label}
            </SmartLink>
          ) : substance && titleHref ? (
            <SmartLink
              href={titleHref}
              className="theme-focus-ring min-w-0 rounded-chip underline-offset-4 hover:underline"
            >
              {label}
            </SmartLink>
          ) : (
            label
          )}
        </h3>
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
  const interactive = Boolean(href || selectable);
  // Compact classes keep a long index from repeating the same utility string.
  const className = cn(
    "index-row-target theme-text-secondary",
    interactive && "theme-index-card-link theme-focus-ring",
  );
  const depthAttribute = depth === 1 ? "1" : undefined;

  const content = (
    <>
      <span className="index-row-mark" aria-hidden="true">
        {icon ? (
          <Icon icon={icon} size={16} />
        ) : (
          <span
            className={cn("index-row-dot", depth !== 1 && "theme-index-card-bullet")}
            data-depth={depthAttribute}
          />
        )}
      </span>
      <span className="theme-index-card-label min-w-0 text-pretty">{label}</span>
      {meta ? <span className="index-row-meta theme-text-muted">{meta}</span> : null}
    </>
  );

  return (
    <li id={id} className="index-row">
      {href ? (
        <SmartLink href={href} className={className} data-depth={depthAttribute}>
          {content}
        </SmartLink>
      ) : selectable ? (
        <button type="button" onClick={handleClick} className={className} data-depth={depthAttribute}>
          {content}
        </button>
      ) : (
        <span className={className} data-depth={depthAttribute}>{content}</span>
      )}
      {/* Public builds stub the editor actions to null. Skip their wrapper. */}
      {actions && EDITOR_BUILD ? (
        <div data-index-item-actions className="contents">{actions}</div>
      ) : null}
    </li>
  );
});
