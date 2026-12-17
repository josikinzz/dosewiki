// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PUBLIC_SPECULATION_RULES_SCRIPT } from "@server/next/speculationRules";
import { SmartLink } from "./SmartLink";

type Router = NonNullable<ComponentProps<typeof AppRouterContext.Provider>["value"]>;

let prefetch: ReturnType<typeof vi.fn>;
let path = 0;

function renderLink() {
  prefetch = vi.fn();
  const router = { prefetch, push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn() } as unknown as Router;
  // A fresh path per test, so the module's intent memory does not carry over.
  path += 1;
  render(
    <AppRouterContext.Provider value={router}>
      <SmartLink href={`/substance-${path}`}>Substance</SmartLink>
    </AppRouterContext.Provider>,
  );
  return screen.getByRole("link", { name: "Substance" });
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("does not prefetch when a tap or click presses the link", () => {
  const link = renderLink();
  fireEvent.pointerDown(link, { pointerType: "touch" });
  fireEvent.focus(link);
  act(() => vi.advanceTimersByTime(500));
  expect(prefetch).not.toHaveBeenCalled();
});

it("prefetches after a hover dwell, and a press cancels a dwell that has not finished", () => {
  const link = renderLink();
  fireEvent.pointerEnter(link, { pointerType: "mouse" });
  fireEvent.pointerDown(link, { pointerType: "mouse" });
  act(() => vi.advanceTimersByTime(500));
  expect(prefetch).not.toHaveBeenCalled();

  fireEvent.pointerEnter(link, { pointerType: "mouse" });
  act(() => vi.advanceTimersByTime(80));
  expect(prefetch).toHaveBeenCalledTimes(1);
});

it("marks the anchor so speculation rules skip it", () => {
  const link = renderLink();
  expect(link.hasAttribute("data-smart-link")).toBe(true);
  const rules = JSON.parse(PUBLIC_SPECULATION_RULES_SCRIPT) as { prefetch: { where: { and: unknown[] } }[] };
  const excludedSelectors = rules.prefetch[0].where.and
    .flatMap((clause) => {
      const selector = (clause as { not?: { selector_matches?: string } }).not?.selector_matches;
      return selector ? [selector] : [];
    })
    .join(", ");
  expect(link.matches(excludedSelectors)).toBe(true);
});
