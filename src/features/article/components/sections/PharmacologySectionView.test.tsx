// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Slots } from "../../EditSlots";
import { describe, expect, it } from "vitest";
import {
  PharmacologySectionView,
  type PharmacologySectionViewProps,
} from "./PharmacologySectionView.client";

const base: PharmacologySectionViewProps = {
  hasSummary: true,
  hasPharmacodynamics: true,
  hasPharmacokinetics: true,
  pharmacodynamicsContent: "Dynamics overview",
  pharmacokineticsContent: "Kinetics overview",
  missingPharmacodynamicsSlot: null,
  missingPharmacokineticsSlot: null,
  halfLifeContent: null,
  bindingRows: Array.from({ length: 6 }, (_, index) => ({
    site: "Site " + index,
    activity: "",
    affinity: "",
    efficacy: "",
  })),
  bindingTitleAdornment: <a href="#source-1">First citation</a>,
  metaboliteRows: Array.from({ length: 4 }, (_, index) => ({
    name: "Metabolite " + index,
    qualifications: [],
  })),
  metaboliteTitleAdornment: <a href="#source-2">Second citation</a>,
  subsectionGapNotice: null,
};

describe("Pharmacology", () => {
  it("replaces the entire metabolite row including the old status and qualifiers", () => {
    render(<Slots.Provider value={{ action: null, field: (path, children) =>
      path === "pharmacology.metabolites[0]" ? "Example (inactive)" : children }}>
      <PharmacologySectionView {...base} hasPharmacokinetics={false}
        metaboliteRows={[{ name: "Example", status: "active", qualifications: ["Old qualifier"] }]} />
    </Slots.Provider>);
    expect(screen.getByText("Example (inactive)")).toBeVisible();
    expect(screen.queryByText("active")).toBeNull();
    expect(screen.queryByText("Old qualifier")).toBeNull();
  });

  it("keeps each table, its toggle and citations associated when both are open", async () => {
    const user = userEvent.setup();
    render(<PharmacologySectionView {...base} />);
    const firstCitation = screen.getByText("First citation");
    const secondCitation = screen.getByText("Second citation");
    expect(firstCitation).not.toBeVisible();
    expect(secondCitation).not.toBeVisible();
    const binding = screen.getByRole("button", {
      name: "Expand binding sites",
    });
    const metabolites = screen.getByRole("button", {
      name: "Expand metabolites",
    });
    await user.click(binding);
    await user.click(metabolites);
    for (const [trigger, name, row, citation] of [
      [binding, "Binding Sites", "Site 5", firstCitation],
      [metabolites, "Metabolites", "Metabolite 3", secondCitation],
    ] as const) {
      const container = document.getElementById(
        trigger.getAttribute("aria-controls")!,
      )!;
      const table = within(container).getByRole("group", { name });
      expect(table).toContainElement(citation);
      expect(within(table).getByText(row)).toBeVisible();
    }
    await user.click(binding);
    expect(firstCitation).not.toBeVisible();
    expect(secondCitation).toBeVisible();
    expect(binding).toHaveFocus();
    await user.click(binding);
    expect(screen.getByText("First citation")).toBe(firstCitation);
  });

  it("shows table-only data immediately and omits an empty kinetics heading", () => {
    render(
      <PharmacologySectionView
        {...base}
        hasSummary={false}
        hasPharmacokinetics={false}
        metaboliteRows={[]}
        missingPharmacokineticsSlot={<button>Add kinetics</button>}
        subsectionGapNotice={<span>Missing kinetics</span>}
      />,
    );
    expect(screen.getByText("Site 5")).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Pharmacokinetics" }),
    ).toBeNull();
    expect(screen.getByRole("button", { name: "Add kinetics" })).toBeVisible();
    expect(screen.getByText("Missing kinetics")).toBeVisible();
  });

  it("keeps a lone kinetics group and its half-life without empty controls", () => {
    render(
      <PharmacologySectionView
        {...base}
        hasSummary={false}
        hasPharmacodynamics={false}
        halfLifeContent="Half-life explanation"
        bindingRows={[]}
        metaboliteRows={[]}
      />,
    );
    expect(screen.getByText("Half-life explanation")).toBeVisible();
    expect(screen.getByText("Kinetics overview")).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Pharmacodynamics" }),
    ).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
