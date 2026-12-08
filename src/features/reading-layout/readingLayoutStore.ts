import { useSyncExternalStore } from "react";
import {
  GUIDE_SECTION_ORDER,
  READING_LAYOUT_STORAGE_KEY,
  READING_LAYOUT_STYLE_ID,
  REFERENCE_SECTION_ORDER,
  buildSectionOrderCss,
} from "./readingLayoutBootstrap";

export type ReadingLayout = "guide" | "reference" | "custom";
export type ReadingLayoutPreset = Exclude<ReadingLayout, "custom">;

export interface ReadingLayoutState {
  layout: ReadingLayout;
  order: readonly string[];
}

const PRESET_ORDERS: Record<ReadingLayoutPreset, readonly string[]> = {
  guide: GUIDE_SECTION_ORDER,
  reference: REFERENCE_SECTION_ORDER,
};

const GUIDE_STATE: ReadingLayoutState = {
  layout: "guide",
  order: GUIDE_SECTION_ORDER,
};

export const MOVABLE_SECTION_IDS: readonly string[] = GUIDE_SECTION_ORDER;

const listeners = new Set<() => void>();
let state: ReadingLayoutState | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify() {
  listeners.forEach((listener) => listener());
}

function persist(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    return;
  }
}

function normalizeOrder(candidate: readonly unknown[]): string[] {
  const known = candidate.filter(
    (id): id is string =>
      typeof id === "string" && MOVABLE_SECTION_IDS.includes(id),
  );
  const unique = [...new Set(known)];
  const missing = MOVABLE_SECTION_IDS.filter((id) => !unique.includes(id));
  return [...unique, ...missing];
}

function readStoredState(): ReadingLayoutState {
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(READING_LAYOUT_STORAGE_KEY);
  } catch {
    return GUIDE_STATE;
  }
  if (stored === "reference") {
    return { layout: "reference", order: REFERENCE_SECTION_ORDER };
  }
  if (stored?.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        return { layout: "custom", order: normalizeOrder(parsed) };
      }
    } catch {
      return GUIDE_STATE;
    }
  }
  return GUIDE_STATE;
}

function getState(): ReadingLayoutState {
  state ??= readStoredState();
  return state;
}

function applyState(next: ReadingLayoutState) {
  state = next;
  const root = document.documentElement;
  let style = document.getElementById(READING_LAYOUT_STYLE_ID);
  if (next.layout === "guide") {
    delete root.dataset.readingLayout;
    style?.remove();
    persist(READING_LAYOUT_STORAGE_KEY, null);
  } else {
    root.dataset.readingLayout = next.layout;
    if (!style) {
      style = document.createElement("style");
      style.id = READING_LAYOUT_STYLE_ID;
      document.head.appendChild(style);
    }
    style.textContent = buildSectionOrderCss(next.order);
    persist(
      READING_LAYOUT_STORAGE_KEY,
      next.layout === "reference" ? "reference" : JSON.stringify(next.order),
    );
  }
  notify();
}

export function setReadingLayout(layout: ReadingLayoutPreset) {
  applyState({ layout, order: PRESET_ORDERS[layout] });
}

export function moveSection(
  id: string,
  targetId: string,
  position: "before" | "after",
) {
  if (id === targetId) return;
  const current = getState().order;
  if (!current.includes(id) || !current.includes(targetId)) return;
  const without = current.filter((entry) => entry !== id);
  const targetIndex = without.indexOf(targetId);
  const insertAt = position === "before" ? targetIndex : targetIndex + 1;
  const next = [
    ...without.slice(0, insertAt),
    id,
    ...without.slice(insertAt),
  ];
  if (next.every((entry, index) => entry === current[index])) return;
  applyState({ layout: "custom", order: next });
}

export function useReadingLayoutState(): ReadingLayoutState {
  return useSyncExternalStore(subscribe, getState, () => GUIDE_STATE);
}

export function orderForReadingLayout<T extends { id: string }>(
  items: T[],
  order: readonly string[],
): T[] {
  const movable = items
    .filter((item) => order.includes(item.id))
    .sort((left, right) => order.indexOf(left.id) - order.indexOf(right.id));
  let next = 0;
  return items.map((item) =>
    order.includes(item.id) ? movable[next++] : item,
  );
}
