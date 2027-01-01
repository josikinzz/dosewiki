import { isVisualStyle } from "./visualStyle";
import {
  ACCENT_CHROMA_STORAGE_KEY,
  ACCENT_HUE_STORAGE_KEY,
  ACCENT_STORAGE_KEY,
  COLOR_SCHEME_STORAGE_KEY,
  FONT_STORAGE_KEY,
  LETTER_SPACING_STORAGE_KEY,
  LINE_HEIGHT_STORAGE_KEY,
  SURFACE_CHROMA_STORAGE_KEY,
  SURFACE_HUE_STORAGE_KEY,
  SURFACE_STORAGE_KEY,
  SUPPORTED_VISUAL_STYLES,
  TEXT_SIZE_STORAGE_KEY,
  VISUAL_STYLE_STORAGE_KEY,
  isColorSchemePreference,
  isFontPreference,
  LEGACY_FONT_PREFERENCES,
  type ColorScheme,
  type ColorSchemePreference,
  type FontPreference,
  type VisualStyle,
} from "@/theme";
import { LEGACY_ACCENT_TO_HUE } from "@/theme/accents";
import { parseChromaLevel, parseHueDegrees } from "@/theme/appearanceChroma";
import {
  DEFAULT_LINE_HEIGHT,
  DEFAULT_TEXT_SIZE,
  parseAxisNumber,
  READER_LEADING_RANGE,
  READER_TRACKING_RANGE,
  TEXT_SIZE_RANGE,
} from "@/theme/appearanceTypography";
import { LEGACY_SURFACE_TO_HUE } from "@/theme/surfaces";

export type ChromaSlots = {
  surfaceChroma: number | null;
  accentChroma: number | null;
  surfaceHue: number | null;
  accentHue: number | null;
};

export const EMPTY_CHROMA_SLOTS: ChromaSlots = {
  surfaceChroma: null,
  accentChroma: null,
  surfaceHue: null,
  accentHue: null,
};

const LOOKS_RESTORING_STORED_COLORS: readonly VisualStyle[] = ["wiki"];

export function persistPreference(storageKey: string, value: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, value);
  } catch {
  }
}

export function persistAxisNumber(storageKey: string, value: number | null) {
  if (typeof window === "undefined") return;
  try {
    if (value === null) window.localStorage.removeItem(storageKey);
    else window.localStorage.setItem(storageKey, String(value));
  } catch {
  }
}

export function removeStoredKey(storageKey: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
  }
}

type HydrationOptions = {
  initialColorScheme: ColorScheme;
  initialVisualStyle: VisualStyle;
  isColorSchemeLocked: boolean;
  isVisualStyleLocked: boolean;
  isSurfaceLocked: boolean;
  isAccentLocked: boolean;
  isFontLocked: boolean;
  isColorSchemePersistent: boolean;
};

export type HydratedAppearance = {
  colorSchemePreference: ColorSchemePreference;
  visualStyle: VisualStyle;
  fontPreference: FontPreference;
  textSize: number | null;
  letterSpacing: number | null;
  lineHeight: number | null;
  savedChroma: Record<string, ChromaSlots>;
};

type AppearanceGuard<T extends string> = (value: string | null | undefined) => value is T;

function resolvePaintedAxis<T extends string>(
  datasetKey: "theme" | "visualStyle" | "font",
  storageKey: string,
  isSupported: AppearanceGuard<T>,
): T | null {
  // A page whose server shell carries no choice paints the default, so the
  // painted value only stands in when storage has nothing to say.
  if (typeof window !== "undefined") {
    try {
      const stored = window.localStorage.getItem(storageKey);
      if (isSupported(stored)) return stored;
    } catch {
    }
  }
  if (typeof document === "undefined") return null;
  const painted = document.documentElement.dataset[datasetKey];
  return isSupported(painted) ? painted : null;
}

function readAxis(storageKey: string, min: number, max: number) {
  try {
    return parseAxisNumber(window.localStorage.getItem(storageKey), min, max);
  } catch {
    return null;
  }
}

function resolveStoredChroma(storageKey: string): number | null {
  try {
    return parseChromaLevel(window.localStorage.getItem(storageKey));
  } catch {
    return null;
  }
}

function resolveStoredHue(storageKey: string): number | null {
  try {
    return parseHueDegrees(window.localStorage.getItem(storageKey));
  } catch {
    return null;
  }
}

function resolveLegacyColourway<K extends string>(
  map: Readonly<Record<K, { readonly hue: number; readonly chroma?: 0 }>>,
  storageKey: string,
): { readonly hue: number; readonly chroma?: 0 } | null {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored === null) return null;
    return Object.prototype.hasOwnProperty.call(map, stored) ? map[stored as K] : null;
  } catch {
    return null;
  }
}

