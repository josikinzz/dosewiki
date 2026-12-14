import { useLayoutEffect, useRef } from "react";

export function useSaveBar(profileKey?: string) {
  const barRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const bar = barRef.current;
    const panel = bar?.parentElement;
    if (!bar || !panel) return;

    const viewport = window.visualViewport;
    let frame = 0;
    const measure = () => {
      const height = bar.getBoundingClientRect().height;
      const available = viewport?.height ?? window.innerHeight;
      // Let long notices flow with the page when the keyboard leaves little room.
      const sticky = height < available / 2;
      bar.style.position = sticky ? "sticky" : "static";
      panel.style.setProperty("--profile-save-height", sticky ? `${Math.ceil(height)}px` : "0px");

      const field = document.activeElement;
      if (!(field instanceof HTMLElement) || !panel.contains(field) || bar.contains(field)) return;
      const top = viewport?.offsetTop ?? 0;
      const limit = Math.min(top + available, bar.getBoundingClientRect().top) - 12;
      const rect = field.getBoundingClientRect();
      let bottom = rect.bottom;
      for (const id of field.getAttribute("aria-describedby")?.split(" ") ?? []) {
        const help = document.getElementById(id);
        if (help) bottom = Math.max(bottom, help.getBoundingClientRect().bottom);
      }
      // Prefer the input itself if a tall field and its help cannot both fit.
      const delta = Math.min(bottom - limit, rect.top - top - 12);
      if (delta > 0) window.scrollBy({ top: Math.ceil(delta), behavior: "instant" });
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(bar);
    observer?.observe(panel);
    panel.addEventListener("focusin", schedule);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      panel.removeEventListener("focusin", schedule);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [profileKey]);
  return barRef;
}
