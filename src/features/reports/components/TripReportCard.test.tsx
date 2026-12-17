// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { iconHref } from "@/utils/josieIcons";
import { TripReportCard } from "./TripReportCard";

describe("TripReportCard", () => {
  it("keeps the Featured badge in flow beside the title instead of over it", () => {
    render(
      <TripReportCard
        report={{
          authorName: "Reader",
          featured: true,
          slug: "drowning",
          substances: [{ name: "DXM" }],
          title: "Drowning in Its Throat",
        }}
      />,
    );
    const badge = screen.getByText("Featured").closest("span[class]")!;
    const titleRow = screen.getByRole("heading", { name: "Drowning in Its Throat" }).parentElement!;
    expect(titleRow).toHaveAttribute("data-report-card-title-row");
    expect(titleRow).toContainElement(badge as HTMLElement);
    expect(titleRow.className).toContain("flex-wrap");
    expect(badge.className).not.toMatch(/\babsolute\b/);
  });

  it("gives each substance chip its own icon with a beaker fallback", () => {
    render(
      <TripReportCard
        report={{
          authorName: "Reader",
          featured: false,
          slug: "mix",
          substances: [{ name: "4-AcO-DET", dose: "20mg", roa: "oral" }, { name: "LSD" }, { name: "Mystery tea" }],
          title: "A Mix",
        }}
      />,
    );
    const chipIcon = (name: string) =>
      screen.getByText(name).parentElement!.querySelector("use")!.getAttribute("href");
    expect(chipIcon("4-AcO-DET")).toBe(iconHref("substance:4-aco-det"));
    expect(chipIcon("LSD")).toBe(iconHref("substance:lsd"));
    expect(chipIcon("Mystery tea")).toBe(iconHref("lucide:beaker"));
  });
});
