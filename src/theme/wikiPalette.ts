export const WIKI_STYLESHEET_SOURCE_PATH = "src/styles/wiki-theme.css";

export const WIKI_ACCENT_SEEDS = {
  light: ["link", "link-visited", "link-hover", "fill", "fill-hover", "hover", "selection", "frame"],
  dark: ["link", "link-visited", "link-hover", "fill", "fill-hover", "hover", "selection"],
} as const satisfies Record<"light" | "dark", readonly string[]>;

export const WIKI_SURFACE_SEEDS = {
  light: ["page", "paper", "cell", "th", "rule", "soft-rule", "header-rule", "figure"],
  dark: ["page", "paper", "cell", "th", "rule", "soft-rule", "header-rule", "figure", "frame"],
} as const satisfies Record<"light" | "dark", readonly string[]>;

export const WIKI_SURFACE_TINT_CHROMA = { light: 0.05, dark: 0.045 } as const;

export const WIKI_ACCENT_SWATCH = "var(--w-seed-link)";

export const WIKI_SURFACE_SWATCH = "oklch(0.72 0.21 0)";

export function wikiSeedProperty(name: string): string {
  return `--w-seed-${name}`;
}

export function wikiTokenProperty(name: string): string {
  return `--w-${name}`;
}
