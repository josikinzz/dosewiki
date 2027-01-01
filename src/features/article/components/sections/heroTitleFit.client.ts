"use client";

import {
  useEffect,
  useLayoutEffect,
  useState,
  type RefObject,
} from "react";
import {
  READER_LEADING_PROPERTY,
  READER_TRACKING_PROPERTY,
  TEXT_SIZE_PROPERTY,
} from "@/theme/appearanceTypography";

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

// A short locant such as "2-" stays with the word it numbers.
const NAME_PART = /(?:[\d,]+-)?[^\s-]+-?/g;

interface HeroTitleFitOptions {
  titleRef: RefObject<HTMLHeadingElement | null>;
  title: string;
  infobox: boolean;
}

function lineCount(range: Range): number {
  const tops = new Set<number>();
  for (const rect of range.getClientRects()) {
    if (rect.width > 0) tops.add(Math.round(rect.top));
  }
  return tops.size;
}

/** The widest part of an unwrapped name that has no space or hyphen to break at. */
function longestPartWidth(title: HTMLElement): number {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  const locate = (offset: number): [Text, number] => {
    let rest = offset;
    for (const node of nodes) {
      if (rest <= node.length) return [node, rest];
      rest -= node.length;
    }
    const last = nodes[nodes.length - 1];
    return [last, last.length];
  };

  const part = document.createRange();
  let widest = 0;
  for (const match of nodes.map((node) => node.data).join("").matchAll(NAME_PART)) {
    part.setStart(...locate(match.index));
    part.setEnd(...locate(match.index + match[0].length));
    widest = Math.max(widest, part.getBoundingClientRect().width);
  }
  return widest;
}

