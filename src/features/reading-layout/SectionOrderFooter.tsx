"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { Icon } from "@/components/common/Icon";
import { ExpandIndicator } from "@/components/common/ExpandButton";
import type { PublicTableOfContentsItem } from "@/components/common/PublicTableOfContents";
import { useT } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { isPlainLeftClick, scrollIntoViewRespectingMotion } from "@/utils/navigation";
import { ReadingLayoutToggle } from "./ReadingLayoutToggle";
import {
  MOVABLE_SECTION_IDS,
  moveSection,
} from "./readingLayoutStore";


const EDGE_SCROLL_ZONE = 96;
const EDGE_SCROLL_MAX_STEP = 14;

interface DragState {
  id: string;
  pointerId: number;
  from: number;
  startY: number;
  startScrollY: number;
  clientY: number;
  dy: number;
  target: number;
  slot: number;
  centers: number[];
}

function targetIndexFor(drag: DragState, dy: number) {
  const center = drag.centers[drag.from] + dy;
  let target = 0;
  drag.centers.forEach((value, index) => {
    if (index !== drag.from && value < center) target += 1;
  });
  return target;
}

function dragTo(drag: DragState, clientY: number): DragState {
  const dy = clientY - drag.startY + (window.scrollY - drag.startScrollY);
  return { ...drag, clientY, dy, target: targetIndexFor(drag, dy) };
}

function rowShift(drag: DragState, index: number) {
  if (index === drag.from) return drag.dy;
  if (drag.from < drag.target && index > drag.from && index <= drag.target) {
    return -drag.slot;
  }
  if (drag.target < drag.from && index >= drag.target && index < drag.from) {
    return drag.slot;
  }
  return 0;
}

