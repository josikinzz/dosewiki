"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

const MASONRY_MAX_COLUMNS_PROPERTY = "--masonry-max-columns";
const MASONRY_COLUMNS_ATTRIBUTE = "data-masonry-columns";
// Reject a mostly empty last column, or one that barely shortens the page.
const MIN_COLUMN_FILL = 0.55;
const MIN_HEIGHT_SAVING = 0.1;

function columnHeights(
  heights: readonly number[],
  assignment: readonly number[],
  columnCount: number,
) {
  const totals = new Array<number>(columnCount).fill(0);
  assignment.forEach((column, index) => {
    totals[column] += heights[index];
  });
  return totals;
}

function partitionIntoColumns(
  heights: readonly number[],
  columnCount: number,
): number[] {
  const count = heights.length;
  const columns = Math.max(1, Math.min(columnCount, count));
  let best: number[] = new Array<number>(count).fill(0);
  let bestTallest = Number.POSITIVE_INFINITY;
  let bestSpread = Number.POSITIVE_INFINITY;
  const assignment = new Array<number>(count).fill(0);

  const visit = (start: number, column: number) => {
    if (column === columns - 1) {
      for (let index = start; index < count; index += 1)
        assignment[index] = column;
      const totals = columnHeights(heights, assignment, columns);
      const tallest = Math.max(...totals);
      const spread = totals.reduce((sum, total) => sum + total * total, 0);
      if (
        tallest < bestTallest ||
        (tallest === bestTallest && spread < bestSpread)
      ) {
        best = assignment.slice();
        bestTallest = tallest;
        bestSpread = spread;
      }
      return;
    }
    const lastEnd = count - (columns - column - 1);
    for (let end = start + 1; end <= lastEnd; end += 1) {
      for (let index = start; index < end; index += 1)
        assignment[index] = column;
      visit(end, column + 1);
    }
  };

  if (count > 0) visit(0, 0);
  return best;
}

function fitsThreeColumns(heights: number[], target: number) {
  const tallest = Math.max(...heights);
  return tallest <= target && Math.min(...heights) >= tallest * MIN_COLUMN_FILL;
}

function measureItems(items: HTMLElement[]) {
  return items.map((item) => {
    const style = getComputedStyle(item);
    return (
      (Number.parseFloat(style.marginTop) || 0) +
      item.getBoundingClientRect().height +
      (Number.parseFloat(style.marginBottom) || 0)
    );
  });
}

export function useBalancedMasonryColumns<T extends HTMLElement>() {
  const containerRef = useRef<T>(null);

  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current;
    if (
      !container ||
      typeof ResizeObserver === "undefined" ||
      typeof MutationObserver === "undefined"
    )
      return;

    let items: HTMLElement[] = [];
    let previousWidth = -1;
    let previousLimit = 0;
    let previousType = "";
    let frame = 0;

    const reset = () => {
      container.removeAttribute(MASONRY_COLUMNS_ATTRIBUTE);
      items.forEach((item) => item.removeAttribute("data-column-start"));
    };

    const layout = () => {
      const style = getComputedStyle(container);
      const limit = Math.min(
        items.length,
        Number.parseInt(
          style.getPropertyValue(MASONRY_MAX_COLUMNS_PROPERTY),
          10,
        ) || 1,
      );
      const width = container.clientWidth;
      // A disclosure can change card heights. The browser grows the affected
      // column in place without moving its trigger or measuring each row again.
      if (
        width === previousWidth &&
        previousLimit === limit &&
        previousType === style.fontSize
      )
        return;
      previousWidth = width;
      previousLimit = limit;
      previousType = style.fontSize;
      reset();
      if (limit < 2) return;

      const heights = measureItems(items);
      // A deferred section has no measurable boxes until it approaches the
      // viewport. Leave CSS in charge until its first real size is delivered.
      if (!heights.some((height) => height > 0)) {
        previousWidth = -1;
        return;
      }
      let assignment = partitionIntoColumns(heights, 2);
      let columns = 2;
      if (limit >= 3) {
        const height = Math.max(...columnHeights(heights, assignment, 2));
        const target = height * (1 - MIN_HEIGHT_SAVING);
        const estimate = partitionIntoColumns(heights, 3);
        if (fitsThreeColumns(columnHeights(heights, estimate, 3), target)) {
          // Narrower tracks can make the text wrap. Check the real height,
          // not just the estimate from the two-column version.
          container.setAttribute(MASONRY_COLUMNS_ATTRIBUTE, "3");
          const narrower = measureItems(items);
          const balanced = partitionIntoColumns(narrower, 3);
          if (fitsThreeColumns(columnHeights(narrower, balanced, 3), target)) {
            assignment = balanced;
            columns = 3;
          }
        }
      }

      container.setAttribute(MASONRY_COLUMNS_ATTRIBUTE, String(columns));
      items.forEach((item, index) => {
        if (index && assignment[index] !== assignment[index - 1]) {
          item.setAttribute("data-column-start", "");
        }
      });
    };

    const resizeObserver = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(layout);
    });

    const collect = () => {
      reset();
      previousWidth = -1;
      items = Array.from(container.children).filter(
        (child): child is HTMLElement => child instanceof HTMLElement,
      );
      layout();
    };

    const mutationObserver = new MutationObserver(collect);
    mutationObserver.observe(container, { childList: true });
    resizeObserver.observe(container);
    collect();

    return () => {
      cancelAnimationFrame(frame);
      mutationObserver.disconnect();
      resizeObserver.disconnect();
      reset();
    };
  }, []);

  return containerRef;
}
