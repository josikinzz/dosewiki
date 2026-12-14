// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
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
  expect(effectLinks).toHaveLength(4);
  expect(screen.getByRole("link", { name: /Smell & Taste — Taste \(Gustatory Effects\)/ })).toHaveAttribute(
    "href",
    expect.stringMatching(/smell-and-taste-effects#taste$/),
  );

  await user.click(screen.getByRole("button", { name: "Collapse Visual Effects category" }));
  await user.click(screen.getByRole("tab", { name: /Sensory/ }));
  expect(screen.getByRole("button", { name: /Taste \(Gustatory Effects\) · Category page/ })).toBeVisible();
  await user.click(screen.getByRole("tab", { name: /All Effects/ }));
  expect(screen.getByRole("button", { name: "Expand Visual Effects category" })).toHaveAttribute("aria-expanded", "false");

  await user.click(screen.getByRole("tab", { name: /More Info/ }));
  const tab = screen.getByRole("tab", { name: /More Info/ });
  const panel = screen.getByRole("tabpanel");
  expect(tab).toHaveAttribute("aria-controls", panel.id);
  expect(panel).toHaveAttribute("aria-labelledby", tab.id);
  expect(panel).toHaveTextContent("catalogue of 4 subjective effects");
});
