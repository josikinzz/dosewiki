"use client";

import { memo, useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Surface } from "@/components/ui/surface";
import { TOUCH_PILL } from "@/components/ui/touchTargets";
import { isolateLatinNames } from "@/components/i18n/bidi";
import { useT, useUiLocale } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { scrollIntoViewRespectingMotion } from "@/utils/navigation";
import { ExpandIndicator } from "./ExpandButton";
import { Icon, type IconName } from "./Icon";
import { NewTabHint } from "./NewTabHint";
import { SmartLink } from "./SmartLink";
import { copyIndexList, indexListMarkdown, type IndexCopySection } from "./indexCardCopy";
import { MIN_COLLAPSIBLE_ITEMS, SHOW_RETURN_AFTER_ROWS } from "./indexCardRules";
import "@/styles/index-cards.css";

const EDITOR_BUILD = process.env.NEXT_PUBLIC_EDITOR_BUILD !== "false";

interface HeadingLinkProps {
  titleHref?: string;
  openTitleInNewTab?: boolean;
}

// Trimmed to the capitals, like the count beside it, so the two share a centre line.
const TITLE_TEXT = "block min-w-0 text-pretty [text-box:trim-both_cap_alphabetic]";

const NEW_TAB = { target: "_blank", rel: "noreferrer" } as const;

interface IndexCardProps extends HeadingLinkProps {
  title: string;
  icon: IconName;
  count: number;
  visibleRowCount?: number;
  countLabel?: string;
  children: ReactNode;
  defaultExpanded?: boolean;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  contentId?: string;
  description?: ReactNode;
  onTitleClick?: () => void;
  titleLinkLabel?: string;
  copySections?: readonly IndexCopySection[];
  toggleLabel?: string;
  tone?: "default" | "dim";
  hideIcon?: boolean;
  actions?: ReactNode;
}

function CardGlyphMenu({
  title,
  icon,
  titleHref,
  openTitleInNewTab,
  titleLinkLabel,
  copySections,
}: HeadingLinkProps & Pick<IndexCardProps, "title" | "icon" | "titleLinkLabel"> & {
  copySections: readonly IndexCopySection[];
}) {
  const t = useT();
  const firstItem = useRef<HTMLElement | null>(null);
  const [result, setResult] = useState<{ copied: boolean } | null>(null);
  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => setResult(null), 2000);
    return () => window.clearTimeout(timer);
  }, [result]);

  async function copy() {
    try {
      setResult({ copied: await copyIndexList(indexListMarkdown(title, copySections)) });
    } catch {
      setResult({ copied: false });
    }
  }

  const linkLabel = titleLinkLabel ?? t("Category page");
  const menuLabel = [title, titleHref && linkLabel, t("Copy list")].filter(Boolean).join(" · ");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="index-card-menu theme-focus-ring inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-control [@media(pointer:coarse)]:size-11"
          title={menuLabel}
          aria-label={menuLabel}
        >
          <Icon icon={icon} size={24} className="theme-index-card-icon-glyph" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={title}
        className="w-fit min-w-40 p-1"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          firstItem.current?.focus({ preventScroll: true });
        }}
      >
        {titleHref ? (
          <SmartLink
            ref={(node) => { firstItem.current = node; }}
            href={titleHref}
            {...(openTitleInNewTab && NEW_TAB)}
            aria-label={openTitleInNewTab
              ? t("{{label}} (opens in a new tab)", { label: `${linkLabel} · ${title}` })
              : `${linkLabel} · ${title}`}
            className="theme-focus-ring theme-menu-row flex items-center gap-1.5 rounded-control px-2 text-sm"
          >
            <Icon icon="lucide:arrow-right" size={16} />
            {linkLabel}
          </SmartLink>
        ) : null}
        <button
          ref={(node) => { if (!titleHref) firstItem.current = node; }}
          type="button"
          onClick={copy}
          aria-label={`${t("Copy list")} · ${title}`}
          title={t("Copy {{category}} list to clipboard", { category: title })}
          data-copy-state={result ? result.copied ? "copied" : "error" : "idle"}
          className="index-card-copy theme-focus-ring theme-menu-row flex w-full cursor-pointer items-center gap-1.5 rounded-control px-2 text-sm"
        >
          <Icon icon={!result ? "lucide:copy" : result.copied ? "lucide:check" : "lucide:triangle-alert"} size={16} />
          <span role="status">{!result ? t("Copy list") : result.copied ? t("Copied") : t("Copy failed")}</span>
        </button>
      </PopoverContent>
    </Popover>
  );
}