export function hydrateStoredAppearance(options: HydrationOptions): HydratedAppearance {
  const defaultColorSchemePreference: ColorSchemePreference = options.isColorSchemeLocked
    ? options.initialColorScheme
    : "system";
  const result: HydratedAppearance = {
    colorSchemePreference: defaultColorSchemePreference,
    visualStyle: options.initialVisualStyle,
    fontPreference: "standard",
    textSize: null,
    letterSpacing: null,
    lineHeight: null,
    savedChroma: {},
  };

  if (options.isColorSchemePersistent && !options.isColorSchemeLocked) {
    try {
      const stored = window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY);
      if (isColorSchemePreference(stored)) {
        result.colorSchemePreference = stored;
      }
    } catch {
    }
  }

  if (!options.isVisualStyleLocked) {
    result.visualStyle =
      resolvePaintedAxis("visualStyle", VISUAL_STYLE_STORAGE_KEY, isVisualStyle) ??
      result.visualStyle;
  }

  if (!options.isFontLocked) {
    result.fontPreference =
      resolvePaintedAxis("font", FONT_STORAGE_KEY, isFontPreference) ?? result.fontPreference;
    try {
      const stored = window.localStorage.getItem(FONT_STORAGE_KEY);
      const migrated = stored == null ? null : LEGACY_FONT_PREFERENCES[stored];
      if (migrated) {
        persistPreference(FONT_STORAGE_KEY, migrated);
        result.fontPreference = migrated;
      }
    } catch {
    }
    const textSize = readAxis(TEXT_SIZE_STORAGE_KEY, ...TEXT_SIZE_RANGE);
    result.textSize = textSize === DEFAULT_TEXT_SIZE ? null : textSize;
    result.letterSpacing = readAxis(LETTER_SPACING_STORAGE_KEY, ...READER_TRACKING_RANGE);
    const lineHeight = readAxis(LINE_HEIGHT_STORAGE_KEY, ...READER_LEADING_RANGE);
    result.lineHeight = lineHeight === DEFAULT_LINE_HEIGHT ? null : lineHeight;
  }

  if (!options.isSurfaceLocked || !options.isAccentLocked) {
    const fun = { ...EMPTY_CHROMA_SLOTS };
    if (!options.isSurfaceLocked) {
      let hue = resolveStoredHue(`${SURFACE_HUE_STORAGE_KEY}-fun`);
      let chroma = resolveStoredChroma(`${SURFACE_CHROMA_STORAGE_KEY}-fun`);
      if (hue === null && chroma === null) {
        hue = resolveStoredHue(SURFACE_HUE_STORAGE_KEY);
        chroma = resolveStoredChroma(SURFACE_CHROMA_STORAGE_KEY);
      }
      if (hue === null) {
        const legacy = resolveLegacyColourway(LEGACY_SURFACE_TO_HUE, SURFACE_STORAGE_KEY);
        if (legacy) {
          hue = legacy.hue;
          if (legacy.chroma !== undefined) chroma = legacy.chroma;
        }
      }
      fun.surfaceChroma = chroma;
      fun.surfaceHue = hue;
      removeStoredKey(SURFACE_HUE_STORAGE_KEY);
      removeStoredKey(SURFACE_CHROMA_STORAGE_KEY);
      removeStoredKey(SURFACE_STORAGE_KEY);
    }
    if (!options.isAccentLocked) {
      let hue = resolveStoredHue(`${ACCENT_HUE_STORAGE_KEY}-fun`);
      let chroma = resolveStoredChroma(`${ACCENT_CHROMA_STORAGE_KEY}-fun`);
      if (hue === null && chroma === null) {
        hue = resolveStoredHue(ACCENT_HUE_STORAGE_KEY);
        chroma = resolveStoredChroma(ACCENT_CHROMA_STORAGE_KEY);
      }
      if (hue === null) {
        const legacy = resolveLegacyColourway(LEGACY_ACCENT_TO_HUE, ACCENT_STORAGE_KEY);
        if (legacy) {
          hue = legacy.hue;
          if (legacy.chroma !== undefined) chroma = legacy.chroma;
        }
      }
      fun.accentChroma = chroma;
      fun.accentHue = hue;
      removeStoredKey(ACCENT_HUE_STORAGE_KEY);
      removeStoredKey(ACCENT_CHROMA_STORAGE_KEY);
      removeStoredKey(ACCENT_STORAGE_KEY);
    }
    const savedChroma: Record<string, ChromaSlots> = { fun };
    for (const look of SUPPORTED_VISUAL_STYLES) {
      if (look === "fun") continue;
      const slots = { ...EMPTY_CHROMA_SLOTS };
      if (!LOOKS_RESTORING_STORED_COLORS.includes(look)) {
        savedChroma[look] = slots;
        continue;
      }
      if (!options.isSurfaceLocked) {
        slots.surfaceHue = resolveStoredHue(`${SURFACE_HUE_STORAGE_KEY}-${look}`);
        slots.surfaceChroma = resolveStoredChroma(`${SURFACE_CHROMA_STORAGE_KEY}-${look}`);
      }
      if (!options.isAccentLocked) {
        slots.accentHue = resolveStoredHue(`${ACCENT_HUE_STORAGE_KEY}-${look}`);
        slots.accentChroma = resolveStoredChroma(`${ACCENT_CHROMA_STORAGE_KEY}-${look}`);
      }
      savedChroma[look] = slots;
    }
    result.savedChroma = savedChroma;
  }

  return result;
}