export function SectionOrderFooter({
  items: sourceItems,
}: {
  items: PublicTableOfContentsItem[];
}) {
  const t = useT();
  const listId = useId();
  const titleId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [drag, setDragState] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const setDrag = (next: DragState | null) => {
    dragRef.current = next;
    setDragState(next);
  };
  const [announcement, setAnnouncement] = useState("");
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const handleRefs = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocusRef = useRef<string | null>(null);
  const isDragging = drag !== null;

  useEffect(() => {
    if (!isDragging) return;
    let frame = 0;
    const tick = () => {
      frame = window.requestAnimationFrame(tick);
      const current = dragRef.current;
      if (!current) return;
      const topZone = EDGE_SCROLL_ZONE + 60;
      const bottomZone = window.innerHeight - EDGE_SCROLL_ZONE;
      const step =
        current.clientY < topZone
          ? -Math.ceil(((topZone - current.clientY) / EDGE_SCROLL_ZONE) * EDGE_SCROLL_MAX_STEP)
          : current.clientY > bottomZone
            ? Math.ceil(((current.clientY - bottomZone) / EDGE_SCROLL_ZONE) * EDGE_SCROLL_MAX_STEP)
            : 0;
      if (step === 0) return;
      const before = window.scrollY;
      window.scrollBy(0, step);
      if (window.scrollY === before) return;
      const next = dragTo(current, current.clientY);
      dragRef.current = next;
      setDragState(next);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [isDragging]);

  const items = sourceItems.filter((item) =>
    MOVABLE_SECTION_IDS.includes(item.id),
  );
  const ids = items.map((item) => item.id);
  const idsKey = ids.join("|");

  useEffect(() => {
    const id = pendingFocusRef.current;
    if (!id) return;
    pendingFocusRef.current = null;
    handleRefs.current.get(id)?.focus();
  }, [idsKey]);

  if (items.length < 2) return null;

  const announceMove = (id: string, position: number) => {
    const label = items.find((item) => item.id === id)?.label ?? id;
    setAnnouncement(
      t("{{label}} moved to position {{position}} of {{total}}", {
        label,
        position: String(position + 1),
        total: String(items.length),
      }),
    );
  };

  const commitMove = (id: string, from: number, to: number) => {
    if (from === to) return;
    const position = to > from ? "after" : "before";
    moveSection(id, ids[to], position);
    announceMove(id, to);
  };

  const handlePointerDown = (
    id: string,
    index: number,
    event: PointerEvent<HTMLButtonElement>,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const rects = ids.map(
      (rowId) => rowRefs.current.get(rowId)?.getBoundingClientRect() ?? null,
    );
    if (rects.some((rect) => rect === null)) return;
    const bounds = rects as DOMRect[];
    const slot =
      bounds.length > 1
        ? Math.abs(bounds[1].top - bounds[0].top)
        : bounds[index].height;
    setDrag({
      id,
      pointerId: event.pointerId,
      from: index,
      startY: event.clientY,
      startScrollY: window.scrollY,
      clientY: event.clientY,
      dy: 0,
      target: index,
      slot,
      centers: bounds.map((rect) => rect.top + rect.height / 2),
    });
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const current = dragRef.current;
    if (!current || event.pointerId !== current.pointerId) return;
    setDrag(dragTo(current, event.clientY));
  };

  const handlePointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const current = dragRef.current;
    if (!current || event.pointerId !== current.pointerId) return;
    const { id, from, target } = current;
    setDrag(null);
    commitMove(id, from, target);
  };

  const handlePointerCancel = () => setDrag(null);

  const handleKeyDown = (
    id: string,
    index: number,
    event: KeyboardEvent<HTMLButtonElement>,
  ) => {
    const to =
      event.key === "ArrowUp"
        ? index - 1
        : event.key === "ArrowDown"
          ? index + 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? items.length - 1
              : null;
    if (to === null) return;
    event.preventDefault();
    if (to < 0 || to >= items.length || to === index) return;
    pendingFocusRef.current = id;
    commitMove(id, index, to);
  };

  const handleJump = (id: string, event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(event)) return;
    event.preventDefault();
    const element = document.getElementById(id);
    if (element) scrollIntoViewRespectingMotion(element);
    if (window.location.hash !== `#${id}`) window.location.hash = `#${id}`;
  };

  return (
    <section
      className="theme-section-order"
      aria-labelledby={titleId}
      data-nosnippet
    >
      <div className="theme-section-order-head">
        <h2 id={titleId} className="theme-text-faint type-meta-label">
          {t("Section order")}
        </h2>
        <ReadingLayoutToggle placement="footer" />
      </div>
      <button
        type="button"
        className="theme-section-order-expander theme-focus-ring"
        aria-expanded={isOpen}
        aria-controls={listId}
        onClick={() => setIsOpen((open) => !open)}
      >
        <Icon icon="lucide:list-ordered" size={14} />
        <span>{t("Rearrange sections")}</span>
        <ExpandIndicator
          isExpanded={isOpen}
          variant="card"
          className="theme-section-order-indicator"
        />
      </button>
      <div id={listId} hidden={!isOpen}>
        <p id={`${listId}-hint`} className="sr-only">
          {t("Drag a handle to move a section. Arrow keys work too.")}
        </p>
        <ol
          className="theme-section-order-list"
          data-dragging={drag ? "true" : undefined}
        >
          {items.map((item, index) => {
            const isRowDragging = drag?.id === item.id;
            const shift = drag ? rowShift(drag, index) : 0;
            const style: CSSProperties | undefined =
              shift !== 0 ? { transform: `translateY(${shift}px)` } : undefined;
            return (
              <li
                key={item.id}
                ref={(node) => {
                  if (node) rowRefs.current.set(item.id, node);
                  else rowRefs.current.delete(item.id);
                }}
                className="theme-section-order-row"
                data-dragging={isRowDragging ? "true" : undefined}
                data-tone={item.tone}
                style={style}
              >
                <button
                  type="button"
                  ref={(node) => {
                    if (node) handleRefs.current.set(item.id, node);
                    else handleRefs.current.delete(item.id);
                  }}
                  className="theme-section-order-handle theme-focus-ring"
                  aria-label={t("Reorder {{label}}", { label: item.label })}
                  aria-describedby={`${listId}-position-${item.id} ${listId}-hint`}
                  onPointerDown={(event) =>
                    handlePointerDown(item.id, index, event)
                  }
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerCancel}
                  onLostPointerCapture={handlePointerCancel}
                  onKeyDown={(event) => handleKeyDown(item.id, index, event)}
                >
                  <Icon icon="lucide:grip-vertical" size={14} />
                </button>
                <span id={`${listId}-position-${item.id}`} className="sr-only">
                  {t("Position {{position}} of {{total}}", {
                    position: String(index + 1),
                    total: String(items.length),
                  })}
                </span>
                <a
                  href={`#${item.id}`}
                  className={cn(
                    "theme-section-order-link theme-focus-ring",
                    item.tone === "warning"
                      ? "text-[var(--theme-warning-text)]"
                      : "theme-text-secondary",
                  )}
                  onClick={(event) => handleJump(item.id, event)}
                >
                  <Icon
                    icon={item.icon}
                    size={14}
                    className="theme-section-order-icon"
                  />
                  <span>{item.label}</span>
                </a>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
    </section>
  );
}
