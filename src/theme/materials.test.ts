import { parse } from "postcss";
import { describe, expect, it } from "vitest";
import { contrastRatio, GRID, parseColor, read } from "@/test/fixtures/accentAppearanceGrid";
import { WIKI_STYLESHEET_SOURCE_PATH } from "./wikiPalette";

const hardInsetEdge = /\binset\s+0(?:px)?\s+-?1px\s+0(?:px)?(?=[\s,;]|$)/;

it("keeps component styles from adding a hard highlight over the theme border", () => {
  for (const file of [
    "src/styles/utilities-theme.css",
    "src/styles/theme-status.css",
    "src/styles/fun-flat-glow.css",
    "src/styles/pro-theme.css",
    WIKI_STYLESHEET_SOURCE_PATH,
    "src/features/dev/dev-tools.css",
  ]) {
    expect(read(file).match(hardInsetEdge)?.[0], file).toBeUndefined();
  }
});

it("leaves the current page underline to the shared header label", () => {
  const marks: string[] = [];
  for (const file of [
    "src/styles/utilities-theme.css",
    "src/styles/pro-theme.css",
    WIKI_STYLESHEET_SOURCE_PATH,
  ]) {
    parse(read(file)).walkRules(/\.theme-header-nav-link\[(?:aria-current|data-active)=/, (rule) => {
      rule.walkDecls(/^(?:border-(?:bottom|block-end)(?:-width)?|text-decoration(?:-line)?)$/, (decl) => {
        if (!/^(?:none|0(?:px)?)$/.test(decl.value)) {
          marks.push(`${rule.selector} → ${decl.value}`);
        }
      });
    });
  }
  expect(marks).toEqual([
    '.theme-header-nav-link[aria-current="page"]:not(.theme-mobile-nav-link) > span → underline',
  ]);
});

describe.each(GRID)("$label materials", ({ tokens }) => {
  it("keeps selected labels readable against the selected fill", () => {
    const foreground = parseColor(tokens["--theme-selected-control-text"]);
    const background = parseColor(tokens["--theme-selected-control-bg"]);
    expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps a second hard line off the top and bottom of surfaces", () => {
    const bevels = Object.entries(tokens)
      .filter(([, value]) => hardInsetEdge.test(value))
      .map(([name]) => name);

    expect(bevels).toEqual([]);
  });

  it("uses solid fills for reading surfaces and keeps depth for floating layers", () => {
    for (const name of [
      "frosted-panel-bg",
      "nested-panel-bg",
      "article-neutral-panel-bg",
      "index-card-count-bg",
      "semantic-caution-badge-bg",
      "duration-stage-row-even-background",
      "ld50-table-row-nth-child-even-background",
      "dose-detail-expanded-background",
    ]) {
      const fill = tokens[`--theme-${name}`];
      expect(fill, name).toBeTruthy();
      expect(fill, name).not.toContain("gradient(");
    }

    expect(tokens["--theme-nested-panel-bg"]).not.toEqual(tokens["--theme-frosted-panel-bg"]);
    expect(tokens["--theme-elevation-overlay"]).not.toBe("none");
  });
});
