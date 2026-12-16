// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { IndexCard, IndexCardList, IndexCardListItem, IndexCardSection } from "./IndexCard";

afterEach(() => { vi.restoreAllMocks(); });

it("separates the title action from disclosure and keeps closed rows out of keyboard navigation", async () => {
  const user = userEvent.setup();
  const onTitle = vi.fn();
  const onSelect = vi.fn();
  render(
    <IndexCard
      title="Effects" count={4} icon="lucide:eye"
      onTitleClick={onTitle} contentId="effect-list" defaultExpanded={false}
    >
      <IndexCardList>
        <IndexCardListItem label="Wakefulness" slug="wakefulness" onSelect={onSelect} />
        <IndexCardListItem label="Static row" />
      </IndexCardList>
    </IndexCard>,
  );
  const toggle = screen.getByRole("button", { name: "Expand Effects" });
  expect(toggle).toHaveAttribute("aria-controls", "effect-list");
  const panel = document.getElementById("effect-list");
  await user.click(screen.getByRole("button", { name: "Effects" }));
  expect(onTitle).toHaveBeenCalledOnce();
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

it("links both headings directly and scopes repeated section names to their parent", async () => {
  const user = userEvent.setup();
  render(
    <IndexCard
      title="Physical" count={12} icon="lucide:frown"
      contentId="bodily-list" titleHref="/effects/category/physical-effects"
      copySections={[{ title: "Amplifications", items: ["Stimulation"] }]}
    >
      <IndexCardSection title="Amplifications" parentTitle="Physical" count={3} titleHref="/effects/category/physical-amplifications">
        <IndexCardList>
          <IndexCardListItem label="Stimulation" href="/effects/stimulation" />
        </IndexCardList>
      </IndexCardSection>
    </IndexCard>,
  );
  const toggle = screen.getByRole("button", { name: "Collapse Physical", expanded: true });
  expect(toggle).toHaveAccessibleDescription("12 items");
  expect(screen.getByRole("link", { name: "Physical" })).toHaveAttribute("href", "/effects/category/physical-effects");
  const section = screen.getByRole("link", { name: "Physical — Amplifications" });
  expect(section).toHaveAttribute("href", "/effects/category/physical-amplifications");
  expect(section.closest("h3")).toHaveAccessibleName("Physical — Amplifications 3");
  expect(document.querySelector("button a, a button, a a")).toBeNull();
  await user.click(screen.getByText("12"));
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("link", { name: "Stimulation" })).toBeNull();
  expect(screen.getByRole("link", { name: "Physical" })).toBeVisible();
  await user.click(toggle.querySelector("[data-expand-indicator]")!);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
});

it("leaves controlled expansion to the caller", async () => {
  const onChange = vi.fn();
  render(
    <IndexCard title="Reports" count={4} icon="lucide:book-open" expanded onExpandedChange={onChange}>
      Report
    </IndexCard>,
  );
  const toggle = screen.getByRole("button", { name: "Collapse Reports" });
  await userEvent.setup().click(toggle);
  expect(onChange).toHaveBeenCalledWith(false);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
});

it("keeps copy, the guide and keyboard disclosure accessible even while folded", async () => {
  const user = userEvent.setup();
  render(
    <IndexCard
      title="Psychedelic" icon="class:psychedelic" count={70} countLabel="70 substances"
      contentId="psychedelic-list" titleHref="/category/psychedelic" titleLinkLabel="Class guide"
      copySections={[{ title: "Common", items: ["LSD"] }]}
    >
      <IndexCardSection title="Common" count={8}>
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
  expect(indicator?.querySelector(".disclosure-glyph")).toHaveAttribute("data-state", "open");
  expect(toggle).toHaveAccessibleDescription("70 substances");
  expect(toggle).toHaveAttribute("aria-controls", "psychedelic-list");
  const actions = screen.getByRole("button", { name: /Psychedelic.*Class guide/ });
  const title = screen.getByRole("link", { name: "Psychedelic" });
  expect(title).toHaveAttribute("href", "/category/psychedelic");
  const panel = document.getElementById("psychedelic-list");
  expect(screen.getByRole("heading", { name: "Common 8", level: 3 })).toBeVisible();
  await user.click(screen.getByText("70"));
  expect(indicator?.querySelector(".disclosure-glyph")).toHaveAttribute("data-state", "closed");
  expect(toggle).toHaveFocus();
  expect(panel).toHaveAttribute("inert");
  expect(screen.queryByRole("link", { name: "LSD" })).toBeNull();
  await user.tab({ shift: true });
  expect(title).toHaveFocus();
  await user.tab({ shift: true });
  expect(actions).toHaveFocus();
  await user.keyboard("{Enter}");
  const guide = screen.getByRole("link", { name: /Class guide.*Psychedelic/ });
  expect(guide).toHaveAttribute("href", "/category/psychedelic");
  expect(guide).toHaveFocus();
  await user.tab();
  expect(screen.getByRole("button", { name: /Copy list.*Psychedelic/ })).toHaveFocus();
  await user.keyboard("{Enter}");
  expect(await navigator.clipboard.readText()).toBe("### Psychedelic\n\n#### Common\n- LSD");
  await user.keyboard("{Escape}");
  expect(actions).toHaveFocus();
  expect(panel).toHaveAttribute("inert");
  await user.click(screen.getByText("70"));
  expect(indicator?.querySelector(".disclosure-glyph")).toHaveAttribute("data-state", "open");
  expect(toggle).toHaveFocus();
  expect(panel).not.toHaveAttribute("inert");
});

it.each([1, 3])("keeps %i items open and the title linked with no icon or toggle", (count) => {
  render(
    <IndexCard title="Antipsychotic" icon="lucide:eye" count={count} expanded={false}
      titleHref="/category/antipsychotic" hideIcon>
      <IndexCardList>
        <IndexCardListItem label="Example" href="/example" />
      </IndexCardList>
    </IndexCard>,
  );
  expect(screen.queryByRole("button")).toBeNull();
  expect(document.querySelector("[data-expand-indicator]")).toBeNull();
  expect(screen.getByRole("link", { name: "Example" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Antipsychotic" })).toHaveAttribute("href", "/category/antipsychotic");
  expect(screen.getByRole("heading", { name: "Antipsychotic" })).toHaveAccessibleDescription(
    count === 1 ? "1 item" : "3 items",
  );
});

it("announces failures in a copy-only menu without moving focus", async () => {
  const user = userEvent.setup();
  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(new Error("Blocked"));
  render(
    <IndexCard title="Other" count={4} icon="lucide:eye" copySections={[{ items: ["One"] }]}>
      List
    </IndexCard>,
  );
  await user.click(screen.getByRole("button", { name: "Other · Copy list" }));
  const copy = screen.getByRole("button", { name: "Copy list · Other" });
  expect(copy).toHaveFocus();
  await user.click(copy);
  expect(screen.getByRole("status")).toHaveTextContent("Copy failed");
  expect(copy).toHaveFocus();
  expect(screen.getByRole("button", { name: "Collapse Other", expanded: true })).toBeVisible();
});
