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

it.each(["inline", "count"] as const)(
  "toggles the %s control by keyboard and pointer without losing focus",
  async (variant) => {
    const user = userEvent.setup();
    render(<Example variant={variant} />);
    const name = variant === "inline" ? "section" : "Sources";
    const button = screen.getByRole("button", { name: `Expand ${name}`, expanded: false });
    if (variant === "count") expect(button).toHaveTextContent("+3");
    expect(button).toHaveAttribute("aria-controls", "sources");
    await user.tab();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: `Collapse ${name}`, expanded: true })).toHaveFocus();
    expect(screen.getByText("Sources list")).toBeVisible();
    if (variant === "count") expect(button).toHaveTextContent("−3");
    await user.click(button);
    expect(screen.getByText("Sources list")).not.toBeVisible();
  },
);

it("uses a native summary without an extra button", async () => {
  render(<DisclosureCard summary="Notes" defaultOpen>More information</DisclosureCard>);
  const summary = screen.getByText("Notes").closest("summary")!;
  expect(summary.querySelector("button")).toBeNull();
  const details = summary.closest("details");
  expect(details).toHaveAttribute("open");
  await userEvent.setup().click(summary);
  expect(details).not.toHaveAttribute("open");
});
