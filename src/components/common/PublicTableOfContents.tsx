"use client";

import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { Icon, type IconName } from "@/components/common/Icon";
import { msg, useT } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { isPlainLeftClick, scrollIntoViewRespectingMotion } from "@/utils/navigation";

const SCROLLSPY_TOP_OFFSET = 140;

export function useActiveSection(ids: string[]): string | null {
  const idsKey = ids.join("|");
  const [activeId, setActiveId] = useState<string | null>(() => ids[0] ?? null);

  useEffect(() => {
    if (typeof window === "undefined" || ids.length === 0) {
      return;
    }

    let frame = 0;

    const compute = () => {
      frame = 0;
      let current: string | null = null;
      let topOffset: number | null = null;
      for (const id of ids) {
        const element = document.getElementById(id);
        if (!element) {
          continue;
        }
        topOffset ??= Math.max(
          SCROLLSPY_TOP_OFFSET,
          Number.parseFloat(window.getComputedStyle(element).scrollMarginTop) || 0,
        );
        if (element.getBoundingClientRect().top - topOffset <= 1) {
          current = id;
        } else {
          break;
        }
      }
      if (current === null) {
        current = ids[0] ?? null;
      }
      setActiveId((previous) => (previous === current ? previous : current));
    };

    const schedule = () => {
      if (frame === 0) {
        frame = window.requestAnimationFrame(compute);
      }
    };

    compute();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);

    return () => {
      if (frame !== 0) {
        window.cancelAnimationFrame(frame);
      }
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [idsKey]);

  return activeId;
}

export interface PublicTableOfContentsItem {
  id: string;
  label: string;
  icon: IconName;
  tone?: "default" | "accent" | "warning";
}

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
  const isBare = variant === "bare";
  const activeId = useActiveSection(items.map((item) => item.id));
  const handleClick = useCallback((id: string, event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(event)) {
      return;
    }

    event.preventDefault();

    const element = document.getElementById(id);
    if (element) {
      scrollIntoViewRespectingMotion(element);
    }

    const hash = `#${id}`;
    if (window.location.hash !== hash) {
      window.location.hash = hash;
    }
  }, []);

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

  const handleDragOver = (id: string, event: DragEvent<HTMLLIElement>) => {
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

  const handleDrop = (id: string, event: DragEvent<HTMLLIElement>) => {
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
      <div className={cn(isBare ? "px-1" : "theme-article-toc-panel rounded-card border p-4")}>
        <div className={cn("space-y-2.5", isBare ? "mb-2 px-1" : "mb-3")}>
          <h2 className="theme-text-faint type-meta-label">
            {t(title)}
          </h2>
        </div>
        <nav>
          <ol className="space-y-1">
            {items.map((item) => {
              const isAccent = item.tone === "accent";
              const isWarning = item.tone === "warning";
              const isActive = item.id === activeId;
              const isMovable =
                canReorder && (movableIds?.includes(item.id) ?? false);
              const isDropTarget =
                dropTarget?.id === item.id && draggingId !== item.id;

              return (
                <li
                  key={item.id}
                  className={isMovable ? "theme-toc-reorder-row" : undefined}
                  data-dragging={draggingId === item.id ? "true" : undefined}
                  data-drop={isDropTarget ? dropTarget?.position : undefined}
                  onDragOver={
                    isMovable
                      ? (event) => handleDragOver(item.id, event)
                      : undefined
                  }
                  onDrop={
                    isMovable
                      ? (event) => handleDrop(item.id, event)
                      : undefined
                  }
                >
                  {isMovable ? (
                    <button
                      type="button"
                      className="theme-toc-drag-handle theme-focus-ring"
                      draggable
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
                    href={`#${item.id}`}
                    onClick={(event) => handleClick(item.id, event)}
                    data-active={isActive ? "true" : undefined}
                    data-tone={item.tone}
                    aria-current={isActive ? "true" : undefined}
                    className={cn(
                      "theme-article-toc-item group flex w-full items-center gap-2.5 rounded-control border border-transparent px-2 py-2 text-left text-sm transition-[background-color,color,border-color,box-shadow] motion-reduce:transition-none [@media(pointer:coarse)]:min-h-11",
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
                      <Icon icon={item.icon} size={14} />
                    </span>
                    <span className="flex-1">{item.label}</span>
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
