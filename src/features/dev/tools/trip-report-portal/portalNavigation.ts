export function jumpToPortalSection(target: HTMLElement | null, focus = target) {
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  focus?.focus({ preventScroll: true });
  target?.scrollIntoView?.({ behavior: reduced ? "auto" : "smooth", block: "start" });
}
