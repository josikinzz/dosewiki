// @vitest-environment jsdom
import type { AnchorHTMLAttributes } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DosageDurationSection } from "./DosageDurationSection";
import { articleWithRoutes, dosedRoute, timedRoute } from "./DosageDurationSection.testHarness";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={typeof href === "string" && href.length > 0 ? href : "/"} {...props}>
      {children}
    </a>
  ),
}));

describe("DosageDurationSection server HTML", () => {
  it("sends every route's values as labelled rows, hiding all but the first", () => {
    const root = document.createElement("div");
    root.innerHTML = renderToStaticMarkup(
      <DosageDurationSection
        article={articleWithRoutes(
          [
            dosedRoute("oral"),
            dosedRoute("sublingual", {
              dose_ranges: {
                threshold: { min: 1, max: null, unit: "mg" },
                light: { min: 3, max: 6, unit: "mg" },
                moderate: { min: null, max: null, unit: "mg" },
                strong: { min: null, max: null, unit: "mg" },
                heavy: { min: null, max: null, unit: "mg" },
              },
            }),
          ],
          [timedRoute("oral"), timedRoute("sublingual")],
        )}
      />,
    );

    const panels = [...root.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
    expect(panels).toHaveLength(2);
    expect(panels.map((panel) => panel.hidden)).toEqual([false, true]);
    const tabs = [...root.querySelectorAll('[role="tab"]')];
    expect(tabs.map((tab) => tab.getAttribute("aria-controls"))).toEqual(
      panels.map((panel) => panel.id),
    );

    const doseRows = (panel: HTMLElement) =>
      [...panel.querySelectorAll('[role="table"][aria-label="Dosage"] [role="row"]')].map(
        (row) => row.textContent,
      );
    expect(doseRows(panels[0])).toEqual(["Threshold ~2 mg", "Light 4-8 mg", "Moderate 8-14 mg"]);
    expect(doseRows(panels[1])).toEqual(["Threshold ~1 mg", "Light 3-6 mg"]);
    expect(panels[1].querySelector('[role="table"][aria-label="Duration"]')?.textContent).toContain(
      "Onset 5-10 minutes",
    );
  });
});
