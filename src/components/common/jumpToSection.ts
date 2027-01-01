import { prefersReducedMotion } from "@/utils/navigation";

const SCROLL_IDLE_FRAMES = 4;
const SCROLL_WAIT_MS = 2500;
const MAX_CORRECTIONS = 4;
const LATE_SHIFT_WATCH_MS = 1200;
const JUMP_INTERRUPTIONS = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

export function scrollScope(element: Element) {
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
 * header. Deferred sections and late images above the target would otherwise
 * leave a single tap far from its heading.
 */
export function jumpToSection(target: HTMLElement, onSettled: () => void) {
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
