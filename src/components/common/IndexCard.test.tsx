// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { IndexCard, IndexCardList, IndexCardListItem, IndexCardSection } from "./IndexCard";

it("separates title, icon and disclosure actions, keeping hidden rows out of keyboard navigation", async () => {
  const user = userEvent.setup();
  const onTitle = vi.fn();
  const onIcon = vi.fn();
  const onSelect = vi.fn();
  render(
    <IndexCard
      title="Effects" count={2} icon="lucide:eye"
      onTitleClick={onTitle} onIconClick={onIcon} iconActionLabel="Copy effects"
      contentId="effect-list" defaultExpanded={false}
    >
      <IndexCardList>
        <IndexCardListItem label="Wakefulness" slug="wakefulness" onSelect={onSelect} />
        <IndexCardListItem label="Static row" />
      </IndexCardList>
    </IndexCard>,
  );
  const toggle = screen.getByRole("button", { name: "Expand Effects" });
  expect(toggle.querySelector(".disclosure-glyph")).toBeInTheDocument();
  const panel = document.getElementById("effect-list");
  expect(toggle).toHaveAttribute("aria-controls", "effect-list");
  await user.click(screen.getByRole("button", { name: "Copy effects" }));
  await user.click(screen.getByRole("button", { name: /^Effects/ }));
  expect(onTitle).toHaveBeenCalledOnce();
  expect(onIcon).toHaveBeenCalledOnce();
  expect(panel).toHaveAttribute("inert");
  await user.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(panel).not.toHaveAttribute("inert");
  expect(screen.queryByRole("button", { name: "Static row" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Wakefulness" }));
  expect(onSelect).toHaveBeenCalledWith("wakefulness");
  await user.click(screen.getByRole("button", { name: "Collapse Effects" }));
  expect(panel).toHaveAttribute("aria-hidden", "true");
});

it("leaves controlled expansion to the caller", async () => {
  const onChange = vi.fn();
  render(
    <IndexCard title="Reports" count={1} icon="lucide:book-open" expanded onExpandedChange={onChange}>
      Report
    </IndexCard>,
  );
  const toggle = screen.getByRole("button", { name: "Collapse Reports" });
  await userEvent.setup().click(toggle);
  expect(onChange).toHaveBeenCalledWith(false);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
});

it("folds from the substance heading, independently of viewing the guide and copying", async () => {
  const user = userEvent.setup();
  const onCopy = vi.fn();
  render(
    <IndexCard
      substance
      hasGuide
      title="Psychedelic"
      icon="lucide:eye"
      count={70}
      contentId="psychedelic-list"
      titleHref="/category/psychedelic"
      onIconClick={onCopy}
    >
      <IndexCardSection substance title="Common" count={8}>
        <IndexCardList>
          <IndexCardListItem label="LSD" href="/lsd" />
        </IndexCardList>
      </IndexCardSection>
    </IndexCard>,
  );

  const heading = screen.getByRole("heading", { name: "Psychedelic", level: 2 });
  expect(heading).toHaveAttribute("id", "psychedelic-list-heading");
  expect(heading).toHaveAttribute("tabindex", "-1");
  const toggle = screen.getByRole("button", { name: "Collapse Psychedelic", expanded: true });
  const indicator = toggle.querySelector("[data-expand-indicator]");
  expect(indicator?.querySelector("svg")).toBeNull();
  expect(indicator?.querySelector(".disclosure-glyph")).toHaveAttribute("data-state", "open");
  expect(toggle).toHaveAccessibleDescription("70 substances");
  expect(toggle).toHaveAttribute("aria-controls", "psychedelic-list");
  const actions = screen.getByRole("button", { name: /Psychedelic.*Class guide/ });
  expect(screen.queryByRole("link", { name: /Class guide/ })).toBeNull();
  const panel = document.getElementById("psychedelic-list");
  expect(screen.getByRole("heading", { name: "Common 8", level: 3 })).toBeVisible();
  await user.click(screen.getByText("Psychedelic"));
  expect(toggle.querySelector("[data-expand-indicator]")).toBe(indicator);
  expect(indicator?.querySelector(".disclosure-glyph")).toHaveAttribute("data-state", "closed");
  expect(toggle).toHaveFocus();
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(panel).toHaveAttribute("inert");
  expect(screen.queryByRole("link", { name: "LSD" })).toBeNull();
  expect(screen.getByText("70")).toBeVisible();
  expect(onCopy).not.toHaveBeenCalled();
  await user.tab({ shift: true });
  expect(actions).toHaveFocus();
  await user.keyboard("{Enter}");
  const guide = screen.getByRole("link", { name: /Class guide.*Psychedelic/ });
  expect(guide).toHaveAttribute("href", "/category/psychedelic");
  const copy = screen.getByRole("button", { name: /Copy list.*Psychedelic/ });
  expect(guide).toHaveFocus();
  await user.tab();
  expect(copy).toHaveFocus();
  await user.keyboard("{Enter}");
  expect(onCopy).toHaveBeenCalledOnce();
  await user.keyboard("{Escape}");
  expect(actions).toHaveFocus();
  expect(panel).toHaveAttribute("inert");
  await user.click(screen.getByText("70"));
  expect(indicator?.querySelector(".disclosure-glyph")).toHaveAttribute("data-state", "open");
  expect(toggle).toHaveFocus();
  expect(panel).not.toHaveAttribute("inert");
  await user.keyboard("{Enter}");
  expect(screen.getByRole("button", { name: "Expand Psychedelic", expanded: false })).toHaveFocus();
});

it.each([1, 3])("keeps a short class of %i open without a toggle", async (count) => {
  render(
    <IndexCard
      substance
      title="Antipsychotic"
      icon="lucide:eye"
      count={count}
      expanded={false}
      titleHref="/category/antipsychotic"
    >
      <IndexCardList>
        <IndexCardListItem label="Example" href="/example" />
      </IndexCardList>
    </IndexCard>,
  );
  expect(screen.queryByRole("button", { name: /Collapse|Expand/ })).toBeNull();
  expect(document.querySelector("[data-expand-indicator]")).toBeNull();
  await userEvent.setup().click(screen.getByRole("button", { name: /Antipsychotic.*Class list/ }));
  expect(screen.getByRole("link", { name: "Example" })).toBeVisible();
  expect(screen.getByRole("link", { name: /Class list.*Antipsychotic/ })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Antipsychotic" })).toHaveAccessibleDescription(
    count === 1 ? "1 substance" : "3 substances",
  );
});

it("announces copy success and failure without moving focus in the class menu", async () => {
  const onCopy = vi.fn();
  const card = (copyState: "idle" | "copied" | "error") => (
    <IndexCard
      substance
      titleHref="/category/example"
      title="Common"
      count={4}
      icon="lucide:eye"
      onIconClick={onCopy}
      copyState={copyState}
    >
      List
    </IndexCard>
  );
  const { rerender } = render(card("idle"));
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: /Common.*Class list/ }));
  const copy = screen.getByRole("button", { name: /Copy list.*Common/ });
  await user.click(copy);
  expect(onCopy).toHaveBeenCalledOnce();
  rerender(card("copied"));
  expect(screen.getByRole("status")).toHaveTextContent("Copied");
  rerender(card("error"));
  expect(screen.getByRole("status")).toHaveTextContent("Copy failed");
  expect(copy).toHaveFocus();
  expect(screen.getByRole("button", { name: "Collapse Common", expanded: true })).toBeVisible();
});
