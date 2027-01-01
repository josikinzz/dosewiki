import type { MouseEvent } from "react";

let openedFromPage: string | null = null;

/** Call when a link on one page opens the viewer on another. */
export function rememberViewerOpener(event: MouseEvent, slug: string): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  openedFromPage = slug;
}

/** True when a link for this work on the previous page opened the viewer. */
export function takeViewerOpener(slug: string): boolean {
  const opened = openedFromPage === slug;
  openedFromPage = null;
  return opened;
}
