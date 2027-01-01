// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { LiveSearchQueryContext } from "@/components/common/LiveSearchQuery";
import { LiveSearchResultsPage } from "./LiveSearchResultsPage";

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useSelectedLayoutSegments: () => ["search"],
  useRouter: () => ({ push() {}, prefetch() {} }),
}));

afterEach(() => vi.unstubAllGlobals());

const page = (query: string) => (
  <LiveSearchQueryContext.Provider value={query}>
    <LiveSearchResultsPage initialQuery="start" />
  </LiveSearchQueryContext.Provider>
);

it("reports a failed search instead of claiming no matches, and recovers on retry", async () => {
  let searches = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (!url.startsWith("/api/search-suggestions") || ++searches === 1) throw new Error("offline");
    return Response.json({ results: [{ id: "substance:ketamine", type: "substance", label: "Ketamine", slug: "ketamine" }] });
  }));
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  const { rerender } = render(page("start"));
  rerender(page("ketamine"));

  const retry = await screen.findByRole("button", { name: "Try again" });
  expect(screen.queryByText(/No matches/)).toBeNull();
  await userEvent.click(retry);
  expect(await screen.findByRole("link", { name: /Ketamine/ })).toHaveAttribute("href", "/ketamine");
});
