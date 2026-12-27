// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";

function MenuHarness({ modal }: { modal?: boolean }) {
  const onSelect = vi.fn();
  return (
    <div>
      <button type="button">Outside</button>
      <DropdownMenu modal={modal}>
        <DropdownMenuTrigger asChild>
          <button type="button">Options</button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={onSelect}>First action</DropdownMenuItem>
          <DropdownMenuItem onSelect={onSelect}>Second action</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

describe("DropdownMenu", () => {
  it("defaults to modal={false} without locking body pointer-events, preserving keyboard and outside dismiss", async () => {
    const user = userEvent.setup();
    render(<MenuHarness />);

    const trigger = screen.getByRole("button", { name: "Options" });
    await user.click(trigger);

    expect(await screen.findByRole("menu")).toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(document.body.style.pointerEvents).not.toBe("none");
    expect(document.body.hasAttribute("data-scroll-locked")).toBe(false);

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    await user.click(trigger);
    expect(await screen.findByRole("menu")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Outside" }));
    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
  });

  it("honors an explicit modal={true} override", async () => {
    const user = userEvent.setup();
    render(<MenuHarness modal={true} />);

    await user.click(screen.getByRole("button", { name: "Options" }));
    expect(await screen.findByRole("menu")).toBeInTheDocument();
    expect(document.body.style.pointerEvents).toBe("none");

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
    expect(document.body.style.pointerEvents).not.toBe("none");
  });
});
