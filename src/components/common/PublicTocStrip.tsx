"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { Icon } from "@/components/common/Icon";
import { useT } from "@/i18n/client";
import { focusTocTarget, type PublicTableOfContentsItem } from "@/components/common/PublicTableOfContents";
import { cn } from "@/lib/utils";
import { isPlainLeftClick, prefersReducedMotion } from "@/utils/navigation";
import { useTocNavigation } from "./useTocNavigation";

interface PublicTocStripProps {
  items: PublicTableOfContentsItem[];
  className?: string;
}

const DRAG_SETTLE_MS = 700;
const SCROLL_IDLE_FRAMES = 4;
const SCROLL_WAIT_MS = 2500;
const MAX_CORRECTIONS = 4;
const LATE_SHIFT_WATCH_MS = 1200;
const JUMP_INTERRUPTIONS = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

function scrollScope(element: Element) {
  return (
    element.closest<HTMLElement>(".theme-toc-strip-scope") ??
    element.closest<HTMLElement>(".theme-article-density")
  );
}

// Distance between the target and the line just below the header and strip.
function offsetFromLanding(target: HTMLElement) {
  const margin = Number.parseFloat(window.getComputedStyle(target).scrollMarginTop) || 0;
  return target.getBoundingClientRect().top - margin;
}

function canScrollBy(delta: number) {
  if (delta < 0) return window.scrollY > 0;
  return window.scrollY + window.innerHeight < document.documentElement.scrollHeight - 1;
}

/**
 * Scrolls to a section, then re-measures until it rests below the sticky
 * strip. Deferred sections and late images above the target would otherwise
 * leave a single tap far from its heading.
 */
function jumpToSection(target: HTMLElement, onSettled: () => void) {
  let cancelled = false;
  let frame = 0;
  let timer = 0;
  let observer: ResizeObserver | null = null;
  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    if (frame) window.cancelAnimationFrame(frame);
    window.clearTimeout(timer);
    window.clearTimeout(listenTimer);
    observer?.disconnect();
    for (const event of JUMP_INTERRUPTIONS) window.removeEventListener(event, cancel);
    onSettled();
  };

  // Deferred sections must report real heights before the destination is measured.
  const scope = scrollScope(target);
  scope?.setAttribute("data-toc-jump", "true");

  const hash = `#${target.id}`;
  if (window.location.hash !== hash) {
    const start = window.scrollY;
    window.location.hash = hash;
    window.scrollTo({ top: start, behavior: "instant" });
  }

  const reducedMotion = prefersReducedMotion();
  window.scrollTo({
    top: window.scrollY + offsetFromLanding(target),
    behavior: reducedMotion ? "instant" : "smooth",
  });

  const watchLateShifts = () => {
    if (typeof ResizeObserver === "undefined" || !scope) {
      cancel();
      return;
    }
    observer = new ResizeObserver(() => {
      const delta = offsetFromLanding(target);
      if (Math.abs(delta) > 1 && canScrollBy(delta)) {
        window.scrollTo({ top: window.scrollY + delta, behavior: "instant" });
      }
    });
    observer.observe(scope);
    timer = window.setTimeout(cancel, LATE_SHIFT_WATCH_MS);
  };

  const waitForIdle = (corrections: number) => {
    const startedAt = performance.now();
    let lastY = window.scrollY;
    let stillFrames = 0;
    const tick = () => {
      frame = 0;
      if (cancelled) return;
      const y = window.scrollY;
      stillFrames = y === lastY ? stillFrames + 1 : 0;
      lastY = y;
      if (stillFrames < SCROLL_IDLE_FRAMES && performance.now() - startedAt < SCROLL_WAIT_MS) {
        frame = window.requestAnimationFrame(tick);
        return;
      }
      const delta = offsetFromLanding(target);
      if (Math.abs(delta) > 1 && corrections < MAX_CORRECTIONS && canScrollBy(delta)) {
        window.scrollTo({ top: y + delta, behavior: "instant" });
        waitForIdle(corrections + 1);
        return;
      }
      watchLateShifts();
    };
    frame = window.requestAnimationFrame(tick);
  };

  // Registered after the activating input finishes, so only later input stops the jump.
  const listenTimer = window.setTimeout(() => {
    if (cancelled) return;
    for (const event of JUMP_INTERRUPTIONS) {
      window.addEventListener(event, cancel, { passive: true, once: true });
    }
  }, 0);
  waitForIdle(0);
  return cancel;
}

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
