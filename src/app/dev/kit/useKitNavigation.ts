import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { stories } from "./registry";

const parents = new Map<string, string>();
for (const id of ["kit-controls", "which-one", "tokens"]) parents.set(id, id);
for (const story of stories) {
  parents.set(story.id, story.id);
  for (const example of story.examples) {
    if (example.id) parents.set(example.id, story.id);
  }
}

function revealRow(directory: HTMLElement) {
  const row = directory.querySelector('[aria-current="location"]');
  if (!row) return;
  const { top, bottom } = row.getBoundingClientRect();
  const bounds = directory.getBoundingClientRect();
  // Only move the directory's own scrollport, never the page.
  if (top < bounds.top) directory.scrollTop += top - bounds.top;
  else if (bottom > bounds.bottom) directory.scrollTop += bottom - bounds.bottom;
}

function alignDestination(element: HTMLElement) {
  if (element instanceof HTMLDetailsElement) element.open = true;
  (element.querySelector<HTMLElement>(":scope > summary, :scope > header h3 > a") ?? element).focus({ preventScroll: true });
  const align = () => element.scrollIntoView({ block: "start", behavior: "instant" });
  align();

  // Nearby lazy stages can grow above the target. Correct only layout shifts
  // during this jump, and relinquish control on the first user input.
  const main = element.closest("main");
  if (!main || typeof ResizeObserver === "undefined") return;
  let top = element.getBoundingClientRect().top;
  let pageY = window.scrollY;
  const observer = new ResizeObserver(() => {
    const currentTop = element.getBoundingClientRect().top;
    if (currentTop !== top && window.scrollY !== pageY) {
      stop();
      return;
    }
    if (currentTop !== top) {
      align();
      top = element.getBoundingClientRect().top;
    }
    pageY = window.scrollY;
  });
  observer.observe(main);
  const inputs = ["wheel", "touchstart", "pointerdown", "keydown"];
  function stop() {
    observer.disconnect();
    for (const type of inputs) window.removeEventListener(type, stop, true);
  }
  for (const type of inputs) window.addEventListener(type, stop, { capture: true, passive: true });
  return stop;
}

export function useKitNavigation() {
  const directory = useRef<HTMLElement>(null);
  const [query, setQuery] = useState("");
  const [destination, setDestination] = useState<{ id: string } | null>(null);
  const target = destination && parents.get(destination.id);

  useEffect(() => {
    function restore() {
      const id = window.location.hash.slice(1);
      if (id && !parents.has(id)) return;
      setQuery(window.history.state?.kitFilter ?? "");
      setDestination(id ? { id } : null);
    }
    restore();
    window.addEventListener("popstate", restore);
    window.addEventListener("hashchange", restore);
    return () => {
      window.removeEventListener("popstate", restore);
      window.removeEventListener("hashchange", restore);
    };
  }, []);

  useLayoutEffect(() => {
    if (!destination) return;
    const element = document.getElementById(destination.id);
    if (!element) return;
    if (directory.current) revealRow(directory.current);
    return alignDestination(element);
  }, [destination]);

  function filter(value: string) {
    setQuery(value);
    setDestination(null);
    const { pathname, search } = window.location;
    window.history.replaceState({ ...window.history.state, kitFilter: value }, "", pathname + search);
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: "instant" });
  }

  function jump(id: string) {
    const parent = parents.get(id);
    if (!parent) return;
    const kitFilter = document.getElementById(parent) ? query : "";
    if (window.location.hash !== `#${id}`) {
      window.history.pushState({ kitFilter }, "", `#${id}`);
    }
    setQuery(kitFilter);
    setDestination({ id });
  }

  return { query, filter, target, jump, directory };
}
