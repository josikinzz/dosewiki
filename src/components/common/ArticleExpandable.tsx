"use client";

import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { ExpandButton } from "@/components/common/ExpandButton";
import { useT } from "@/i18n/client";
import { cn } from "@/lib/utils";

export type ExpandableListState<T> = {
  hiddenCount: number;
  isExpanded: boolean;
  /** Each slice is rendered separately so the trigger stays at the break. */
  items: readonly T[];
  startIndex: number;
  toggle: () => void;
};

export type ExpandableListProps<T> = {
  ariaLabelBase: string;
  children?: (state: ExpandableListState<T>) => ReactNode;
  className?: string;
  collapsedCount?: number;
  defaultExpanded?: boolean;
  hasCollapsedItems?: boolean;
  id?: string;
  itemClassName?: string;
  items: readonly T[];
  listClassName?: string;
  listType?: "ol" | "ul";
  renderItem?: (
    item: T,
    index: number,
    state: ExpandableListState<T>,
  ) => ReactNode;
  /** Keep hidden citations in document order for their return links. */
  keepMounted?: boolean;
  /** Exposes each custom `children` slice as a list of `listitem` rows. */
  sliceRole?: "list";
  toggleButtonClassName?: string;
  toggleClassName?: string;
  toggleContent?: ReactNode;
  visibleItems?: readonly T[];
};

export function ExpandableList<T>({
  ariaLabelBase,
  children,
  className,
  collapsedCount = 0,
  defaultExpanded = false,
  hasCollapsedItems,
  id,
  itemClassName,
  items,
  listClassName,
  listType: List = "ol",
  renderItem,
  keepMounted = false,
  sliceRole,
  toggleButtonClassName,
  toggleClassName,
  toggleContent,
  visibleItems,
}: ExpandableListProps<T>) {
  const t = useT();
  const generatedId = useId();
  const panelId = id ?? `expandable-list-${generatedId.replace(/:/g, "")}`;
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const toggle = () => setIsExpanded((expanded) => !expanded);
  const preview =
    hasCollapsedItems === false
      ? items
      : (visibleItems ??
        items.slice(0, Math.max(0, items.length - collapsedCount)));
  const hiddenCount = Math.max(0, items.length - preview.length);

  function renderSlice(
    slice: readonly T[],
    startIndex: number,
    reveal = false,
  ) {
    const state = { hiddenCount, isExpanded, items: slice, startIndex, toggle };
    if (children) return children(state);
    if (!renderItem) return null;

    return (
      <List
        className={cn("space-y-2", listClassName)}
        start={List === "ol" && startIndex > 0 ? startIndex + 1 : undefined}
      >
        {slice.map((item, index) => (
          <li
            key={startIndex + index}
            className={cn(
              reveal && !defaultExpanded && "theme-reveal-enter",
              itemClassName,
            )}
          >
            {renderItem(item, startIndex + index, state)}
          </li>
        ))}
      </List>
    );
  }

  return (
    <div
      className={cn("flex min-w-0 flex-col gap-3", className)}
      data-expanded={isExpanded}
    >
      {preview.length > 0 && (
        <div
          data-expandable-preview=""
          id={hiddenCount === 0 ? id : undefined}
          role={sliceRole}
        >
          {renderSlice(preview, 0)}
        </div>
      )}
      {hiddenCount > 0 && (
        <>
          <div
            data-expandable-toggle=""
            className={cn("flex justify-center", toggleClassName)}
          >
            <ExpandButton
              isExpanded={isExpanded}
              onToggle={toggle}
              variant="count"
              count={hiddenCount}
              className={toggleButtonClassName}
              // A fixed name: aria-expanded already announces the state.
              ariaLabel={t("{{label}}, {{count}} more", {
                label: ariaLabelBase,
                count: hiddenCount,
              })}
              ariaControls={panelId}
            >
              {toggleContent}
            </ExpandButton>
          </div>
          <div
            data-expandable-rest=""
            id={panelId}
            hidden={!isExpanded}
            role={sliceRole}
          >
            {(isExpanded || keepMounted) &&
              renderSlice(items.slice(preview.length), preview.length, true)}
          </div>
        </>
      )}
    </div>
  );
}

export type ExpandableTextProps = {
  ariaLabelBase: string;
  buttonClassName?: string;
  children: ReactNode;
  className?: string;
  collapsedClassName?: string;
  contentClassName?: string;
  defaultExpanded?: boolean;
  id?: string;
  maxLines?: number;
  toggleClassName?: string;
};

type LineClampStyle = CSSProperties & {
  WebkitBoxOrient?: "vertical";
  WebkitLineClamp?: number;
};

export function ExpandableText({
  ariaLabelBase,
  buttonClassName,
  children,
  className,
  collapsedClassName,
  contentClassName,
  defaultExpanded = false,
  id,
  maxLines = 4,
  toggleClassName,
}: ExpandableTextProps) {
  const t = useT();
  const generatedId = useId();
  const panelId = id ?? `expandable-text-${generatedId.replace(/:/g, "")}`;
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const collapsedStyle: LineClampStyle | undefined = isExpanded
    ? undefined
    : {
        WebkitBoxOrient: "vertical",
        WebkitLineClamp: maxLines,
        display: "-webkit-box",
        overflow: "hidden",
      };

  return (
    <div
      className={cn("min-w-0 space-y-3", className)}
      data-expanded={isExpanded}
    >
      <div
        id={panelId}
        className={cn(
          "theme-text-secondary text-sm leading-relaxed text-pretty wrap-anywhere",
          !isExpanded && collapsedClassName,
          contentClassName,
        )}
        data-expanded={isExpanded}
        style={collapsedStyle}
      >
        {children}
      </div>
      <div className={cn("flex justify-start", toggleClassName)}>
        <ExpandButton
          isExpanded={isExpanded}
          onToggle={() => setIsExpanded((expanded) => !expanded)}
          className={buttonClassName}
          ariaLabel={
            isExpanded
              ? t("Collapse {{base}}", { base: ariaLabelBase })
              : t("Expand {{base}}", { base: ariaLabelBase })
          }
          ariaControls={panelId}
        />
      </div>
    </div>
  );
}