export function useHeroTitleFit({ titleRef, title, infobox }: HeroTitleFitOptions) {
  const [titleFitPx, setTitleFitPx] = useState<number | null>(null);
  const [titleOwnRow, setTitleOwnRow] = useState(false);

  useIsomorphicLayoutEffect(() => {
    const titleElement = titleRef.current;

    if (!titleElement) {
      return;
    }

    let frameId: number | null = null;
    let fitted = false;
    const measurePlacement = () => {
      frameId = null;
      // Use the title's own track. On tablets it shares a row with the
      // structure, and on wide screens the floated sheet narrows the lead.
      const row = titleElement.closest<HTMLElement>("[data-hero-row]");
      const action = row?.querySelector<HTMLElement>("[data-hero-action]");
      const rowWidth = row?.clientWidth ?? titleElement.clientWidth;
      // Measure as if the Edit button were alongside, wherever it is now, so
      // moving the button cannot change the decision to move it.
      const besideAction = action?.offsetWidth
        ? rowWidth - action.offsetWidth - (Number.parseFloat(getComputedStyle(row!).columnGap) || 0)
        : rowWidth;
      if (!rowWidth) return;

      const titleRange = document.createRange();
      titleRange.selectNodeContents(titleElement);
      // A title already on one line at its natural size needs no fit, and
      // reading its line boxes needs no style write, so most titles never
      // force a second layout.
      if (!fitted && lineCount(titleRange) <= 1) return;

      // One write, then reads: a single unwrapped line at the natural size.
      const titleStyle = titleElement.style;
      const previousWhiteSpace = titleStyle.whiteSpace;
      const previousFontSize = titleStyle.fontSize;
      titleStyle.whiteSpace = "nowrap";
      titleStyle.fontSize = "";
      const naturalFontSize =
        Number.parseFloat(getComputedStyle(titleElement).fontSize) || 0;
      const titleWidth = titleRange.getBoundingClientRect().width;
      const overflows = titleWidth > besideAction && naturalFontSize > 0;
      const partWidth = overflows ? longestPartWidth(titleElement) : 0;
      // The floor only matters for a title that overflows. It needs a style
      // pass, not a layout.
      let minFontSize = 0;
      if (overflows) {
        titleStyle.fontSize = "var(--type-size-section)";
        minFontSize =
          Number.parseFloat(getComputedStyle(titleElement).fontSize) || 0;
      }
      titleStyle.whiteSpace = previousWhiteSpace;
      titleStyle.fontSize = previousFontSize;

      let nextTitleFitPx: number | null = null;
      let ownRow = false;
      if (overflows) {
        const sizeFor = (width: number, available: number) =>
          Math.floor(naturalFontSize * ((available - 1) / width) * 4) / 4;
        ownRow =
          besideAction < rowWidth && sizeFor(titleWidth, besideAction) < minFontSize;
        const available = ownRow ? rowWidth : besideAction;
        // Wrap before shrinking below the reader's section-heading size, and
        // shrink further only for a word that would otherwise be split.
        nextTitleFitPx = Math.min(
          naturalFontSize,
          Math.max(minFontSize, sizeFor(titleWidth, available)),
          sizeFor(partWidth, available),
        );
      }
      setTitleOwnRow(ownRow);
      fitted = nextTitleFitPx !== null;
      setTitleFitPx((current) =>
        current === nextTitleFitPx ? current : nextTitleFitPx,
      );
    };
    const scheduleMeasurement = () => {
      if (frameId === null) {
        frameId = window.requestAnimationFrame(measurePlacement);
      }
    };

    // No measurement here: during hydration the page has not been laid out
    // yet, so any layout read would force a synchronous layout of the whole
    // document. The observer's first callback runs after the browser's own
    // layout, where these reads are already up to date.
    let lastWidth = -1;
    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver((entries) => {
            const width = entries[0]?.contentRect.width;
            if (width === undefined || width === lastWidth) return;
            lastWidth = width;
            if (frameId !== null) window.cancelAnimationFrame(frameId);
            measurePlacement();
          });
    if (resizeObserver) resizeObserver.observe(titleElement);
    else scheduleMeasurement();

    const rootStyle = document.documentElement.style;
    let textScale = rootStyle.getPropertyValue(TEXT_SIZE_PROPERTY);
    let tracking = rootStyle.getPropertyValue(READER_TRACKING_PROPERTY);
    let leading = rootStyle.getPropertyValue(READER_LEADING_PROPERTY);
    const appearanceObserver =
      typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver((records) => {
            const attributeChanged = records.some(
              (record) => record.attributeName !== "style",
            );
            const nextTextScale =
              rootStyle.getPropertyValue(TEXT_SIZE_PROPERTY);
            const nextTracking = rootStyle.getPropertyValue(
              READER_TRACKING_PROPERTY,
            );
            const nextLeading = rootStyle.getPropertyValue(
              READER_LEADING_PROPERTY,
            );
            const typographyChanged =
              nextTextScale !== textScale ||
              nextTracking !== tracking ||
              nextLeading !== leading;
            textScale = nextTextScale;
            tracking = nextTracking;
            leading = nextLeading;
            if (typographyChanged || attributeChanged) scheduleMeasurement();
          });
    appearanceObserver?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [
        "style",
        "data-font",
        "data-reader-leading",
        "data-theme",
        "data-visual-style",
      ],
    });

    let lastViewportWidth = window.innerWidth;
    const handleResize = () => {
      const viewportWidth = window.innerWidth;
      if (viewportWidth === lastViewportWidth) return;
      lastViewportWidth = viewportWidth;
      scheduleMeasurement();
    };
    window.addEventListener("resize", handleResize);
    document.fonts?.addEventListener("loadingdone", scheduleMeasurement);

    let active = true;
    void document.fonts?.ready.then(() => {
      if (active) scheduleMeasurement();
    });

    return () => {
      active = false;
      resizeObserver?.disconnect();
      appearanceObserver?.disconnect();
      window.removeEventListener("resize", handleResize);
      document.fonts?.removeEventListener("loadingdone", scheduleMeasurement);
      if (frameId !== null) window.cancelAnimationFrame(frameId);
    };
  }, [titleRef, title, infobox]);

  return { titleFitPx, titleOwnRow };
}
