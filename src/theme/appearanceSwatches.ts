import type { ColorScheme, VisualStyle } from "@/theme";
import { BASE_ACCENT_PRO_SEEDS, BASE_ACCENT_SWATCH } from "./accents";
import { proAccentRepresentativeSeed } from "./chromaMath";
import { BASE_SURFACE_PRO_SEEDS, BASE_SURFACE_TINT } from "./surfaces";
import { WIKI_ACCENT_SWATCH, WIKI_SURFACE_SWATCH } from "./wikiPalette";

export type AppearanceAxisSwatches = { readonly surface: string; readonly accent: string };

export function appearanceAxisSwatches(
  visualStyle: VisualStyle,
  colorScheme: ColorScheme,
): AppearanceAxisSwatches {
  switch (visualStyle) {
    case "fun":
      return { surface: BASE_SURFACE_TINT[colorScheme], accent: BASE_ACCENT_SWATCH };
    case "pro":
      return {
        surface: BASE_SURFACE_PRO_SEEDS[colorScheme]["--ei-paper"]!,
        accent: proAccentRepresentativeSeed(BASE_ACCENT_PRO_SEEDS, colorScheme) ?? BASE_ACCENT_SWATCH,
      };
    case "wiki":
      return { surface: WIKI_SURFACE_SWATCH, accent: WIKI_ACCENT_SWATCH };
  }
}
