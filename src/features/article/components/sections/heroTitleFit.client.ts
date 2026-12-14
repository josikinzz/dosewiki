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

interface HeroTitleFitOptions {
  titleRef: RefObject<HTMLHeadingElement | null>;
  title: string;
  infobox: boolean;
}

export function useHeroTitleFit({ titleRef, title, infobox }: HeroTitleFitOptions) {
  const [titleFitPx, setTitleFitPx] = useState<number | null>(null);

  useIsomorphicLayoutEffect(() => {
    const titleElement = titleRef.current;

    if (!titleElement) {
      return;
    }

    let frameId: number | null = null;
    const measurePlacement = () => {
      frameId = null;
      // Use the title's own track. On tablets it shares a row with the
      // structure, and on wide screens the floated sheet narrows the lead.
      const availableWidth = titleElement.clientWidth;
      if (!availableWidth) return;

      const previousWhiteSpace = titleElement.style.whiteSpace;
      const previousFontSize = titleElement.style.fontSize;
      titleElement.style.whiteSpace = "nowrap";
      titleElement.style.fontSize = "";
      const naturalFontSize =
        Number.parseFloat(getComputedStyle(titleElement).fontSize) || 0;
      const titleRange = document.createRange();
      titleRange.selectNodeContents(titleElement);
      const titleRect = titleRange.getBoundingClientRect();
      titleElement.style.fontSize = "var(--type-size-section)";
      const minFontSize =
        Number.parseFloat(getComputedStyle(titleElement).fontSize) || 0;
      titleElement.style.whiteSpace = previousWhiteSpace;
      titleElement.style.fontSize = previousFontSize;

      let nextTitleFitPx: number | null = null;
      if (titleRect.width > availableWidth && naturalFontSize > 0) {
        const fitted = naturalFontSize * ((availableWidth - 1) / titleRect.width);
        const fittedFloor = Math.floor(fitted * 4) / 4;
        // At enlarged reader sizes, let long names wrap before shrinking
        // them below the reader's selected section-heading size.
        nextTitleFitPx = Math.min(naturalFontSize, Math.max(minFontSize, fittedFloor));
      }
      setTitleFitPx((current) =>
        current === nextTitleFitPx ? current : nextTitleFitPx,
      );
    };
    const scheduleMeasurement = () => {
      if (frameId === null) {
        frameId = window.requestAnimationFrame(measurePlacement);
      }
    };

    measurePlacement();

    let lastWidth = titleElement.clientWidth;
    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver((entries) => {
            const width = entries[0]?.contentRect.width;
            if (width === undefined || width === lastWidth) return;
            lastWidth = width;
            scheduleMeasurement();
          });
    resizeObserver?.observe(titleElement);

    const rootStyle = document.documentElement.style;
    let textScale = rootStyle.getPropertyValue(TEXT_SIZE_PROPERTY);
    let tracking = rootStyle.getPropertyValue(READER_TRACKING_PROPERTY);
    let leading = rootStyle.getPropertyValue(READER_LEADING_PROPERTY);
    const appearanceObserver =
      typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver((records) => {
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
            if (
              typographyChanged ||
              records.some((record) => record.attributeName !== "style")
            ) {
              scheduleMeasurement();
            }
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

  return titleFitPx;
}
