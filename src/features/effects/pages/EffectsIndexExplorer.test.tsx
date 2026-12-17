// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { EffectsIndexExplorer } from "./EffectsIndexExplorer";
import { selectIndexEffects } from "./effectsIndexConfig";
import { buildEffectIndexMembership } from "./effectsIndexMembership";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSelectedLayoutSegments: () => [],
}));

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("min-width"),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

const EFFECTS = [
  { slug: "colour-enhancement", name: "Colour enhancement", tags: ["visual", "amplification"] },
  { slug: "increased-pareidolia", name: "Increased pareidolia", tags: ["visual", "amplification"] },
  { slug: "visual-acuity-enhancement", name: "Visual acuity enhancement", tags: ["visual", "amplification"] },
  { slug: "double-vision", name: "Double vision", tags: ["visual", "suppression"] },
  { slug: "auditory-distortion", name: "Auditory distortion", tags: ["auditory"] },
  { slug: "taste-enhancement", name: "Taste enhancement", tags: ["gustatory"] },
  { slug: "identity-alteration", name: "Identity alteration", tags: [] },
  { slug: "geometry-video-script", name: "Geometry Video Script", tags: [] },
];

it("browses every counted effect, remembers closed cards per view and labels the active panel", async () => {
  const user = userEvent.setup();
  const { effects: eligible } = selectIndexEffects(EFFECTS);
  render(
    <EffectsIndexExplorer
      effects={eligible.map(({ slug, name }) => ({ slug, name }))}
      membership={buildEffectIndexMembership(eligible)}
      effectHrefPrefix="/effects/"
      initialView="all"
    />,
  );

  expect(screen.getByRole("link", { name: "Identity alteration" })).toHaveAttribute("href", "/effects/identity-alteration");
  expect(screen.queryByText("Geometry Video Script")).toBeNull();
  const effectLinks = screen
    .getAllByRole("link")
    .filter((link) => /^\/effects\/(?!category\/)/.test(link.getAttribute("href") ?? ""));
  expect(effectLinks).toHaveLength(7);
  expect(screen.getByRole("link", { name: "Visual" })).toHaveAttribute("href", "/effects/category/visual-effects");
  expect(screen.getByRole("link", { name: "Visual — Amplifications" })).toHaveAttribute(
    "href", "/effects/category/visual-amplifications",
  );
  expect(screen.queryByRole("link", { name: "Other effects" })).toBeNull();
  expect(screen.getByRole("link", { name: /Smell & Taste — Taste \(Gustatory Effects\)/ })).toHaveAttribute(
    "href",
    expect.stringMatching(/smell-and-taste-effects#taste$/),
  );

  await user.click(screen.getByRole("button", { name: "Collapse Visual Effects category" }));
  await user.click(screen.getByRole("tab", { name: /Sensory/ }));
  const taste = "Taste (Gustatory Effects)";
  expect(screen.getByRole("link", { name: taste })).toHaveAttribute(
    "href", "/effects/category/smell-and-taste-effects#taste",
  );
  expect(screen.queryByRole("button", { name: `Collapse ${taste} category` })).toBeNull();
  await user.click(screen.getByRole("button", { name: `${taste} · Category page · Copy list` }));
  await user.click(screen.getByRole("button", { name: `Copy list · ${taste}` }));
  expect(await navigator.clipboard.readText()).toContain("- Taste enhancement");
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("tab", { name: /All Effects/ }));
  expect(screen.getByRole("button", { name: "Expand Visual Effects category" })).toHaveAttribute("aria-expanded", "false");

  await user.click(screen.getByRole("tab", { name: /More Info/ }));
  const tab = screen.getByRole("tab", { name: /More Info/ });
  const panel = screen.getByRole("tabpanel");
  expect(tab).toHaveAttribute("aria-controls", panel.id);
  expect(panel).toHaveAttribute("aria-labelledby", tab.id);
  expect(panel).toHaveTextContent("catalogue of 7 subjective effects");
});

it("links library classes to their class pages while keeping guide titles linked to articles", () => {
  render(
    <EffectsIndexExplorer
      effects={[]}
      membership={buildEffectIndexMembership([])}
      initialView="library"
    />,
  );
  const links = screen.getAllByRole("link", { name: "Psychedelics" });
  expect(links).toHaveLength(2);
  for (const link of links) expect(link).toHaveAttribute("href", "/category/psychedelic");
  expect(screen.getByRole("link", { name: /^DMT / })).toHaveAttribute("href", "/articles/dmt");
});

it("keeps panel columns stable when a second column fits only without the desktop gutters", () => {
  const effects = [
    { slug: "double-vision", name: "Double vision", tags: ["visual", "suppression"] },
    { slug: "analysis-enhancement", name: "Analysis enhancement", tags: ["cognitive", "amplification"] },
  ];
  const { container } = render(
    <>
      <style>{'.px-4, [class~="sm:px-4"] { padding-left: 16px; padding-right: 16px; }'}</style>
      <EffectsIndexExplorer effects={effects} membership={buildEffectIndexMembership(effects)} />
    </>,
  );
  const grid = container.querySelector<HTMLElement>('[style*="--index-panel-columns"]')!;
  const bounds = vi.spyOn(grid, "getBoundingClientRect");
  const resize = (width: number) => {
    bounds.mockReturnValue(new DOMRect(0, 0, width, 800));
    fireEvent(window, new Event("resize"));
    return grid.style.getPropertyValue("--index-panel-columns");
  };
  expect(resize(800)).toBe("2");
  expect(resize(675)).toBe("1");
  expect(resize(675)).toBe("1");
  expect(resize(340)).toBe("1");
  expect(screen.getByRole("link", { name: "Analysis enhancement" })).toHaveAttribute("href", "/effects/analysis-enhancement");
});
