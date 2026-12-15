// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { EffectListPanel } from "./EffectListPanel";

it("links scoped section titles and nested rows, while respecting authored targets and exclusions", async () => {
  const user = userEvent.setup();
  render(
    <EffectListPanel
      title="Cognitive"
      sections={[
        {
          title: "Amplifications",
          rows: [{
            label: "Analysis enhancement",
            href: "/effects/analysis-enhancement",
            children: [{ label: "Creativity enhancement", href: "/effects/creativity-enhancement" }],
          }],
        },
        {
          title: "Suppressions",
          titleHref: "/categories/visual",
          rows: [
            { label: "Pattern recognition suppression", href: "/effects/pattern-recognition-suppression" },
            { label: "Pattern recognition enhancement", href: "/effects/pattern-recognition-enhancement" },
            { label: "Psychedelic therapy", href: "/effects/psychedelic-therapy" },
          ],
        },
        {
          title: "Taste",
          titleHref: "/categories/gustatory-effects",
          rows: [{ label: "Gustatory enhancement", href: "/effects/gustatory-enhancement" }],
        },
      ]}
    />,
  );
  expect(screen.getByRole("link", { name: "Cognitive" })).toHaveAttribute("href", "/effects/category/cognitive-effects");
  expect(screen.getByRole("link", { name: "Cognitive — Amplifications" })).toHaveAttribute(
    "href", "/effects/category/cognitive-amplifications",
  );
  expect(screen.getByRole("link", { name: "Cognitive — Suppressions" })).toHaveAttribute(
    "href", "/effects/category/visual-effects",
  );
  expect(screen.getByRole("link", { name: "Cognitive — Taste" })).toHaveAttribute(
    "href", "/effects/category/smell-and-taste-effects#taste",
  );
  expect(screen.getByRole("link", { name: "Creativity enhancement" })).toHaveAttribute(
    "href", "/effects/creativity-enhancement",
  );
  expect(screen.getByRole("link", { name: "Pattern recognition suppression" })).toHaveAttribute(
    "href", "/effects/visual-agnosia",
  );
  expect(screen.getByRole("link", { name: "Pattern recognition enhancement" })).toHaveAttribute(
    "href", "/effects/increased-pareidolia",
  );
  expect(screen.queryByRole("link", { name: "Psychedelic therapy" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Cognitive · Category page · Copy list" }));
  await user.click(screen.getByRole("button", { name: "Copy list · Cognitive" }));
  expect(await navigator.clipboard.readText()).toContain("#### Amplifications\n- Analysis enhancement\n- Creativity enhancement");
});

it("does not turn decorative fallback icons into links", () => {
  render(
    <EffectListPanel
      title="Other"
      sourceIcon="eye.svg"
      sections={[{
        title: "Retired heading",
        titleHref: "/categories/unknown",
        rows: [{ href: "/effects/stimulation", label: "Stimulation" }],
      }]}
    />,
  );
  expect(screen.queryByRole("link", { name: "Other" })).toBeNull();
  expect(screen.queryByRole("link", { name: /Retired heading/ })).toBeNull();
});
