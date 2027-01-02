// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { staticReagentRecordsToDisplayEntries } from "@/lib/reagentTesting";
import { prepareSubstanceTripReports } from "@/features/reports/domain/tripReportIndex";
import { FeedbackSection } from "./FeedbackSection";
import { ReagentSectionView } from "./ReagentSectionView.client";
import { StatusAvatar } from "./StatusAvatar.client";
import { TripReportsSection } from "./TripReportsSection";

describe("article details", () => {
  it.each([0, 2, 3, 4, 6])(
    "keeps the report order and jumps to the first new link with %i single reports",
    async (singleCount) => {
      const user = userEvent.setup();
      const reports = Array.from({ length: 6 }, (_, i) => ({
        slug: `report-${i}`,
        title: `Report ${i}`,
        featured: false,
        subject: { name: "Reader" },
        substances: i < singleCount ? [{ name: "A" }] : [{ name: "A" }, { name: "B" }],
      }));
      const preparedReports = prepareSubstanceTripReports(reports, { collapsedLimit: 3 });
      render(<TripReportsSection preparedReports={preparedReports} />);
      const trigger = screen.getByRole("button", { name: "experience reports, 3 more" });
      expect(screen.getAllByRole("link")).toHaveLength(3);
      await user.click(trigger);
      expect(trigger).toHaveFocus();
      expect(trigger).toHaveTextContent("−3");
      const links = screen.getAllByRole("link");
      expect(links).toHaveLength(reports.length);
      reports.forEach(({ title }, index) => {
        expect(links[index]).toHaveTextContent(title);
      });
      expect(screen.queryAllByRole("heading", { name: "Combinations" }))
        .toHaveLength(singleCount === 6 ? 0 : 1);
      await user.tab();
      expect(screen.getByRole("link", { name: /Report 3/ })).toHaveFocus();
    },
  );

  it("retains written reagent results and the original control at the break", async () => {
    const user = userEvent.setup();
    const entries = staticReagentRecordsToDisplayEntries(
      ["mecke", "mandelin", "marquis", "ehrlich", "hofmann"].map((name) => [name, "No reaction"]),
    );
    render(<ReagentSectionView entries={entries} intro={null} />);
    const trigger = screen.getByRole("button", { name: "reagent results, 1 more" });
    const first = screen.getAllByRole("listitem")[0];
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    await user.click(trigger);
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(5);
    expect(rows[0]).toBe(first);
    expect(rows.every((item) => item.textContent?.includes("No reaction"))).toBe(true);
    expect(trigger.compareDocumentPosition(rows[4]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(trigger).toHaveFocus();
  });

  it("shows initials when a contributor portrait fails to load", () => {
    render(<StatusAvatar name="Test Name" imageUrl="/missing-avatar.webp" />);
    fireEvent.error(screen.getByAltText("Test Name avatar"));
    expect(screen.getByText("TN")).toBeVisible();
  });

  it("focuses the category on each open and preserves a cancelled draft", async () => {
    const user = userEvent.setup();
    render(<FeedbackSection substanceSlug="article" substanceTitle="Article" />);
    const trigger = screen.getByRole("button", { name: /suggest an edit/i });
    await user.click(trigger);
    const category = () => screen.getByRole("combobox", { name: "What kind of feedback?" });
    await waitFor(() => expect(category()).toHaveFocus());
    await user.type(screen.getByRole("textbox", { name: /Details/ }), "Draft");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(trigger).toHaveFocus();
    await user.click(trigger);
    await waitFor(() => expect(category()).toHaveFocus());
    expect(screen.getByRole("textbox", { name: /Details/ })).toHaveValue("Draft");
  });

  it("returns focus to the only feedback action after a successful submission", async () => {
    const user = userEvent.setup();
    const submit = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({}));
    try {
      render(<FeedbackSection substanceSlug="article" substanceTitle="Article" />);
      await user.click(screen.getByRole("button", { name: /suggest an edit/i }));
      await user.type(await screen.findByRole("textbox", { name: /Details/ }), "Draft");
      await user.click(screen.getByRole("button", { name: "Send feedback" }));
      expect(await screen.findByRole("button", { name: "Send more feedback" })).toHaveFocus();
      expect(submit).toHaveBeenCalledOnce();
      expect(screen.queryByRole("textbox", { name: /Details/ })).toBeNull();
    } finally {
      submit.mockRestore();
    }
  });
});
