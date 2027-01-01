// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DosageCategoryGroup } from "@/data/builders/library";
import { CategoryGrid } from "./CategoryGrid";
import { balanceSubstanceColumns } from "./substanceGridLayout";

vi.mock("@/features/dev/tools/index-layout/IndexCategory.editor", () => ({ default: () => null }));
vi.mock("@/features/dev/tools/index-layout/IndexItem.editor", () => ({ default: () => null }));

function group(name: string, total: number): DosageCategoryGroup {
  const key = name.toLowerCase();
  return {
    key,
    name,
    icon: "lucide:book-open",
    total,
    drugs: Array.from({ length: total }, (_, i) => ({ slug: `${key}-${i}`, name: `${name} ${i}` })),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  history.replaceState(null, "", "/");
});

describe("substance category grid", () => {
  it("isolates long families without disrupting editorial order or leaving empty columns", () => {
    const families = [6, 28, 5, 4, 8, 5].map((count, i) => group(String(i), count));
    expect(balanceSubstanceColumns([], 4).size).toBe(0);
    for (const count of [1, 2, 3, 4, 5, 6, 13]) {
      const columns = [...balanceSubstanceColumns(families, count).values()];
      expect(columns).toHaveLength(Math.min(families.length, count));
      expect(columns.every((column) => column.length > 0)).toBe(true);
      expect(columns.flat()).toEqual(families);
    }
    expect(balanceSubstanceColumns(families, 4).get(1)).toEqual([families[1]]);
  });

  it("preserves independent folds per view even when a class appears in two views", async () => {
    const user = userEvent.setup();
    const groups = [group("Psychedelic", 5), group("Deliriant", 4)];
    const grid = (view: string) => <CategoryGrid substanceView={view} groups={groups} drugHrefPrefix="/" />;
    const { rerender, unmount } = render(grid("all"));
    await user.click(screen.getByRole("button", { name: "Collapse Psychedelics category" }));
    await user.click(screen.getByRole("button", { name: "Collapse Deliriants category" }));
    expect(screen.queryByRole("link", { name: "Psychedelic 0" })).toBeNull();
    rerender(grid("super:hallucinogens"));
    expect(screen.getByRole("link", { name: "Psychedelic 0" })).toBeVisible();
    unmount();
    render(grid("all"));
    expect(screen.getAllByRole("button", { name: /Expand .* category/ })).toHaveLength(2);
  });

  it("reveals a linked section while leaving other folds and stored settings alone", () => {
    const storageKey = "dosewiki:index-folds:class:psychedelic";
    const stored = JSON.stringify({ common: false, tryptamine: false });
    sessionStorage.setItem(storageKey, stored);
    history.replaceState(null, "", "/category/psychedelic#common-list-heading");
    render(<CategoryGrid substanceView="class:psychedelic" groups={[group("Common", 5), group("Tryptamine", 6)]} drugHrefPrefix="/" />);
    expect(screen.getByRole("link", { name: "Common 0" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Tryptamine 0" })).toBeNull();
    expect(sessionStorage.getItem(storageKey)).toBe(stored);
  });

  it("keeps the fold action available if session storage is unavailable", async () => {
    const user = userEvent.setup();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("Unavailable"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Unavailable"); });
    render(<CategoryGrid substanceView="all" groups={[group("Stimulant", 4)]} />);
    await user.click(screen.getByRole("button", { name: "Collapse Stimulants category" }));
    expect(screen.getByRole("button", { name: "Expand Stimulants category" })).toHaveFocus();
  });

  it("marks class guide and class list destinations independently of the fold action", async () => {
    const user = userEvent.setup();
    render(
      <CategoryGrid
        substanceView="all"
        categoryHrefPrefix="/category/"
        groups={[group("Psychedelic", 5), group("Deliriant", 2)]}
        guideKeys={["psychedelic"]}
      />,
    );
    await user.click(screen.getByRole("button", { name: /Psychedelic.*Class guide/ }));
    expect(screen.getByRole("link", { name: /Class guide.*Psychedelic/ })).toHaveAttribute("href", "/category/psychedelic");
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: /Deliriant.*Class list/ }));
    expect(screen.getByRole("link", { name: /Class list.*Deliriant/ })).toHaveAttribute("href", "/category/deliriant");
    expect(screen.queryByRole("button", { name: /Collapse Deliriants/ })).toBeNull();
  });

  it("reports both successful and rejected clipboard writes while retaining focus", async () => {
    const user = userEvent.setup();
    const clipboard = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValueOnce().mockRejectedValueOnce(new Error("Blocked"));
    render(<CategoryGrid substanceView="all" categoryHrefPrefix="/category/" groups={[group("Common", 2)]} />);
    await user.click(screen.getByRole("button", { name: /Common.*Class list/ }));
    const button = screen.getByRole("button", { name: /Copy list.*Common/ });
    await user.click(button);
    expect(clipboard).toHaveBeenCalledWith("### Common\n\n- Common 0\n- Common 1");
    expect(screen.getByRole("status")).toHaveTextContent("Copied");
    await user.click(button);
    expect(screen.getByRole("status")).toHaveTextContent("Copy failed");
    expect(button).toHaveFocus();
  });

  it("returns to the correct heading after a long list and skips short lists", async () => {
    const user = userEvent.setup();
    render(<CategoryGrid substanceView="all" groups={[group("Opioid", 23), group("Deliriant", 6)]} />);
    const heading = screen.getByRole("heading", { name: "Opioids" });
    heading.scrollIntoView = vi.fn();
    expect(screen.queryByRole("button", { name: "Back to Deliriants" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Back to Opioids" }));
    expect(heading).toHaveFocus();
    expect(heading.scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: "start" }));
  });
});
