// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createEmptyArticle } from "@/data/schema/defaults.generated";
import { HarmPotentialSection } from "../HarmPotentialSection";
import { ToleranceSection } from "../ToleranceSection";

describe("article safety sections", () => {
  it("keeps the caution first and each tolerance entry in reading order", () => {
    const article = createEmptyArticle();
    article.tolerance = {
      full_tolerance: "First explanation",
      half_tolerance: "Second explanation",
      baseline_tolerance: "Third explanation",
      cross_tolerance: ["Last entry", "Another entry"],
    };
    render(<ToleranceSection article={article} disclaimer="Timing can vary." />);
    const headings = screen.getAllByRole("heading", { level: 3 });
    expect(headings.map((heading) => heading.textContent)).toEqual([
      "Full Tolerance",
      "Half Tolerance",
      "Baseline Reset",
      "Cross Tolerance",
    ]);
    const caution = screen.getByText("Timing can vary.");
    expect(caution).toBeVisible();
    expect(
      caution.compareDocumentPosition(headings[0]) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(headings[3].closest("section")).toHaveTextContent("Last entry, Another entry");
  });

  it("keeps both risk ratings with their explanations and omits an absent partner", () => {
    const article = createEmptyArticle();
    const seizure = { level: "high" as const, description: "Seizure description" };
    article.harm_potential = {
      psychosis: { level: "low", description: "Psychosis description" },
      seizure,
    };
    const { rerender } = render(<HarmPotentialSection article={article} />);
    const psychosis = screen.getByRole("heading", { name: "Psychosis Risk" }).closest("section");
    const seizures = screen.getByRole("heading", { name: "Seizure Risk" }).closest("section");
    expect(psychosis).toHaveTextContent("Low");
    expect(psychosis).toHaveTextContent("Psychosis description");
    expect(seizures).toHaveTextContent("High");
    expect(seizures).toHaveTextContent("Seizure description");

    rerender(<HarmPotentialSection article={{ ...article, harm_potential: { seizure } }} />);
    expect(screen.queryByRole("heading", { name: "Psychosis Risk" })).toBeNull();
    expect(screen.getByText("Seizure description")).toBeVisible();
    expect(screen.getByText("High")).toBeVisible();
  });
});
