// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { StructurePanels } from "./StructurePanels";

it("links the class and visible substances and offers a return only after revealing a long list", async () => {
  const user = userEvent.setup();
  const drugs = Array.from({ length: 20 }, (_, i) => ({ name: `Name ${i}`, slug: `slug-${i}` }));
  render(
    <StructurePanels
      panels={[{
        key: "psychedelic", name: "Psychedelic", icon: "class:psychedelic",
        titleHref: "/category/psychedelic", drugs, total: drugs.length,
      }]}
      molecules={[{ ...drugs[0]!, url: "/structure.svg" }]}
    />,
  );
  expect(screen.getByRole("link", { name: "Psychedelics" })).toHaveAttribute("href", "/category/psychedelic");
  expect(screen.getByRole("link", { name: /^Name 0/ })).toHaveAttribute("href", "/slug-0");
  expect(screen.getAllByAltText("Name 0 molecule structure").length).toBeGreaterThan(0);
  expect(screen.getAllByRole("listitem")).toHaveLength(8);
  expect(screen.queryByRole("button", { name: "Back to Psychedelics" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Show all 20" }));
  expect(screen.getByRole("link", { name: "Name 19" })).toHaveAttribute("href", "/slug-19");
  expect(screen.getByRole("button", { name: "Back to Psychedelics" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Show fewer" }));
  await user.click(screen.getByRole("button", { name: "Collapse Psychedelics" }));
  expect(screen.queryByRole("list")).toBeNull();
  expect(screen.getByRole("link", { name: "Psychedelics" })).toBeVisible();
});
