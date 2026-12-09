"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

const MASONRY_MAX_COLUMNS_PROPERTY = "--masonry-max-columns";
const MASONRY_COLUMNS_PROPERTY = "--masonry-columns";
const MASONRY_COLUMNS_ATTRIBUTE = "data-masonry-columns";
const REBALANCE_THRESHOLD_PX = 32;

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

function tallestColumn(
  heights: readonly number[],
  assignment: readonly number[],
  columnCount: number,
) {
  return Math.max(...columnHeights(heights, assignment, columnCount));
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
      for (let index = start; index < count; index += 1) assignment[index] = column;
      const totals = columnHeights(heights, assignment, columns);
      const tallest = Math.max(...totals);
      const spread = totals.reduce((sum, total) => sum + total * total, 0);
      if (tallest < bestTallest || (tallest === bestTallest && spread < bestSpread)) {
        best = assignment.slice();
        bestTallest = tallest;
        bestSpread = spread;
      }
      return;
    }
    const lastEnd = count - (columns - column - 1);
    for (let end = start + 1; end <= lastEnd; end += 1) {
      for (let index = start; index < end; index += 1) assignment[index] = column;
      visit(end, column + 1);
    }
  };

  if (count > 0) visit(0, 0);
  return best;
}

export function useBalancedMasonryColumns<T extends HTMLElement>() {
  const containerRef = useRef<T>(null);

  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (typeof ResizeObserver === "undefined" || typeof MutationObserver === "undefined") return;

    let items: HTMLElement[] = [];
    let assignment: number[] = [];
    let frame = 0;

    const clearItem = (item: HTMLElement) => {
      item.style.removeProperty("grid-column");
      item.style.removeProperty("grid-row");
    };

    const reset = () => {
      container.removeAttribute(MASONRY_COLUMNS_ATTRIBUTE);
      container.style.removeProperty(MASONRY_COLUMNS_PROPERTY);
      items.forEach(clearItem);
      assignment = [];
    };

    const layout = () => {
      const maxColumns = Number.parseInt(
        getComputedStyle(container).getPropertyValue(MASONRY_MAX_COLUMNS_PROPERTY),
        10,
      );
      if (!(maxColumns > 1) || items.length === 0) {
        if (container.hasAttribute(MASONRY_COLUMNS_ATTRIBUTE)) reset();
        return;
      }

      const columns = Math.min(maxColumns, items.length);
      if (container.getAttribute(MASONRY_COLUMNS_ATTRIBUTE) !== String(columns)) {
        container.setAttribute(MASONRY_COLUMNS_ATTRIBUTE, String(columns));
        container.style.setProperty(MASONRY_COLUMNS_PROPERTY, String(columns));
        assignment = [];
      }

      const boxes = items.map((item) => {
        const style = getComputedStyle(item);
        return {
          height: (Number.parseFloat(style.marginTop) || 0) + item.getBoundingClientRect().height,
          trailing: Number.parseFloat(style.marginBottom) || 0,
        };
      });
      const spans = boxes.map(({ height, trailing }) => Math.max(1, Math.ceil(height + trailing)));
      const balanced = partitionIntoColumns(spans, columns);
      if (
        assignment.length !== items.length ||
        tallestColumn(spans, assignment, columns) >
          tallestColumn(spans, balanced, columns) + REBALANCE_THRESHOLD_PX
      ) {
        assignment = balanced;
      }

      const nextRow = new Array<number>(columns).fill(1);
      items.forEach((item, index) => {
        const column = assignment[index];
        const closesColumn = assignment[index + 1] !== column;
        const span = closesColumn ? Math.max(1, Math.ceil(boxes[index].height)) : spans[index];
        item.style.gridColumn = String(column + 1);
        item.style.gridRow = `${nextRow[column]} / span ${span}`;
        nextRow[column] += span;
      });
    };

    const resizeObserver = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(layout);
    });

    const collect = () => {
      resizeObserver.disconnect();
      items.forEach(clearItem);
      items = Array.from(container.children).filter(
        (child): child is HTMLElement => child instanceof HTMLElement,
      );
      assignment = [];
      layout();
      items.forEach((item) => resizeObserver.observe(item));
    };

    const mutationObserver = new MutationObserver(collect);
    mutationObserver.observe(container, { childList: true });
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
