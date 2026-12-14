// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ArticleReadingFlow } from "../ArticleReadingFlow.client";
import { DosageDurationSection } from "./DosageDurationSection";
import { articleWithRoutes, dosedRoute, timedRoute } from "./DosageDurationSection.testHarness";
import { HeroSection } from "./HeroSection";

afterEach(() => vi.unstubAllGlobals());

function articleView(article: ReturnType<typeof articleWithRoutes>, wide = true) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: wide && query === "(min-width: 1200px)",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  return (
    <ArticleReadingFlow
      className=""
      opening={
        <HeroSection
          article={article}
          showPreviewBadge={false}
          dosageSection={<DosageDurationSection article={article} />}
        />
      }
    >
      {null}
    </ArticleReadingFlow>
  );
}

describe("wide substance infobox", () => {
  it("keeps formula and weight visible and discloses the remaining identifiers once", async () => {
    const user = userEvent.setup();
    const article = articleWithRoutes([], []);
    article.identification.molecular_formula = "C8H10N4O2";
    article.identification.molecular_weight = "194.19 g/mol";
    article.identification.cas_number = "58-08-2";
    const { rerender } = render(articleView(article));
    const panel = screen.getByRole("complementary", { name: article.title });
    expect(panel).toHaveTextContent("C8H10N4O2");
    expect(within(panel).getByText("194.19 g/mol")).toBeVisible();
    const cas = within(panel).getByText("58-08-2");
    expect(cas).not.toBeVisible();
    await user.click(within(panel).getByRole("button", { name: "Expand chemistry details" }));
    expect(cas).toBeVisible();
    expect(within(panel).getAllByText("Formula")).toHaveLength(1);
    rerender(articleView(article, false));
    const close = screen.getByRole("button", { name: "Collapse chemistry details" });
    expect(close).toHaveTextContent("Chemistry");
    expect(close).toHaveFocus();
    expect(screen.getByText("58-08-2")).toBeVisible();
    await user.click(close);
    expect(screen.getByText("58-08-2")).not.toBeVisible();
  });

  it("reveals extra names after the same focused count button", async () => {
    const user = userEvent.setup();
    const article = articleWithRoutes([], []);
    article.identification.alternative_names = ["One", "Two", "Three", "Four", "Five", "Six"];
    render(articleView(article, false));
    const button = screen.getByRole("button", { name: "Expand alternative names" });
    expect(button).toHaveTextContent("+1");
    const extra = screen.getByText("Six");
    expect(extra).not.toBeVisible();
    await user.click(button);
    expect(button).toHaveFocus();
    expect(button).toHaveTextContent("−1");
    expect(button).toHaveAttribute("aria-controls", extra.id);
    expect(extra).toBeVisible();
    expect(extra.previousElementSibling).toBe(button);
  });

  it("keeps one title when the substitutive name repeats it", () => {
    const article = articleWithRoutes([], []);
    article.identification.substitutive_name = article.title;
    render(articleView(article, false));
    expect(screen.getAllByText(article.title)).toHaveLength(1);
  });

  it("preserves nonstandard formula syntax without offering an empty disclosure", () => {
    const article = articleWithRoutes([], []);
    article.identification.molecular_formula = "CuSO4·5H2O";
    render(articleView(article));
    expect(screen.getByText("CuSO4·5H2O")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Expand chemistry details" })).toBeNull();
  });

  it("shows a single route as a label and keeps the note control on its label", async () => {
    const user = userEvent.setup();
    const article = articleWithRoutes(
      [dosedRoute("oral", { bioavailability: "80%", bioavailability_notes: "Note text" })],
      [timedRoute("oral")],
    );
    const { rerender } = render(articleView(article));
    const box = within(screen.getByRole("complementary"));
    expect(box.getByText("Oral")).toBeVisible();
    expect(box.queryByRole("tablist")).toBeNull();
    const expand = box.getByRole("button", { name: /Expand .*bioavailability notes/i });
    expect(expand).toHaveTextContent("Bioavailability");
    await user.click(expand);
    expect(box.getByText("Note text")).toBeVisible();
    rerender(articleView(article, false));
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.getByText("Oral")).toBeVisible();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByText("Note text")).toBeVisible();
    expect(expand).toHaveFocus();
    expect(expand).toHaveAttribute("aria-expanded", "true");
  });

  it("retains the selected route when switching between panel and article", async () => {
    const user = userEvent.setup();
    const article = articleWithRoutes([dosedRoute("oral"), dosedRoute("sublingual")], []);
    const { rerender } = render(articleView(article));
    await user.click(screen.getByRole("tab", { name: "Sublingual route" }));
    rerender(articleView(article, false));
    expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("Sublingual");
    rerender(articleView(article));
    expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("Sublingual");
    expect(screen.getAllByRole("heading", { name: "Dosage & Duration" })).toHaveLength(1);
  });
});
