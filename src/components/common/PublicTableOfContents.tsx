"use client";

import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import { Icon } from "@/components/common/Icon";
import { msg, useT } from "@/i18n/client";
import { cn } from "@/lib/utils";
import type { PublicTableOfContentsItem } from "./publicTableOfContentsItem";
import { useTocNavigation } from "./useTocNavigation";

export function useActiveSection(ids: string[]): string | null {
  return useTocNavigation(ids).activeId;
}

export type { PublicTableOfContentsItem } from "./publicTableOfContentsItem";

interface PublicTableOfContentsProps {
  items: PublicTableOfContentsItem[];
  title?: string;
  className?: string;
  variant?: "panel" | "bare";
  movableIds?: readonly string[];
  onMoveItem?: (
    id: string,
    targetId: string,
    position: "before" | "after",
  ) => void;
}

interface DropTarget {
  id: string;
  position: "before" | "after";
}

export const PublicTableOfContents = memo(function PublicTableOfContents({
  items,
  title = msg("Contents"),
  className,
  variant = "panel",
  movableIds,
  onMoveItem,
}: PublicTableOfContentsProps) {
  const t = useT();
  const titleId = useId();
  const isBare = variant === "bare";
  const ids = useMemo(() => items.map((item) => item.id), [items]);
  const { activeId, handleClick } = useTocNavigation(ids);
  const currentLink = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const link = currentLink.current;
    const rail = link?.closest<HTMLElement>("[data-toc-scroll]");
    if (!rail || !link) return;

    // Scroll only the rail. Moving the window here would feed back into the scroll spy.
    const reveal = () => {
      if (!rail.clientHeight || rail.scrollHeight <= rail.clientHeight) return;
      if (rail.contains(document.activeElement) && document.activeElement !== link) return;
      const row = link.getBoundingClientRect();
      const bounds = rail.getBoundingClientRect();
      if (row.top < bounds.top) rail.scrollTop += row.top - bounds.top;
      else if (row.bottom > bounds.bottom) rail.scrollTop += row.bottom - bounds.bottom;
    };
    reveal();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(reveal);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [activeId]);

  const draggingIdRef = useRef<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const canReorder = Boolean(onMoveItem && movableIds?.length);
  const movableItemIds = canReorder
    ? items
        .filter((item) => movableIds?.includes(item.id) ?? false)
        .map((item) => item.id)
    : [];

  const endDrag = useCallback(() => {
    draggingIdRef.current = null;
    setDraggingId(null);
    setDropTarget(null);
  }, []);

  const handleDragStart = (id: string, event: DragEvent<HTMLElement>) => {
    draggingIdRef.current = id;
    setDraggingId(id);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", id);
    const row = event.currentTarget.closest("li");
    if (row) {
      event.dataTransfer.setDragImage(row, 12, row.offsetHeight / 2);
    }
  };

  const handleReorderKeyDown = (
    id: string,
    event: KeyboardEvent<HTMLButtonElement>,
  ) => {
    const index = movableItemIds.indexOf(id);
    if (index === -1) return;
    if (event.key === "ArrowUp" && index > 0) {
      event.preventDefault();
      onMoveItem?.(id, movableItemIds[index - 1], "before");
    } else if (
      event.key === "ArrowDown" &&
      index < movableItemIds.length - 1
    ) {
      event.preventDefault();
      onMoveItem?.(id, movableItemIds[index + 1], "after");
    }
  };

  const handleDragOver = (id: string, event: DragEvent<HTMLElement>) => {
    const dragging = draggingIdRef.current;
    if (!dragging || !movableIds?.includes(id)) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const bounds = event.currentTarget.getBoundingClientRect();
    const position =
      event.clientY < bounds.top + bounds.height / 2 ? "before" : "after";
    setDropTarget((previous) =>
      previous?.id === id && previous.position === position
        ? previous
        : { id, position },
    );
  };

  const handleDrop = (id: string, event: DragEvent<HTMLElement>) => {
    const dragging = draggingIdRef.current;
    if (!dragging || !movableIds?.includes(id)) {
      return;
    }
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    const position =
      event.clientY < bounds.top + bounds.height / 2 ? "before" : "after";
    onMoveItem?.(dragging, id, position);
    endDrag();
  };

  if (items.length === 0) {
    return null;
  }

  return (
    <div className={cn("w-full", isBare ? null : "max-w-xs", className)} data-nosnippet>
      <div className={isBare ? "px-1" : "theme-article-toc-panel rounded-card border p-3"}>
        <h2 id={titleId} className="theme-text-muted type-meta-label mb-2 px-2.5 pt-1 wrap-anywhere">
          {t(title)}
        </h2>
        <nav aria-labelledby={titleId}>
          <ol className="space-y-0.5">
            {items.map((item) => {
              const isAccent = item.tone === "accent";
              const isWarning = item.tone === "warning";
              const isActive = item.id === activeId;
              const isMovable =
                canReorder && (movableIds?.includes(item.id) ?? false);
              const isDropTarget =
                dropTarget?.id === item.id && draggingId !== item.id;

              // Either visible part of a movable row accepts the drop. The list
              // item itself keeps its native semantics and no extra tab stop.
              const dropHandlers = isMovable
                ? {
                    onDragOver: (event: DragEvent<HTMLElement>) =>
                      handleDragOver(item.id, event),
                    onDrop: (event: DragEvent<HTMLElement>) =>
                      handleDrop(item.id, event),
                  }
                : {};

              return (
                <li
                  key={item.id}
                  className={isMovable ? "theme-toc-reorder-row" : undefined}
                  data-dragging={draggingId === item.id ? "true" : undefined}
                  data-drop={isDropTarget ? dropTarget?.position : undefined}
                >
                  {isMovable ? (
                    <button
                      type="button"
                      className="theme-toc-drag-handle theme-focus-ring"
                      draggable
                      {...dropHandlers}
                      aria-label={t("Reorder {{label}}", { label: item.label })}
                      title={t("Drag to reorder")}
                      onDragStart={(event) => handleDragStart(item.id, event)}
                      onDragEnd={endDrag}
                      onKeyDown={(event) => handleReorderKeyDown(item.id, event)}
                    >
                      <Icon icon="lucide:grip-vertical" size={14} />
                    </button>
                  ) : null}
                  <a
                    {...dropHandlers}
                    ref={isActive ? currentLink : undefined}
                    href={`#${item.id}`}
                    onClick={(event) => handleClick(item.id, event)}
                    data-active={isActive ? "true" : undefined}
                    data-tone={item.tone}
                    aria-current={isActive ? "true" : undefined}
                    className={cn(
                      "theme-article-toc-item group flex min-h-9 w-full items-center gap-2.5 rounded-control border border-transparent px-2.5 py-1.5 text-left text-sm leading-snug font-medium transition-[background-color,color,border-color,box-shadow] motion-reduce:transition-none [@media(pointer:coarse)]:min-h-11",
                      isWarning
                        ? undefined
                        : isAccent
                          ? "theme-badge-surface"
                          : "theme-text-secondary",
                    )}
                  >
                    <span
                      className={cn(
                        "theme-article-toc-item-icon flex h-4 w-4 shrink-0 items-center justify-center transition-colors motion-reduce:transition-none",
                        isWarning
                          ? "text-[var(--theme-warning-text)]"
                          : isAccent
                            ? "theme-accent-emphasis"
                            : "theme-text-faint group-hover:text-[var(--theme-accent-strong)]",
                      )}
                    >
                      <Icon icon={item.icon} size={16} />
                    </span>
                    <span className="min-w-0 flex-1 wrap-anywhere">{item.label}</span>
                  </a>
                </li>
              );
            })}
          </ol>
        </nav>
      </div>
    </div>
  );
});
