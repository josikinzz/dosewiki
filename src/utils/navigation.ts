import type { MouseEvent } from "react";
import { readerHref, readerLocaleForPath } from "./readerNavigation";

type AnchorLikeEvent = MouseEvent<HTMLAnchorElement>;

export function isPlainLeftClick(event: AnchorLikeEvent) {
  return (
    event.button === 0 &&
    !event.defaultPrevented &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey &&
    (!event.currentTarget.target || event.currentTarget.target === "_self")
  );
}

export function prefersReducedMotion() {
  return typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function scrollIntoViewRespectingMotion(
  element: HTMLElement,
  options: Omit<ScrollIntoViewOptions, "behavior"> = {},
) {
  element.scrollIntoView({
    behavior: prefersReducedMotion() ? "auto" : "smooth",
    block: "start",
    ...options,
  });
}

export function replaceCurrentIndexViewPath(appPath: string, search?: string): void {
  if (typeof window === "undefined") {
    return;
  }
  const locale = readerLocaleForPath(window.location.pathname);
  const path = locale ? readerHref(appPath, locale.code) : appPath;
  const query = search ? `?${search}` : "";
  window.history.replaceState(window.history.state, "", `${path}${query}`);
}
