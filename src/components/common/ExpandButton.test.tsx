// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ComponentProps } from "react";
import { expect, it } from "vitest";
import { DisclosureCard } from "./DisclosureCard";
import { ExpandButton } from "./ExpandButton";

function Example({ variant }: Pick<ComponentProps<typeof ExpandButton>, "variant">) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ExpandButton
        variant={variant}
        label={variant === "inline" ? undefined : "Sources"}
        count={3}
        isExpanded={open}
        onToggle={() => setOpen(!open)}
        ariaControls="sources"
      />
      <div id="sources" hidden={!open}>Sources list</div>
    </>
  );
}

it.each(["inline", "chip", "floating", "card", "faint", "count"] as const)(
  "keeps the dots and chevron together in the %s control",
  async (variant) => {
    const user = userEvent.setup();
    render(<Example variant={variant} />);
    const name = variant === "inline" ? "section" : "Sources";
    const button = screen.getByRole("button", { name: `Expand ${name}`, expanded: false });
    const glyph = button.querySelector("[data-expand-indicator] svg");
    expect(glyph).toHaveAttribute("aria-hidden", "true");
    expect(glyph?.querySelectorAll("circle")).toHaveLength(3);
    expect(glyph?.querySelector("[data-disclosure-chevron]")).toBeInTheDocument();
    expect(glyph).toHaveAttribute("data-state", "closed");
    if (variant === "count") expect(button).toHaveTextContent("+3");
    expect(button).toHaveAttribute("aria-controls", "sources");
    await user.tab();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: `Collapse ${name}`, expanded: true })).toHaveFocus();
    expect(screen.getByText("Sources list")).toBeVisible();
    expect(button.querySelector("svg")).toBe(glyph);
    expect(glyph).toHaveAttribute("data-state", "open");
    if (variant === "count") expect(button).toHaveTextContent("−3");
    await user.click(button);
    expect(screen.getByText("Sources list")).not.toBeVisible();
    expect(glyph).toHaveAttribute("data-state", "closed");
  },
);

it("keeps the shared indicator inside the native summary without an extra button", async () => {
  render(<DisclosureCard summary="Notes" defaultOpen>More information</DisclosureCard>);
  const summary = screen.getByText("Notes").closest("summary")!;
  const glyph = summary.querySelector("[data-expand-indicator] svg");
  expect(summary.querySelector("[data-disclosure-chevron]")).toBeInTheDocument();
  expect(glyph).not.toHaveAttribute("data-state");
  expect(summary.querySelector("button")).toBeNull();
  const details = summary.closest("details");
  expect(details).toHaveAttribute("open");
  await userEvent.setup().click(summary);
  expect(details).not.toHaveAttribute("open");
  expect(summary.querySelector("svg")).toBe(glyph);
  expect(glyph).not.toHaveAttribute("data-state");
});
