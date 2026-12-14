import { expect, it, vi } from "vitest";
import { getSubstancesLayoutRouteOutcome } from "./publicRouteOutcomes";

vi.mock("@server/data/publicData", () => ({
  getPublicCategoryLayout: async () => ({ version: 1, categories: [] }),
  getPublicSubstances: async () => [
    { title: "Listed", slug: "listed", priority: "normal", indexCategories: [], summary: "Extra data" },
    { title: "Unlisted", slug: "unlisted", priority: "low", indexCategories: [] },
    { title: "Hidden", slug: "hidden", priority: "high", indexCategories: ["Hidden"] },
    { title: "Obscure", slug: "obscure", priority: "normal", indexCategories: ["Obscure"] },
  ],
}));

it("only forwards compact, publicly listed entries to the Substance Index", async () => {
  expect(await getSubstancesLayoutRouteOutcome()).toMatchObject({
    state: "found",
    substances: [{ slug: "listed", name: "Listed", priority: "normal" }],
  });
});
