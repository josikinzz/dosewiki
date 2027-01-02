import chromaManifest from "./appearanceChroma.generated.json";
import type { ColorScheme, VisualStyle } from "@/theme";

export const CHROMA_SUPPORT_PROBE = "oklch(from red l c calc(h + 1))";

export const CHROMA_ATTRIBUTE = "data-chroma";

/**
 * data-chroma="default": Fun dark at its default coordinates, painted by the
 * build-time block in chroma-fun-dark-defaults.generated.css with no chroma
 * sheet. Any other engaged state is data-chroma="" plus the look's sheet.
 */
export const CHROMA_DEFAULT_VALUE = "default";

export const SURFACE_LEVEL_PROPERTY = "--dw-surface-level";
export const ACCENT_LEVEL_PROPERTY = "--dw-accent-level";

export const SURFACE_HUE_PROPERTY = "--dw-surface-hue";
export const ACCENT_HUE_PROPERTY = "--dw-accent-hue";

export const CHROMA_STYLESHEET_VERSION: string = chromaManifest.version;
export const CHROMA_STYLESHEET_ID_PREFIX = "appearance-chroma-";

/** Matches every per-look chroma sheet; other appearance sheets go before the first. */
export const CHROMA_STYLESHEET_SELECTOR = `link[id^="${CHROMA_STYLESHEET_ID_PREFIX}"]`;

export function chromaStylesheetId(visualStyle: VisualStyle, colorScheme: ColorScheme): string {
  return `${CHROMA_STYLESHEET_ID_PREFIX}${visualStyle}-${colorScheme}`;
}

export function chromaStylesheetHref(visualStyle: VisualStyle, colorScheme: ColorScheme): string {
  return `/${chromaStylesheetId(visualStyle, colorScheme)}.css?v=${CHROMA_STYLESHEET_VERSION}`;
}

export type AppearanceColorCoordinates = {
  readonly surfaceHue: number;
  readonly surfaceLevel: number;
  readonly accentHue: number;
  readonly accentLevel: number;
};

export const DEFAULT_APPEARANCE_COLORS = {
  fun: {
    light: { surfaceHue: 0, surfaceLevel: 0, accentHue: 352, accentLevel: 0.8 },
    dark: { surfaceHue: 0, surfaceLevel: 0, accentHue: 352, accentLevel: 0.96 },
  },
  pro: {
    light: { surfaceHue: 222, surfaceLevel: 0, accentHue: 217, accentLevel: 0.65 },
    dark: { surfaceHue: 0, surfaceLevel: 0, accentHue: 217, accentLevel: 0.5 },
  },
  wiki: {
    light: { surfaceHue: 85, surfaceLevel: 0, accentHue: 56, accentLevel: 0.96 },
    dark: { surfaceHue: 260, surfaceLevel: 0, accentHue: 60, accentLevel: 0.81 },
  },
} as const satisfies Record<VisualStyle, Record<ColorScheme, AppearanceColorCoordinates>>;

export function getDefaultAppearanceColors(
  visualStyle: VisualStyle,
  colorScheme: ColorScheme,
): AppearanceColorCoordinates {
  return DEFAULT_APPEARANCE_COLORS[visualStyle][colorScheme];
}

