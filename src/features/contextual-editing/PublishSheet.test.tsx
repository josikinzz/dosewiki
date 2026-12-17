// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PublishSheet, type PublishSheetIssue } from "./PublishSheet";

afterEach(cleanup);

function sheet(issues: PublishSheetIssue[], onPublish = vi.fn(async () => {})) {
  render(<PublishSheet changes={[]} targets={["/substances/fixture"]} receipt={null} actions={["Publish", "Submit for review"]} issues={issues} onPublish={onPublish} />);
  return onPublish;
}

describe("publish sheet eligibility", () => {
  it("lists every reference warning with its jump action and still allows submitting for review", async () => {
    const jump = vi.fn();
    const onPublish = sheet([
      { key: "a", severity: "warning", text: 'Reference #35 ("Shulgin 1974"): That source has no usable citation id.', action: { label: "Fix reference #35", onSelect: jump } },
      { key: "b", severity: "warning", text: 'Reference #36 ("Nichols 2016"): A source needs a title.', action: { label: "Fix reference #36", onSelect: () => {} } },
    ]);
    const list = screen.getByTestId("publish-sheet-issues");
    expect(within(list).getByText(/Reference #35 \("Shulgin 1974"\)/)).toBeTruthy();
    expect(within(list).getByText(/Reference #36 \("Nichols 2016"\)/)).toBeTruthy();
    expect(within(list).getByText("2 problems found in this change.")).toBeTruthy();
    await userEvent.click(within(list).getByRole("button", { name: "Fix reference #35" }));
    expect(jump).toHaveBeenCalledOnce();
    expect((screen.getByRole("button", { name: "Publish" }) as HTMLButtonElement).disabled).toBe(true);
    const submit = screen.getByRole("button", { name: "Submit for review" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(false);
    await userEvent.click(submit);
    expect(onPublish).toHaveBeenCalledWith("Submit for review");
  });

  it("blocks both actions on an error", () => {
    sheet([{ key: "a", severity: "error", text: "Reference #2: A source link must be a web address, not a script or data URL." }]);
    expect((screen.getByRole("button", { name: "Publish" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Submit for review" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Fix before publishing or submitting")).toBeTruthy();
  });

  it("enables both actions without issues", () => {
    sheet([]);
    expect((screen.getByRole("button", { name: "Publish" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: "Submit for review" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByTestId("publish-sheet-issues")).toBeNull();
  });
});
