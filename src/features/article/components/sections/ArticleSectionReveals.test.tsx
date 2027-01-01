// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { HistoryCultureSectionView } from "./HistoryCultureSectionView.client";
import { historyExcerpt } from "./historyCultureText";
import { PharmacologySectionView } from "./PharmacologySectionView.client";

describe("Article section reveals", () => {
  it("keeps the same pharmacology label, button, icon and panel through keyboard toggles", async () => {
    const user = userEvent.setup();
    render(
      <PharmacologySectionView
        hasSummary
        hasPharmacodynamics
        hasPharmacokinetics
        pharmacodynamicsContent="First overview"
        pharmacokineticsContent="Second overview"
        missingPharmacodynamicsSlot={null}
        missingPharmacokineticsSlot={null}
        halfLifeContent={null}
        bindingRows={[
          {
            site: "Example site",
            affinity: "",
            efficacy: "",
            mechanismLink: { href: "/mechanism/example", baseSlug: "example" },
          },
        ]}
        bindingTitleAdornment={<a href="#ref-1">Citation</a>}
        metaboliteRows={[{ name: "Example metabolite", qualifications: [] }]}
        metaboliteTitleAdornment={null}
        subsectionGapNotice={null}
      />,
    );
    const citation = screen.getByText("Citation");
    expect(citation).toBeVisible();
    for (const [title, row] of [
      ["Binding Sites", "Example site"],
      ["Metabolites", "Example metabolite"],
    ]) {
      const trigger = screen.getByRole("button", {
        name: `Expand ${title.toLowerCase()}`,
      });
      const mark = trigger.querySelector("[data-expand-indicator]");
      expect(mark).toBeTruthy();
      const panel = document.getElementById(
        trigger.getAttribute("aria-controls")!,
      )!;
      expect(panel).not.toBeVisible();
      trigger.focus();
      await user.keyboard("{Enter}");
      expect(trigger).toHaveFocus();
      expect(trigger).toHaveTextContent(title);
      expect(trigger).toHaveTextContent("−1");
      expect(trigger.querySelector("[data-expand-indicator]")).toBe(mark);
      expect(trigger.querySelector("a")).toBeNull();
      expect(panel).toBeVisible();
      expect(panel).toHaveTextContent(row);
      if (title === "Binding Sites") {
        await user.tab();
        expect(citation).toHaveFocus();
        await user.tab();
        expect(screen.getByRole("link", { name: row })).toHaveFocus();
        await user.tab({ shift: true });
        await user.tab({ shift: true });
      }
      await user.keyboard(" ");
      expect(trigger).toHaveFocus();
      expect(trigger).toHaveTextContent("+1");
      expect(panel).not.toBeVisible();
    }
  });

  it("splits long history at a sentence boundary, preserving adjacent markers", () => {
    const preview = "A".repeat(293) + ". [cite:example-123][cite:example-456]";
    const continuation = "Another sentence. ".repeat(32).trim();
    expect(historyExcerpt(`${preview} ${continuation}`)).toEqual({
      preview,
      continuation,
    });
    expect(historyExcerpt("A short history.")).toBeNull();
    expect(historyExcerpt("X".repeat(725))).toBeNull();
  });

  it("puts the history button at the end of the excerpt and keeps hidden citations addressable", async () => {
    const user = userEvent.setup();
    render(
      <HistoryCultureSectionView
        model={{
          sections: [],
          freeform: {
            fullContent: "Whole field for editing",
            excerpt: {
              preview: "Opening history",
              continuation: <a href="#ref">Further history</a>,
            },
          },
        }}
      />,
    );
    const preview = screen.getByText("Opening history");
    const trigger = screen.getByRole("button", { name: "Expand Full history" });
    const continuation = screen.getByText("Further history");
    expect(
      preview.compareDocumentPosition(trigger) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(continuation).not.toBeVisible();
    await user.click(trigger);
    expect(trigger).toHaveFocus();
    expect(continuation).toBeVisible();
    expect(preview).toBeVisible();
    await user.tab();
    expect(continuation).toHaveFocus();
  });
});
