"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { Icon } from "@/components/common/Icon";
import { useT } from "@/i18n/client";
import { focusTocTarget, type PublicTableOfContentsItem } from "@/components/common/PublicTableOfContents";
import { cn } from "@/lib/utils";
import { isPlainLeftClick, prefersReducedMotion } from "@/utils/navigation";
import { jumpToSection, scrollScope } from "./jumpToSection";
import { useTocNavigation } from "./useTocNavigation";

interface PublicTocStripProps {
  items: PublicTableOfContentsItem[];
  className?: string;
}

const DRAG_SETTLE_MS = 700;

export const PublicTocStrip = memo(function PublicTocStrip({
  items,
  className,
}: PublicTocStripProps) {
  const t = useT();
  const hasItems = items.length > 0;
  const ids = useMemo(() => items.map((item) => item.id), [items]);
  const { activeId: spiedId } = useTocNavigation(ids);
  const [jumpId, setJumpId] = useState<string | null>(null);
  const activeId = jumpId ?? spiedId;
  const cancelJumpRef = useRef<(() => void) | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const settleTimerRef = useRef<number | null>(null);

  const syncEdgeFades = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }
    const maxScroll = scroller.scrollWidth - scroller.clientWidth;
    scroller.dataset.fadeStart = scroller.scrollLeft > 4 ? "true" : "false";
    scroller.dataset.fadeEnd = scroller.scrollLeft < maxScroll - 4 ? "true" : "false";
  }, []);

  const revealCurrent = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller?.offsetParent || draggingRef.current) return;
    const chip = scroller.querySelector<HTMLElement>('[aria-current="location"]');
    if (!chip) return;
    scroller.scrollTo({
      left: chip.offsetLeft + chip.offsetWidth / 2 - scroller.clientWidth / 2,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }, []);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }

    const strip = scroller.closest<HTMLElement>(".theme-toc-strip-shell");
    const scope = scrollScope(scroller);
    let tocHeight = 0;
    const syncSize = () => {
      syncEdgeFades();
      revealCurrent();
      const height = strip?.getBoundingClientRect().height ?? 0;
      if (scope && height && height !== tocHeight) {
        tocHeight = height;
        scope.style.setProperty("--public-toc-strip-height", `${height}px`);
      }
    };
    syncSize();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(syncSize);
    observer?.observe(scroller);
    if (strip) observer?.observe(strip);
    if (scroller.firstElementChild) observer?.observe(scroller.firstElementChild);

    const markDragging = () => {
      draggingRef.current = true;
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    };
    const settleDragging = () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
      settleTimerRef.current = window.setTimeout(() => {
        draggingRef.current = false;
        settleTimerRef.current = null;
      }, DRAG_SETTLE_MS);
    };

    scroller.addEventListener("scroll", syncEdgeFades, { passive: true });
    scroller.addEventListener("pointerdown", markDragging, { passive: true });
    scroller.addEventListener("pointerup", settleDragging, { passive: true });
    scroller.addEventListener("pointercancel", settleDragging, { passive: true });
    window.addEventListener("resize", syncEdgeFades);

    return () => {
      observer?.disconnect();
      scope?.style.removeProperty("--public-toc-strip-height");
      draggingRef.current = false;
      scroller.removeEventListener("scroll", syncEdgeFades);
      scroller.removeEventListener("pointerdown", markDragging);
      scroller.removeEventListener("pointerup", settleDragging);
      scroller.removeEventListener("pointercancel", settleDragging);
      window.removeEventListener("resize", syncEdgeFades);
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
    };
  }, [syncEdgeFades, hasItems, revealCurrent]);

  useEffect(() => {
    revealCurrent();
  }, [activeId, revealCurrent]);

  useEffect(() => () => cancelJumpRef.current?.(), []);

  const handleClick = useCallback((id: string, event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(event)) return;
    const target = document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    cancelJumpRef.current?.();
    setJumpId(id);
    const cancel = jumpToSection(target, () => {
      if (cancelJumpRef.current === cancel) cancelJumpRef.current = null;
      setJumpId((current) => (current === id ? null : current));
    });
    cancelJumpRef.current = cancel;
    focusTocTarget(target);
  }, []);

  if (!hasItems) {
    return null;
  }

  return (
    <nav
      aria-label={t("On this page")}
      data-nosnippet
      className={cn(
        "theme-toc-strip-shell sticky z-30 min-[1200px]:hidden",
        "-mt-8 mx-[calc(50%-50vw)]",
        className,
      )}
    >
      <div className="theme-toc-strip-bar backdrop-blur-[var(--frost-blur)] backdrop-safe">
        <div
          ref={scrollerRef}
          data-fade-start="false"
          data-fade-end="false"
          className="theme-toc-strip relative flex scroll-px-9 items-center overflow-x-auto overscroll-x-contain py-1 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]"
        >
          <ol className="flex shrink-0 items-center gap-1">
            {items.map((item) => {
              const isAccent = item.tone === "accent";
              const isWarning = item.tone === "warning";
              const isActive = item.id === activeId;

              return (
                <li key={item.id} className="shrink-0">
                  <a
                    href={`#${item.id}`}
                    data-toc-id={item.id}
                    onClick={(event) => handleClick(item.id, event)}
                    data-active={isActive ? "true" : undefined}
                    data-tone={item.tone}
                    aria-current={isActive ? "location" : undefined}
                    className={cn(
                      "theme-article-toc-item flex min-h-9 items-center gap-2 whitespace-nowrap rounded-control border border-transparent px-2.5 py-1.5 text-sm leading-snug font-medium transition-[background-color,color,border-color,box-shadow] motion-reduce:transition-none [@media(pointer:coarse)]:min-h-11",
                      isWarning
                        ? undefined
                        : isAccent
                          ? "theme-badge-surface"
                          : "theme-text-secondary",
                    )}
                  >
                    {item.icon ? (
                      <span
                        className={cn(
                          "theme-article-toc-item-icon flex h-4 w-4 shrink-0 items-center justify-center transition-colors motion-reduce:transition-none",
                          isAccent
                            ? "theme-accent-emphasis"
                            : isWarning
                              ? undefined
                              : "theme-text-faint",
                        )}
                      >
                        <Icon icon={item.icon} size={16} />
                      </span>
                    ) : null}
                    {item.label}
                  </a>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </nav>
  );
});
