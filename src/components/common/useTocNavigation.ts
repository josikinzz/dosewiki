"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { isPlainLeftClick } from "@/utils/navigation";
import { jumpToSection } from "./jumpToSection";

const SCROLLSPY_TOP_OFFSET = 140;
// How far down the space below the sticky bars a heading becomes current.
const READING_LINE = 0.4;
// A jump stays current until the reader scrolls this far from where it landed.
const LANDING_TOLERANCE = 24;

/**
 * The height at which a heading becomes current. It starts under the sticky
 * bars, settles into the upper part of the screen, and slides to the bottom
 * over the last stretch of the page, so every section gets its turn.
 */
function readingLine(top: number) {
  const height = window.innerHeight;
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - height);
  const scrolled = Math.max(0, window.scrollY);
  const line = top + Math.min(Math.max(0, height - top) * READING_LINE, scrolled);
  const rest = Math.max(0, height - line);
  const span = Math.min(rest, maxScroll);
  const remaining = Math.max(0, maxScroll - scrolled);
  return span > 0 && remaining < span ? line + rest * (1 - remaining / span) : line;
}

function isInFloatingPanel(element: Element) {
  const panel = element.closest(".theme-article-infobox");
  return !!panel && window.getComputedStyle(panel).float !== "none";
}

type Listener = (id: string | null) => void;

type ScrollSpy = {
  activeId: string | null;
  request: { id: string; reached: boolean } | null;
  listeners: Set<Listener>;
  setActive: (id: string | null) => void;
  disconnect: () => void;
};

// The rail and the compact strip follow the same sections. One spy per id
// list keeps a single set of listeners and one layout scan per frame.
const spies = new Map<string, ScrollSpy>();

function createScrollSpy(ids: readonly string[]): ScrollSpy {
  let frame = 0;
  const spy: ScrollSpy = {
    activeId: ids[0] ?? null,
    request: null,
    listeners: new Set(),
    setActive(id) {
      if (spy.activeId === id) return;
      spy.activeId = id;
      spy.listeners.forEach((listener) => listener(id));
    },
    disconnect() {},
  };

  const compute = () => {
    frame = 0;
    const atEnd =
      window.scrollY > 0 &&
      window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
    // A jump can land beside the reader, or below the tracking line when
    // there's no more page to scroll. Honor it only while still in view.
    const requested = spy.request;
    const destination = requested && document.getElementById(requested.id);
    if (requested && destination && ids.includes(requested.id)) {
      const { top, bottom } = destination.getBoundingClientRect();
      const margin = Number.parseFloat(window.getComputedStyle(destination).scrollMarginTop) || 0;
      const floating = isInFloatingPanel(destination);
      const visible = bottom > margin && top < window.innerHeight;
      const landed = Math.abs(top - margin) <= LANDING_TOLERANCE;
      if (visible && (floating || landed || (atEnd && top >= margin - 1))) {
        requested.reached = true;
        spy.setActive(requested.id);
        return;
      }
      // Don't reactivate a previous destination on the way back through it.
      if (requested.reached || (!floating && top <= margin + 1)) spy.request = null;
    }

    let current = ids[0];
    let line: number | undefined;
    for (const id of ids) {
      const element = document.getElementById(id);
      if (!element || isInFloatingPanel(element)) continue;
      line ??= readingLine(Math.max(
        Number.parseFloat(window.getComputedStyle(element).scrollMarginTop) || 0,
        SCROLLSPY_TOP_OFFSET,
      ));
      if (element.getBoundingClientRect().top > line + 1) break;
      current = id;
    }
    spy.setActive(current);
  };

  const schedule = () => {
    if (!frame) frame = window.requestAnimationFrame(compute);
  };
  const readHash = () => {
    const id = window.location.hash.slice(1);
    spy.request = ids.includes(id) ? { id, reached: false } : null;
  };
  const onHashChange = () => {
    readHash();
    schedule();
  };
  const onInteraction = (event: Event) => {
    if (!(event.target instanceof Element)) return;
    const section = event.target.closest("section[id]");
    if (!section || !ids.includes(section.id)) return;
    if (isInFloatingPanel(section)) {
      spy.request = { id: section.id, reached: false };
    } else if (spy.request && spy.request.id !== section.id) {
      spy.request = null;
    } else {
      return;
    }
    schedule();
  };

  readHash();
  compute();
  window.addEventListener("hashchange", onHashChange);
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  document.addEventListener("focusin", onInteraction);
  document.addEventListener("pointerdown", onInteraction, { passive: true });

  spy.disconnect = () => {
    if (frame) window.cancelAnimationFrame(frame);
    window.removeEventListener("hashchange", onHashChange);
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
    document.removeEventListener("focusin", onInteraction);
    document.removeEventListener("pointerdown", onInteraction);
  };
  return spy;
}

function subscribe(ids: readonly string[], listener: Listener) {
  const key = ids.join("\n");
  let spy = spies.get(key);
  if (!spy) {
    spy = createScrollSpy(ids);
    spies.set(key, spy);
  }
  spy.listeners.add(listener);
  listener(spy.activeId);
  const active = spy;
  return {
    spy: active,
    unsubscribe() {
      active.listeners.delete(listener);
      if (active.listeners.size > 0) return;
      active.disconnect();
      if (spies.get(key) === active) spies.delete(key);
    },
  };
}

export function useTocNavigation(ids: string[]) {
  const [activeId, setActiveId] = useState<string | null>(() => ids[0] ?? null);
  const spyRef = useRef<ScrollSpy | null>(null);
  const cancelJumpRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!ids.length) return;
    const subscription = subscribe(ids, setActiveId);
    spyRef.current = subscription.spy;
    return () => {
      subscription.unsubscribe();
      spyRef.current = null;
    };
  }, [ids]);

  const handleClick = useCallback((id: string, event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(event)) return;
    const element = document.getElementById(id);
    if (!element) return;
    event.preventDefault();
    // Repeated activation of the same link doesn't dispatch hashchange.
    const spy = spyRef.current;
    if (spy) {
      spy.request = { id, reached: false };
      spy.setActive(id);
    } else {
      setActiveId(id);
    }
    cancelJumpRef.current?.();
    const cancel = jumpToSection(element, () => {
      if (cancelJumpRef.current === cancel) cancelJumpRef.current = null;
    });
    cancelJumpRef.current = cancel;
  }, []);

  useEffect(() => () => cancelJumpRef.current?.(), []);

  return { activeId, handleClick };
}