export const IndexCard = memo(function IndexCard({
  title,
  icon,
  count,
  visibleRowCount = count,
  countLabel,
  children,
  defaultExpanded = true,
  expanded,
  onExpandedChange,
  contentId,
  description,
  titleHref,
  openTitleInNewTab,
  onTitleClick,
  titleLinkLabel,
  copySections,
  toggleLabel,
  tone = "default",
  hideIcon,
  actions,
}: IndexCardProps) {
  const t = useT();
  const shownTitle = isolateLatinNames(useUiLocale(), title);
  const generatedId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [uncontrolledExpanded, setUncontrolledExpanded] = useState(defaultExpanded);
  const collapsible = count >= MIN_COLLAPSIBLE_ITEMS;
  const isExpanded = !collapsible || (expanded ?? uncontrolledExpanded);
  const listId = contentId ?? `index-card-${generatedId}`;
  const countId = `${listId}-count`;
  const titleId = `${listId}-title`;
  const total = countLabel ?? (count === 1 ? t("1 item") : t("{{count}} items", { count }));
  const disclosure = toggleLabel ?? (isExpanded
    ? t("Collapse {{base}}", { base: title })
    : t("Expand {{base}}", { base: title }));
  const titleAction = cn("index-card-name theme-focus-ring min-h-10 cursor-pointer rounded-chip underline-offset-4 hover:underline", TOUCH_PILL);
  const badge = (
    <span title={total} className="shrink-0">
      <span aria-hidden="true" className="theme-index-card-count inline-flex min-h-5 min-w-5 items-center justify-center rounded-chip px-1.5 align-middle text-xs font-semibold leading-tight tabular-nums tracking-normal">
        <span className="block [text-box:trim-both_cap_alphabetic]">{count}</span>
      </span>
      <span id={countId} className="sr-only">{total}</span>
    </span>
  );

  function toggle() {
    if (expanded === undefined) setUncontrolledExpanded(!isExpanded);
    onExpandedChange?.(!isExpanded);
  }

  return (
    <Surface
      asChild
      variant={tone === "dim" ? "indexDim" : "index"}
      padding="sm"
      radius="index"
      className="index-card group w-full min-w-0 [overflow-wrap:anywhere]"
    >
      <section>
        <header>
          <div className="flex min-w-0 items-center gap-1 sm:gap-2">
            {hideIcon ? null : count > 0 && copySections?.length ? (
              <CardGlyphMenu
                title={title}
                icon={icon}
                titleHref={titleHref}
                openTitleInNewTab={openTitleInNewTab}
                titleLinkLabel={titleLinkLabel}
                copySections={copySections}
              />
            ) : (
              <span className="index-card-menu inline-flex size-10 shrink-0 items-center justify-center [@media(pointer:coarse)]:size-11">
                <Icon icon={icon} size={24} className="theme-index-card-icon-glyph" />
              </span>
            )}
            <h2
              ref={heading}
              id={`${listId}-heading`}
              tabIndex={-1}
              aria-labelledby={titleId}
              aria-describedby={collapsible ? undefined : countId}
              className="theme-index-card-title theme-focus-ring index-card-heading flex min-h-10 min-w-0 flex-1 scroll-mt-24 items-center gap-2 rounded-control text-start text-base font-semibold leading-snug tracking-tight sm:text-lg"
            >
              {titleHref ? (
                <SmartLink id={titleId} href={titleHref} className={titleAction} {...(openTitleInNewTab && NEW_TAB)}>
                  <span className={TITLE_TEXT}>{shownTitle}{openTitleInNewTab && <>{" "}<NewTabHint /></>}</span>
                </SmartLink>
              ) : onTitleClick ? (
                <button id={titleId} type="button" onClick={onTitleClick} className={titleAction}><span className={TITLE_TEXT}>{shownTitle}</span></button>
              ) : (
                <span id={titleId} className={TITLE_TEXT}>{shownTitle}</span>
              )}
              {collapsible ? (
                <button
                  type="button"
                  onClick={toggle}
                  aria-expanded={isExpanded}
                  aria-controls={listId}
                  aria-label={disclosure}
                  aria-describedby={countId}
                  data-index-card-disclosure=""
                  className={cn(
                    "theme-index-card-toggle theme-focus-ring flex min-h-10 shrink-0 grow cursor-pointer items-center gap-2 rounded-control transition-colors motion-reduce:transition-none",
                    TOUCH_PILL,
                  )}
                >
                  {badge}
                  <ExpandIndicator isExpanded={isExpanded} iconSize={16} className="ms-auto" />
                </button>
              ) : badge}
            </h2>
            {actions ? <div data-index-card-actions className="contents">{actions}</div> : null}
          </div>
          {description && <p className="theme-text-muted mt-1 text-pretty text-xs leading-normal">{description}</p>}
        </header>
        <div
          id={listId}
          aria-hidden={!isExpanded}
          inert={!isExpanded}
          className={cn(
            "grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-base motion-reduce:transition-none",
            isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
          )}
        >
          <div className="relative min-h-0 overflow-hidden">
            <div className="mt-3">
              {children}
              {visibleRowCount >= SHOW_RETURN_AFTER_ROWS && (
                <button
                  type="button"
                  className={cn("theme-focus-ring theme-text-muted mt-2 inline-flex min-h-9 max-w-full cursor-pointer items-center gap-1.5 rounded-control px-1 text-start text-xs underline-offset-4 hover:underline", TOUCH_PILL)}
                  onClick={() => {
                    if (!heading.current) return;
                    heading.current.focus({ preventScroll: true });
                    scrollIntoViewRespectingMotion(heading.current);
                  }}
                >
                  <Icon icon="lucide:arrow-up" size={14} className="shrink-0" />
                  {t("Back to {{category}}", { category: title })}
                </button>
              )}
            </div>
          </div>
        </div>
      </section>
    </Surface>
  );
});

