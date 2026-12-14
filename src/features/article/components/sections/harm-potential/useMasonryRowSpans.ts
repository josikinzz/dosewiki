"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

export const MASONRY_ROW_HEIGHT_PX = 4;
export const MASONRY_ROW_GAP_PX = 16;

export function getMasonryRowSpan(height: number) {
  return Math.max(
    1,
    Math.ceil((height + MASONRY_ROW_GAP_PX) / MASONRY_ROW_HEIGHT_PX),
  );
}

export function useMasonryRowSpans<T extends HTMLElement>(itemCount: number) {
  const containerRef = useRef<T>(null);

  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (typeof ResizeObserver === "undefined") return;

    const items = Array.from(container.children).filter(
      (child): child is HTMLElement => child instanceof HTMLElement,
    );

    // Read every card before changing the grid. ResizeObserver runs during
    // layout, so defer its writes to avoid notifying an ancestor in that pass.
    function measure() {
      const spans = items.map(
        (item) =>
          `span ${getMasonryRowSpan(item.getBoundingClientRect().height)}`,
      );
      items.forEach((item, index) => {
        if (item.style.gridRowStart !== spans[index]) {
          item.style.gridRowStart = spans[index];
        }
      });
    }

    container.style.gridAutoRows = `${MASONRY_ROW_HEIGHT_PX}px`;
    container.style.gridAutoFlow = "row dense";
    measure();

    let frame: number | undefined;
    const observer = new ResizeObserver(() => {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        measure();
      });
    });
    items.forEach((item) => observer.observe(item, { box: "border-box" }));

    return () => {
      observer.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
      container.style.removeProperty("grid-auto-rows");
      container.style.removeProperty("grid-auto-flow");
      items.forEach((item) => item.style.removeProperty("grid-row-start"));
    };
  }, [itemCount]);

  return containerRef;
}
