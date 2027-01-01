// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { iconHref } from "@/utils/josieIcons";
import { CategoryIntro } from "./CategoryIntro";
import { DosagesPage } from "./DosagesPage";

vi.mock("@/features/dev/tools/index-layout/IndexCategory.editor", () => ({ default: () => null }));
vi.mock("@/features/dev/tools/index-layout/IndexItem.editor", () => ({ default: () => null }));
vi.mock("@/i18n/server", () => ({ t: (key: string) => key, getRequestLocale: () => "en" }));

const groups = [
  { key: "psychedelic", label: "Psychedelic", iconKey: "psychedelic", drugs: [], sections: [
    { key: "tryptamine", label: "Tryptamine", drugs: ["one", "two", "private"] },
    { key: "common", label: "Common", drugs: ["one", "two", "three", "four"] },
    { key: "lysergamide", label: "Lysergamide", drugs: ["three", "four"] },
    { key: "other", label: "Other psychedelics", drugs: ["three", "five", "absent"] },
  ] },
  { key: "opioid", label: "Opioid", iconKey: "opioid", drugs: ["one"], sections: [] },
];
const substances = ["one", "two", "three", "four", "five", "private"].map((slug) =>
  ({ slug, name: slug, priority: slug === "private" ? "low" : "normal" }),
);

afterEach(() => {
  sessionStorage.clear();
  history.replaceState(null, "", "/");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Substance Index", () => {
  it("connects every tab to its panel and preserves families, totals and folds on return", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    history.replaceState(null, "", "/substances");
    render(<DosagesPage layout={{ version: 1, categories: groups }} substances={substances} />);
    for (const tab of screen.getAllByRole("tab")) {
      const panel = document.getElementById(tab.getAttribute("aria-controls")!);
      expect(panel).toHaveAttribute("aria-labelledby", tab.id);
    }
    const all = screen.getByRole("tab", { name: "All" });
    expect(all).toHaveAttribute("title", "5 substances");
    expect(screen.queryByRole("link", { name: "private" })).toBeNull();
    expect(screen.getByRole("link", { name: "Psychedelics" })).toHaveAttribute("href", "/category/psychedelic");
    expect(screen.getByRole("link", { name: "Psychedelics — Common" })).toHaveAttribute("href", "/category/psychedelic#common-list-heading");
    expect(screen.getByRole("link", { name: "Psychedelics — Tryptamines" })).toHaveAttribute("href", "/chemical-classes/tryptamine");
    await user.click(screen.getByRole("button", { name: /Collapse Psychedelics/ }));
    await user.click(screen.getByRole("tab", { name: "Psychedelics" }));
    expect(location.pathname).toBe("/substances/group/psychedelic");
    const panel = screen.getByRole("tabpanel", { name: "Psychedelics" });
    expect(within(panel).getAllByRole("heading").slice(1).map((node) => node.querySelector("[id$=-title]")?.textContent))
      .toEqual(["Common", "Tryptamines", "Lysergamides", "Other psychedelics"]);
    expect(within(panel).getByRole("link", { name: "Tryptamines" })).toHaveAttribute("href", "/chemical-classes/tryptamine");
    expect(within(panel).getByRole("link", { name: "Common" })).toHaveAttribute("href", "/category/psychedelic#common-list-heading");
    expect(within(panel).getAllByRole("link", { name: "three" })).toHaveLength(2);
    expect(within(panel).getByRole("link", { name: "five" })).toBeVisible();
    history.back();
    await waitFor(() => expect(all).toHaveAttribute("aria-selected", "true"));
    expect(screen.getByRole("button", { name: /Expand Psychedelics/ })).toBeVisible();
  });

  it("keeps the class tabs visible without collapsing on mobile or direct class routes", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    history.replaceState(null, "", "/substances/group/psychedelic");
    const { container } = render(
      <DosagesPage layout={{ version: 1, categories: groups }} substances={substances} initialView="psychedelic" />,
    );

    const tabsRoot = container.querySelector(".substance-index");
    expect(tabsRoot).not.toBeNull();
    expect(tabsRoot).not.toHaveAttribute("data-picker-open");
    expect(screen.queryByRole("button", { name: /Change class/ })).toBeNull();
    expect(screen.getByRole("tablist", { name: "Filter substances by class" })).toBeVisible();

    await user.click(screen.getByRole("tab", { name: "Opioids" }));
    expect(location.pathname).toBe("/substances/group/opioid");
    expect(screen.getByRole("tab", { name: "Opioids" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tablist", { name: "Filter substances by class" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Change class/ })).toBeNull();

    history.back();
    await waitFor(() => expect(screen.getByRole("tab", { name: "Psychedelics" })).toHaveAttribute("aria-selected", "true"));
    expect(screen.getByRole("tablist", { name: "Filter substances by class" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Change class/ })).toBeNull();
  });

  it("renders chemical class icons on single-class panels and the class icon on the rest", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    history.replaceState(null, "", "/substances/group/psychedelic");
    render(
      <DosagesPage layout={{ version: 1, categories: groups }} substances={substances} initialView="psychedelic" />,
    );

    const panel = screen.getByRole("tabpanel", { name: "Psychedelics" });
    const cardIcons = new Map(
      Array.from(panel.querySelectorAll("section.index-card")).map((card) => [
        card.querySelector("[id$=-title]")?.textContent ?? "",
        card.querySelector("header svg.theme-index-card-icon-glyph use")?.getAttribute("href") ?? null,
      ]),
    );

    expect(cardIcons.get("Common")).toBe(iconHref("class:psychedelic"));
    expect(cardIcons.get("Tryptamines")).toBe(iconHref("chemical-class:tryptamine"));
    expect(cardIcons.get("Lysergamides")).toBe(iconHref("chemical-class:lysergamide"));
    expect(cardIcons.get("Other psychedelics")).toBe(iconHref("class:psychedelic"));

    await user.click(screen.getByRole("tab", { name: "Opioids" }));
    const opioidPanel = screen.getByRole("tabpanel", { name: "Opioids" });
    const opioidIcon = opioidPanel.querySelector("section.index-card header svg.theme-index-card-icon-glyph use");
    expect(opioidIcon).toHaveAttribute("href", iconHref("class:opioid"));
  });

  it("keeps warnings outside collapsed explanations, including warning-only introductions", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <CategoryIntro activeTab="psychedelic" compact content={{ definition: "**First** sentence. Second sentence.", warning: "Always visible." }} />,
    );
    expect(screen.getByText("First").tagName).toBe("STRONG");
    expect(screen.getByText("Second sentence.")).not.toBeVisible();
    expect(screen.getByRole("note")).toBeVisible();
    const button = screen.getByRole("button", { name: "More about this class" });
    await user.click(button);
    expect(screen.getByText("Second sentence.")).toBeVisible();
    expect(button).toHaveFocus();
    rerender(<CategoryIntro activeTab="opioid" compact content={{ warning: "Still visible." }} />);
    expect(screen.getByRole("note")).toHaveTextContent("Still visible.");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