interface IndexCardSectionProps extends HeadingLinkProps {
  id?: string;
  title?: string;
  icon?: IconName;
  count?: number;
  children: ReactNode;
  parentTitle?: string;
  sectionMeta?: ReactNode;
  actions?: ReactNode;
}

export const IndexCardSection = memo(function IndexCardSection({
  id,
  title,
  icon,
  count,
  children,
  titleHref,
  openTitleInNewTab,
  parentTitle,
  sectionMeta,
  actions,
}: IndexCardSectionProps) {
  return (
    <div id={id} className={cn("index-card-section", id && "scroll-mt-24")}>
      {title && (
        <div className="mb-1 flex min-w-0 items-center gap-2 px-1">
          <h3 className="theme-index-card-section-label type-meta-label flex min-h-5 min-w-0 items-center gap-2">
            {icon && <Icon icon={icon} size={16} className="theme-icon-accent shrink-0" />}
            {titleHref ? (
              <SmartLink
                href={titleHref}
                {...(openTitleInNewTab && NEW_TAB)}
                className={cn("theme-focus-ring flex min-w-0 items-center rounded-chip text-pretty underline-offset-4 hover:underline", TOUCH_PILL)}
              >
                {parentTitle && <><span className="sr-only">{parentTitle} —</span>{" "}</>}
                {title}{openTitleInNewTab && <>{" "}<NewTabHint /></>}
              </SmartLink>
            ) : <span className="min-w-0 text-pretty">{title}</span>}
            {count !== undefined && <>{" "}<span className="theme-text-muted shrink-0 font-medium tracking-normal tabular-nums">{count}</span></>}
            {sectionMeta && <>{" "}{sectionMeta}</>}
          </h3>
          {actions && <div className="ms-auto shrink-0">{actions}</div>}
        </div>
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
  labelLang?: string;
  labelDir?: "ltr" | "rtl";
  icon?: IconName;
  href?: string;
  onClick?: () => void;
  slug?: string;
  onSelect?: (slug: string) => void;
  meta?: ReactNode;
  labelSuffix?: ReactNode;
  /** Additional links must sit outside the primary row link. */
  details?: ReactNode;
  reportSlug?: string;
  actions?: ReactNode;
  depth?: 0 | 1;
}

export const IndexCardListItem = memo(function IndexCardListItem({
  id,
  label,
  labelLang,
  labelDir,
  icon,
  href,
  onClick,
  slug,
  onSelect,
  meta,
  labelSuffix,
  details,
  reportSlug,
  actions,
  depth = 0,
}: IndexCardListItemProps) {
  const locale = useUiLocale();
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
    interactive && "theme-index-card-link theme-focus-ring-inset",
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
      <span lang={labelLang} dir={labelDir} className="theme-index-card-label min-w-0 text-pretty">{labelLang ? label : isolateLatinNames(locale, label)}{labelSuffix}</span>
      {meta ? <span className="index-row-meta theme-text-muted">{meta}</span> : null}
    </>
  );

  return (
    <li id={id} className="index-row" data-report-slug={reportSlug}>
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
      {details ? <div className="index-row-details theme-text-muted text-xs leading-snug">{details}</div> : null}
      {/* Public builds stub the editor actions to null. Skip their wrapper. */}
      {actions && EDITOR_BUILD ? (
        <div data-index-item-actions className="contents">{actions}</div>
      ) : null}
    </li>
  );
});
