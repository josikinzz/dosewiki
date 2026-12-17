import type { PaletteGroup, PaletteToken } from "./paletteTokens";

const color = (id: string, label: string, hint?: string): PaletteToken => ({
  id,
  label,
  kind: "color",
  hint,
});

export const WIKI_PALETTE_GROUP: PaletteGroup = {
  id: "wiki-palette",
  title: "Wiki palette seeds",
  blurb:
    "Wiki's --w-seed-* colours, authored per colour scheme in src/styles/wiki-theme.css. Only paints under the Wiki visual style. The Accent sliders rotate and scale the accent seeds, and the Background sliders tint the paper seeds, so an edit here moves the point the sliders start from.",
  tokens: [
    color("--w-seed-link", "Wiki accent: link", "The link colour on paper and the colour the Accent sliders are named after."),
    color("--w-seed-link-visited", "Wiki accent: visited link"),
    color("--w-seed-link-hover", "Wiki accent: link hover"),
    color("--w-seed-fill", "Wiki accent: fill", "Filled buttons, focus rings, selected borders and progress bars."),
    color("--w-seed-fill-hover", "Wiki accent: fill hover"),
    color("--w-seed-hover", "Wiki accent: hover wash", "The pale wash behind a hovered or selected row."),
    color("--w-seed-selection", "Wiki accent: text selection"),
    color(
      "--w-seed-frame",
      "Wiki page frame",
      "The border around the paper. An accent tint by day, so it follows the Accent sliders, and a neutral rule by night, so it follows Background.",
    ),
    color("--w-seed-page", "Wiki paper: page ground"),
    color("--w-seed-paper", "Wiki paper: sheet"),
    color("--w-seed-cell", "Wiki paper: table cell"),
    color("--w-seed-th", "Wiki paper: table heading"),
    color("--w-seed-rule", "Wiki paper: rule"),
    color("--w-seed-soft-rule", "Wiki paper: soft rule"),
    color("--w-seed-header-rule", "Wiki paper: header rule"),
    color("--w-seed-figure", "Wiki paper: figure ground", "The ground behind the skeletal formula."),
  ],
};