export function parseChromaLevel(raw: string | null): number | null {
  if (raw === null || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
}

export function parseHueDegrees(raw: string | null): number | null {
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return value <= 359 ? value : null;
}

/** Loads the look's chroma sheet once the axes are engaged; null when they are not. */
export function ensureChromaStylesheet(
  visualStyle: VisualStyle,
  colorScheme: ColorScheme,
): HTMLLinkElement | null {
  if (document.documentElement.dataset.chroma === undefined) return null;
  const id = chromaStylesheetId(visualStyle, colorScheme);
  const existing = document.getElementById(id);
  if (existing instanceof HTMLLinkElement) return existing;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = chromaStylesheetHref(visualStyle, colorScheme);
  link.addEventListener(
    "error",
    () => {
      if (link.parentNode) link.remove();
    },
    { once: true },
  );
  document.head.appendChild(link);
  return link;
}

/** True where the generated defaults block already paints these coordinates. */
export function isBakedChromaDefault(
  visualStyle: string | undefined,
  colorScheme: string | undefined,
  surfaceLevel: number | null,
  accentLevel: number | null,
  surfaceHue: number | null,
  accentHue: number | null,
): boolean {
  if (visualStyle !== "fun" || colorScheme !== "dark") return false;
  const defaults = DEFAULT_APPEARANCE_COLORS.fun.dark;
  return (
    surfaceLevel === defaults.surfaceLevel &&
    accentLevel === defaults.accentLevel &&
    surfaceHue === defaults.surfaceHue &&
    accentHue === defaults.accentHue
  );
}

let chromaWriteSequence = 0;

export function writeChromaProperties(
  surfaceLevel: number | null,
  accentLevel: number | null,
  surfaceHue: number | null,
  accentHue: number | null,
): boolean {
  const root = document.documentElement;
  const properties: readonly [property: string, value: string | null][] = [
    [SURFACE_LEVEL_PROPERTY, surfaceLevel === null ? null : String(surfaceLevel)],
    [ACCENT_LEVEL_PROPERTY, accentLevel === null ? null : String(accentLevel)],
    [SURFACE_HUE_PROPERTY, surfaceHue === null ? null : String(surfaceHue)],
    [ACCENT_HUE_PROPERTY, accentHue === null ? null : String(accentHue)],
  ];
  if (
    properties.every(([, value]) => value === null) ||
    typeof CSS === "undefined" ||
    !CSS.supports("color", CHROMA_SUPPORT_PROBE)
  ) {
    delete root.dataset.chroma;
    for (const [property] of properties) root.style.removeProperty(property);
    return false;
  }
  for (const [property, value] of properties) {
    if (value === null) root.style.removeProperty(property);
    else root.style.setProperty(property, value);
  }
  return true;
}

export function applyChromaToDocument(
  surfaceLevel: number | null,
  accentLevel: number | null,
  surfaceHue: number | null,
  accentHue: number | null,
  look?: { readonly visualStyle: VisualStyle; readonly colorScheme: ColorScheme },
): void {
  const root = document.documentElement;
  if (
    look &&
    (root.dataset.visualStyle !== look.visualStyle || root.dataset.theme !== look.colorScheme)
  ) {
    // Wait for applyAppearanceToDocument to commit the target theme/style and chroma atomically.
    return;
  }
  if (!writeChromaProperties(surfaceLevel, accentLevel, surfaceHue, accentHue)) {
    return;
  }
  const sequence = ++chromaWriteSequence;
  const visualStyle = look?.visualStyle ?? root.dataset.visualStyle;
  const theme = look?.colorScheme ?? root.dataset.theme;
  if (isBakedChromaDefault(visualStyle, theme, surfaceLevel, accentLevel, surfaceHue, accentHue)) {
    root.dataset.chroma = CHROMA_DEFAULT_VALUE;
    return;
  }
  const wasBaked = root.dataset.chroma === CHROMA_DEFAULT_VALUE;
  if (!wasBaked) root.dataset.chroma = "";
  const link =
    (visualStyle === "fun" || visualStyle === "pro" || visualStyle === "wiki") &&
    (theme === "dark" || theme === "light")
      ? ensureChromaStylesheet(visualStyle, theme)
      : null;
  if (!wasBaked) return;
  // Keep the baked defaults until the sheet that paints the new coordinates arrives.
  const engage = () => {
    if (sequence === chromaWriteSequence) root.dataset.chroma = "";
  };
  if (!link || link.sheet) {
    engage();
    return;
  }
  link.addEventListener("load", engage, { once: true });
  link.addEventListener("error", engage, { once: true });
}
