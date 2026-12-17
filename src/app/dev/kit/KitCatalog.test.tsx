// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { KitCatalog } from "./KitCatalog";

vi.setConfig({ testTimeout: 15_000 });

vi.mock("@/features/appearance/StylePicker", () => ({ StylePicker: () => <button>Style</button> }));
vi.mock("@/features/appearance/SchemeToggle", () => ({ SchemeToggle: () => <button>Mode</button> }));
vi.mock("next/navigation", () => ({ useSelectedLayoutSegments: () => [] }));

const scroll = vi.fn();
const activate = new Map<string, () => void>();
const resized = new Map<Element, () => void>();
beforeEach(() => {
  history.replaceState({}, "", "/dev/kit");
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: scroll });
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private callback: (entries: { isIntersecting: boolean }[]) => void) {}
    observe(element: Element) {
      activate.set(element.id, () => this.callback([{ isIntersecting: true }]));
    }
    disconnect() {}
  });
  vi.stubGlobal("ResizeObserver", class {
    constructor(private callback: () => void) {}
    observe(element: Element) { resized.set(element, this.callback); }
    unobserve(element: Element) { resized.delete(element); }
    disconnect() {
      for (const [element, callback] of resized) {
        if (callback === this.callback) resized.delete(element);
      }
    }
  });
});

afterEach(() => {
  cleanup();
  activate.clear();
  resized.clear();
  scroll.mockClear();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

it("keeps a cold mobile jump on Button as Command mounts, then releases manual scrolling", () => {
  render(<KitCatalog />);
  expect(screen.queryByText("Searchable palette")).toBeNull();
  fireEvent.change(screen.getByLabelText("Jump to component"), { target: { value: "button" } });
  const button = document.getElementById("button")!;
  expect(location.hash).toBe("#button");
  expect(scroll.mock.contexts).toEqual([button]);
  act(() => activate.get("command")!());
  expect(screen.getByText("Searchable palette")).toBeVisible();
  expect(scroll.mock.contexts).toEqual([button]);

  const main = screen.getByRole("main");
  vi.spyOn(button, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 450, 360, 1400));
  resized.get(main)!();
  expect(scroll.mock.contexts).toEqual([button, button]);
  fireEvent.wheel(window);
  expect(resized.has(main)).toBe(false);
  fireEvent.keyDown(screen.getByPlaceholderText("Type a command or search…"), { key: "ArrowDown" });
  expect(screen.getByText("Calendar").closest('[role="option"]')).toHaveAttribute("aria-selected", "true");
});

it("copies the exact export by the heading and restores the filter after View tabs", async () => {
  const user = userEvent.setup();
  render(<KitCatalog />);
  const filter = screen.getByLabelText("Filter components");
  fireEvent.change(filter, { target: { value: " buttonVariants " } });
  const copy = screen.getByRole("button", { name: "Copy buttonVariants import" });
  expect(copy.closest("header")).toHaveTextContent("Button");
  await user.click(copy);
  expect(await navigator.clipboard.readText()).toBe('import { buttonVariants } from "@/components/ui";');
  await user.click(screen.getByText("View tabs"));
  expect(location.hash).toBe("#tabs");
  expect(filter).toHaveValue("");
  expect(scroll.mock.contexts).toEqual([document.getElementById("tabs")]);
  history.back();
  await waitFor(() => expect(filter).toHaveValue(" buttonVariants "));
  expect(document.getElementById("tabs")).toBeNull();
  fireEvent.keyDown(filter, { key: "Escape" });
  expect(filter).toHaveValue("");
  expect(screen.getByLabelText("Copy Button import").closest("header")).toHaveTextContent('import { Button } from "@/components/ui/button";');
}, 15_000);

it("opens a direct example link and returns to it after visiting kit controls", async () => {
  history.replaceState({}, "", "/dev/kit#public-tokens-chip-nav");
  render(<KitCatalog />);
  const example = document.getElementById("public-tokens-chip-nav")!;
  expect(example).toHaveFocus();
  fireEvent.click(screen.getByRole("link", { name: "Kit controls" }));
  expect(document.getElementById("kit-controls")).toHaveFocus();
  history.back();
  await waitFor(() => expect(example).toHaveFocus());
});

it("reopens Design tokens on a repeated fragment without adding a history entry", () => {
  render(<KitCatalog />);
  const link = screen.getByRole("link", { name: "Design tokens" });
  fireEvent.click(link);
  const tokens = document.querySelector<HTMLDetailsElement>("details#tokens")!;
  expect(tokens).toHaveAttribute("open");
  expect(within(tokens).getByText("--theme-body-bg")).toBeVisible();
  const length = history.length;
  fireEvent.click(tokens.querySelector("summary")!);
  expect(tokens).not.toHaveAttribute("open");
  fireEvent.click(link);
  expect(tokens).toHaveAttribute("open");
  expect(history.length).toBe(length);
  expect(scroll.mock.contexts).toEqual([tokens, tokens]);
});

it("links distinct guide examples to the parent directory row and shares their policy link", () => {
  render(<KitCatalog />);
  const guide = within(document.getElementById("which-one")!);
  expect(guide.getAllByRole("link", { name: "Name chips and pills guide" })).toHaveLength(1);
  const directory = screen.getByRole("navigation", { name: "Component directory" });
  const row = within(directory).getByRole("link", { name: "Public tokens" });
  vi.spyOn(directory, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 200, 240, 600));
  vi.spyOn(row, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 1576, 240, 32));
  fireEvent.click(guide.getByRole("link", { name: "PublicChipNav" }));
  expect(directory.scrollTop).toBe(808);
  expect(row).toHaveAttribute("aria-current", "location");
  expect(document.activeElement).toHaveTextContent("PublicChipNav: button mode");
  fireEvent.click(guide.getByRole("link", { name: "PublicNameChip" }));
  expect(document.activeElement).toHaveTextContent("PublicNameChip");
  expect(row).toHaveAttribute("aria-current", "location");
  expect(document.getElementById("public-tokens")).toBeInTheDocument();
});
