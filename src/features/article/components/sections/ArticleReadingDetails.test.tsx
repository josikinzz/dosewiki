// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { prepareSubstanceTripReports } from "@/features/reports/domain/tripReportIndex";
import { HistoryCultureSectionView } from "./HistoryCultureSectionView.client";
import { TripReportsSection } from "./TripReportsSection";
import type { HistorySectionViewModel } from "./historyCultureModel";

describe("article reading order", () => {
  it("reaches the history continuation and its sources before the biographies", async () => {
    const user = userEvent.setup();
    const chapter: HistorySectionViewModel = {
      id: "opening",
      heading: "Early days",
      icon: "lucide:book",
      isNotableIndividuals: false,
      hasContent: true,
      fullContent: "Opening chapter",
      excerpt: {
        preview: "Opening",
        continuation: <a href="#first">First source</a>,
      },
      subsections: [],
    };
    render(
      <HistoryCultureSectionView
        model={{
          sections: [
            chapter,
            {
              ...chapter,
              id: "later",
              heading: "Later research",
              fullContent: <a href="#later">Later source</a>,
            },
            {
              ...chapter,
              id: "people",
              heading: "Notable individuals",
              isNotableIndividuals: true,
              hasContent: false,
              subsections: [{ id: "author", heading: "Author", content: "Biography" }],
            },
          ],
        }}
      />,
    );
    const toggle = screen.getByRole("button", { name: "Expand Full history" });
    await user.click(toggle);
    for (const label of ["First source", "Later source", "Author"]) {
      await user.tab();
      expect(document.activeElement).toHaveAccessibleName(label);
    }
    await user.keyboard("{Enter}");
    expect(screen.getByText("Biography")).toBeVisible();
    expect(screen.getByText("Opening")).toBeVisible();
  });

  it("keeps the byline and featured status accessible without reading out portraits", () => {
    const reports = ["Alba", "Brook"].map((name, index) => ({
      slug: name.toLowerCase(),
      title: "Report " + index,
      featured: index === 0,
      subject: { name, avatar_url: index ? "/brook.webp" : undefined },
      substances: [{ name: "A" }],
    }));
    render(
      <TripReportsSection
        preparedReports={prepareSubstanceTripReports(reports, { collapsedLimit: 3 })}
      />,
    );
    const [first, second] = screen.getAllByRole("link");
    expect(first).toHaveAccessibleName(/Report 0.*Featured report.*by Alba/);
    expect(second).toHaveAccessibleName("Report 1 by Brook");
    expect(screen.queryByRole("img")).toBeNull();
  });
});
