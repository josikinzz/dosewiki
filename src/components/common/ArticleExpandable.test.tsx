// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ExpandableList } from "./ArticleExpandable";

describe("ExpandableList", () => {
  it("keeps the count control between slices and continues numbering in the second list", async () => {
    const user = userEvent.setup();
    render(
      <ExpandableList
        ariaLabelBase="reports"
        items={["one", "two", "three", "four"]}
        collapsedCount={2}
        renderItem={(item, index) => <a href={`#${index}`}>{item}</a>}
      />,
    );
    const toggle = screen.getByRole("button", { name: "reports, 2 more" });
    const preview = screen.getByRole("list");
    const panel = document.getElementById(
      toggle.getAttribute("aria-controls")!,
    )!;
    expect(within(preview).getAllByRole("listitem")).toHaveLength(2);
    expect(panel).not.toBeVisible();
    toggle.focus();
    await user.keyboard("{Enter}");
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveTextContent("−2");
    expect(panel).toBeVisible();
    expect(within(panel).getByRole("list")).toHaveAttribute("start", "3");
    await user.tab();
    const firstNew = screen.getByRole("link", { name: "three" });
    expect(firstNew).toHaveFocus();
    expect(firstNew).toHaveAttribute("href", "#2");
    await user.tab({ shift: true });
    await user.keyboard(" ");
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveTextContent("+2");
    expect(panel).not.toBeVisible();
    expect(preview).toBeVisible();
  });

  it("renders each custom slice once and skips the toggle if all items fit", async () => {
    const user = userEvent.setup();
    const view = (count: number) => (
      <ExpandableList
        ariaLabelBase="results"
        items={["a", "b", "c"]}
        collapsedCount={count}
      >
        {({ items, startIndex }) => (
          <p>
            {startIndex}: {items.join(", ")}
          </p>
        )}
      </ExpandableList>
    );
    const { rerender } = render(view(1));
    await user.click(screen.getByRole("button"));
    expect(screen.getByText("0: a, b")).toBeVisible();
    expect(screen.getByText("2: c")).toBeVisible();
    rerender(view(0));
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("0: a, b, c")).toBeVisible();
  });
});
