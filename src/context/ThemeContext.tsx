"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";
import { getDefaultAppearanceColors } from "@/theme/appearanceChroma";
import {
  SUPPORTED_VISUAL_STYLES,
  type ColorSchemePreference,
  type ColorScheme,
  type FontPreference,
  type VisualStyle,
} from "@/theme";
import {
  clampAxisNumber,
  DEFAULT_LETTER_SPACING_LEXEND,
  DEFAULT_LETTER_SPACING_STANDARD,
  DEFAULT_LINE_HEIGHT,
  DEFAULT_TEXT_SIZE,
  READER_LEADING_RANGE,
  READER_TRACKING_RANGE,
  TEXT_SIZE_RANGE,
} from "@/theme/appearanceTypography";
import {
  EMPTY_CHROMA_SLOTS,
  hydrateStoredAppearance,
  type ChromaSlots,
} from "@/theme/appearanceStorageRuntime";
import { trackAppearanceChange } from "@/theme/themeAnalytics";
import { useAppearanceRuntime, useSystemColorScheme } from "@/theme/useAppearanceRuntime";

function clampHueDegrees(value: number): number {
  return Math.min(Math.max(Math.round(value), 0), 359);
}

export type {
  ColorScheme,
  ColorSchemePreference,
  FontPreference,
  VisualStyle,
} from "@/theme";
export {
  ACCENT_CHROMA_STORAGE_KEY,
  ACCENT_HUE_STORAGE_KEY,
  ACCENT_STORAGE_KEY,
  COLOR_SCHEME_STORAGE_KEY,
  FONT_STORAGE_KEY,
  LETTER_SPACING_STORAGE_KEY,
  LINE_HEIGHT_STORAGE_KEY,
  TEXT_SIZE_STORAGE_KEY,
  THEME_META_ID,
  SURFACE_CHROMA_STORAGE_KEY,
  SURFACE_HUE_STORAGE_KEY,
  SURFACE_STORAGE_KEY,
  VISUAL_STYLE_STORAGE_KEY,
} from "@/theme";

type ThemeContextValue = {
  colorScheme: ColorScheme;
  colorSchemePreference: ColorSchemePreference;
  visualStyle: VisualStyle;
  setColorScheme: (value: ColorScheme) => void;
  setColorSchemePreference: (value: ColorSchemePreference) => void;
  setVisualStyle: (value: VisualStyle) => void;
  toggleColorScheme: () => void;
  toggleVisualStyle: () => void;
  surfaceChroma: number;
  accentChroma: number;
  setSurfaceChroma: (value: number | null) => void;
  setAccentChroma: (value: number | null) => void;
  surfaceHue: number | null;
  accentHue: number | null;
  setSurfaceHue: (value: number | null) => void;
  setAccentHue: (value: number | null) => void;
  hasCustomColors: boolean;
  fontPreference: FontPreference;
  setFontPreference: (value: FontPreference) => void;
  textSize: number | null;
  letterSpacing: number | null;
  lineHeight: number | null;
  setTextSize: (value: number | null) => void;
  setLetterSpacing: (value: number | null) => void;
  setLineHeight: (value: number | null) => void;
  hasCustomType: boolean;
  isVisualStyleLocked: boolean;
  isAccentLocked: boolean;
  isSurfaceLocked: boolean;
  isFontLocked: boolean;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({
  children,
  initialColorScheme = SITE_FLAVOR_CONFIG.defaultColorScheme,
  initialVisualStyle = SITE_FLAVOR_CONFIG.defaultVisualStyle,
  isColorSchemeLocked = !SITE_FLAVOR_CONFIG.showColorSchemeToggle,
  isVisualStyleLocked = !SITE_FLAVOR_CONFIG.showVisualStyleToggle,
  isAccentLocked = !SITE_FLAVOR_CONFIG.showAccentPicker,
  isSurfaceLocked = !SITE_FLAVOR_CONFIG.showSurfacePicker,
  isFontLocked = !SITE_FLAVOR_CONFIG.showFontToggle,
  isColorSchemePersistent = true,
}: {
  children: ReactNode;
  initialColorScheme?: ColorScheme;
  initialVisualStyle?: VisualStyle;
  isColorSchemeLocked?: boolean;
  isVisualStyleLocked?: boolean;
  isAccentLocked?: boolean;
  isSurfaceLocked?: boolean;
  isFontLocked?: boolean;
  isColorSchemePersistent?: boolean;
}) {
  const defaultColorSchemePreference: ColorSchemePreference = isColorSchemeLocked
    ? initialColorScheme
    : "system";
  const [colorSchemePreference, setColorSchemePreferenceState] =
    useState<ColorSchemePreference>(defaultColorSchemePreference);
  const [systemColorScheme, setSystemColorScheme] = useState<ColorScheme>(initialColorScheme);
  const colorScheme =
    colorSchemePreference === "system" ? systemColorScheme : colorSchemePreference;
  const [visualStyle, setVisualStyleState] = useState<VisualStyle>(initialVisualStyle);
  const [fontPreference, setFontPreferenceState] = useState<FontPreference>("standard");
  const [savedTextSize, setTextSizeState] = useState<number | null>(null);
  const [savedLetterSpacing, setLetterSpacingState] = useState<number | null>(null);
  const [savedLineHeight, setLineHeightState] = useState<number | null>(null);
  const [savedChroma, setSavedChromaState] = useState<Record<string, ChromaSlots>>({});
  const chromaSlots = savedChroma[visualStyle] ?? EMPTY_CHROMA_SLOTS;
  const defaultColors = getDefaultAppearanceColors(visualStyle, colorScheme);
  const surfaceChroma = chromaSlots.surfaceChroma ?? defaultColors.surfaceLevel;
  const accentChroma = chromaSlots.accentChroma ?? defaultColors.accentLevel;
  const effectiveSurfaceHue = chromaSlots.surfaceHue ?? defaultColors.surfaceHue;
  const effectiveAccentHue = chromaSlots.accentHue ?? defaultColors.accentHue;
  const hasCustomColors =
    chromaSlots.surfaceChroma !== null ||
    chromaSlots.accentChroma !== null ||
    chromaSlots.surfaceHue !== null ||
    chromaSlots.accentHue !== null;
  const hasCustomType =
    fontPreference !== "standard" ||
    savedTextSize !== null ||
    savedLetterSpacing !== null ||
    savedLineHeight !== null;
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    const stored = hydrateStoredAppearance({
      initialColorScheme,
      initialVisualStyle,
      isColorSchemeLocked,
      isVisualStyleLocked,
      isSurfaceLocked,
      isAccentLocked,
      isFontLocked,
      isColorSchemePersistent,
    });
    if (isColorSchemePersistent && !isColorSchemeLocked) {
      setColorSchemePreferenceState(stored.colorSchemePreference);
    }
    if (!isVisualStyleLocked) {
      setVisualStyleState(stored.visualStyle);
    }
    if (!isFontLocked) {
      setFontPreferenceState(stored.fontPreference);
      setTextSizeState(stored.textSize);
      setLetterSpacingState(stored.letterSpacing);
      setLineHeightState(stored.lineHeight);
    }
    if (!isSurfaceLocked || !isAccentLocked) {
      setSavedChromaState((current) => {
        const next = { ...current };
        for (const look of SUPPORTED_VISUAL_STYLES) {
          const saved = stored.savedChroma[look] ?? EMPTY_CHROMA_SLOTS;
          const held = current[look] ?? EMPTY_CHROMA_SLOTS;
          next[look] = {
            surfaceChroma: isSurfaceLocked ? held.surfaceChroma : saved.surfaceChroma,
            accentChroma: isAccentLocked ? held.accentChroma : saved.accentChroma,
            surfaceHue: isSurfaceLocked ? held.surfaceHue : saved.surfaceHue,
            accentHue: isAccentLocked ? held.accentHue : saved.accentHue,
          };
        }
        return next;
      });
    }
    setHydrated(true);
  }, [
    initialColorScheme,
    initialVisualStyle,
    isColorSchemeLocked,
    isVisualStyleLocked,
    isSurfaceLocked,
    isAccentLocked,
    isFontLocked,
    isColorSchemePersistent,
  ]);

  useSystemColorScheme(initialColorScheme, setSystemColorScheme);
  useAppearanceRuntime({
    hydrated,
    colorScheme,
    colorSchemePreference,
    visualStyle,
    fontPreference,
    savedChroma,
    surfaceChroma,
    accentChroma,
    effectiveSurfaceHue,
    effectiveAccentHue,
    savedTextSize,
    savedLetterSpacing,
    savedLineHeight,
    isColorSchemeLocked,
    isVisualStyleLocked,
    isSurfaceLocked,
    isAccentLocked,
    isFontLocked,
    isColorSchemePersistent,
  });

  const setVisualStyle = useCallback(
    (value: VisualStyle) => {
      if (isVisualStyleLocked || value === visualStyle) {
        return;
      }

      trackAppearanceChange({
        axis: "visual_style",
        from: visualStyle,
        to: value,
      });
      setVisualStyleState(value);
    },
    [isVisualStyleLocked, visualStyle],
  );

  const setFontPreference = useCallback(
    (value: FontPreference) => {
      if (isFontLocked) {
        return;
      }

      setFontPreferenceState(value);
    },
    [isFontLocked],
  );

  const setTextSize = useCallback(
    (value: number | null) => {
      if (!isFontLocked) {
        if (value === null) {
          setTextSizeState(null);
          return;
        }
        const next = Number(
          clampAxisNumber(value, TEXT_SIZE_RANGE[0], TEXT_SIZE_RANGE[1]).toFixed(2),
        );
        setTextSizeState(next === DEFAULT_TEXT_SIZE ? null : next);
      }
    },
    [isFontLocked],
  );

  const setLetterSpacing = useCallback(
    (value: number | null) => {
      if (!isFontLocked) {
        if (value === null) {
          setLetterSpacingState(null);
          return;
        }
        const next = Number(
          clampAxisNumber(value, READER_TRACKING_RANGE[0], READER_TRACKING_RANGE[1]).toFixed(2),
        );
        const resting =
          fontPreference === "lexend" ? DEFAULT_LETTER_SPACING_LEXEND : DEFAULT_LETTER_SPACING_STANDARD;
        setLetterSpacingState(next === resting ? null : next);
      }
    },
    [isFontLocked, fontPreference],
  );

  const setLineHeight = useCallback(
    (value: number | null) => {
      if (!isFontLocked) {
        if (value === null) {
          setLineHeightState(null);
          return;
        }
        const next = Number(
          clampAxisNumber(value, READER_LEADING_RANGE[0], READER_LEADING_RANGE[1]).toFixed(2),
        );
        setLineHeightState(next === DEFAULT_LINE_HEIGHT ? null : next);
      }
    },
    [isFontLocked],
  );

  const setSurfaceChroma = useCallback(
    (value: number | null) => {
      if (!isSurfaceLocked) {
        setSavedChromaState((current) => ({
          ...current,
          [visualStyle]: {
            ...(current[visualStyle] ?? EMPTY_CHROMA_SLOTS),
            surfaceChroma: value === null ? null : Math.min(Math.max(value, 0), 1),
          },
        }));
      }
    },
    [isSurfaceLocked, visualStyle],
  );

  const setAccentChroma = useCallback(
    (value: number | null) => {
      if (!isAccentLocked) {
        setSavedChromaState((current) => ({
          ...current,
          [visualStyle]: {
            ...(current[visualStyle] ?? EMPTY_CHROMA_SLOTS),
            accentChroma: value === null ? null : Math.min(Math.max(value, 0), 1),
          },
        }));
      }
    },
    [isAccentLocked, visualStyle],
  );

  const setSurfaceHue = useCallback(
    (value: number | null) => {
      if (!isSurfaceLocked) {
        setSavedChromaState((current) => ({
          ...current,
          [visualStyle]: {
            ...(current[visualStyle] ?? EMPTY_CHROMA_SLOTS),
            surfaceHue: value === null ? null : clampHueDegrees(value),
          },
        }));
      }
    },
    [isSurfaceLocked, visualStyle],
  );

  const setAccentHue = useCallback(
    (value: number | null) => {
      if (!isAccentLocked) {
        setSavedChromaState((current) => ({
          ...current,
          [visualStyle]: {
            ...(current[visualStyle] ?? EMPTY_CHROMA_SLOTS),
            accentHue: value === null ? null : clampHueDegrees(value),
          },
        }));
      }
    },
    [isAccentLocked, visualStyle],
  );

  const setColorSchemePreference = useCallback(
    (value: ColorSchemePreference) => {
      if (isColorSchemeLocked || value === colorSchemePreference) {
        return;
      }
      trackAppearanceChange({
        axis: "color_scheme",
        from: colorSchemePreference,
        to: value,
        activeColorScheme: value === "system" ? systemColorScheme : value,
      });
      setColorSchemePreferenceState(value);
    },
    [isColorSchemeLocked, colorSchemePreference, systemColorScheme],
  );

  const setColorScheme = useCallback(
    (value: ColorScheme) => {
      setColorSchemePreference(value);
    },
    [setColorSchemePreference],
  );

  const toggleColorScheme = useCallback(() => {
    setColorSchemePreference(colorScheme === "dark" ? "light" : "dark");
  }, [colorScheme, setColorSchemePreference]);

  const toggleVisualStyle = useCallback(() => {
    if (isVisualStyleLocked) {
      return;
    }

    const next =
      SUPPORTED_VISUAL_STYLES[
        (SUPPORTED_VISUAL_STYLES.indexOf(visualStyle) + 1) % SUPPORTED_VISUAL_STYLES.length
      ] ?? visualStyle;
    setVisualStyle(next);
  }, [isVisualStyleLocked, setVisualStyle, visualStyle]);

  const value = useMemo(
    () => ({
      colorScheme,
      colorSchemePreference,
      visualStyle,
      fontPreference,
      setColorScheme,
      setColorSchemePreference,
      setVisualStyle,
      setFontPreference,
      textSize: savedTextSize,
      letterSpacing: savedLetterSpacing,
      lineHeight: savedLineHeight,
      setTextSize,
      setLetterSpacing,
      setLineHeight,
      hasCustomType,
      surfaceChroma,
      accentChroma,
      setSurfaceChroma,
      setAccentChroma,
      surfaceHue: chromaSlots.surfaceHue,
      accentHue: chromaSlots.accentHue,
      setSurfaceHue,
      setAccentHue,
      hasCustomColors,
      toggleColorScheme,
      toggleVisualStyle,
      isVisualStyleLocked,
      isAccentLocked,
      isSurfaceLocked,
      isFontLocked,
    }),
    [
      colorScheme,
      colorSchemePreference,
      visualStyle,
      fontPreference,
      setColorScheme,
      setColorSchemePreference,
      setVisualStyle,
      setFontPreference,
      savedTextSize,
      savedLetterSpacing,
      savedLineHeight,
      setTextSize,
      setLetterSpacing,
      setLineHeight,
      hasCustomType,
      surfaceChroma,
      accentChroma,
      setSurfaceChroma,
      setAccentChroma,
      chromaSlots.surfaceHue,
      chromaSlots.accentHue,
      setSurfaceHue,
      setAccentHue,
      hasCustomColors,
      toggleColorScheme,
      toggleVisualStyle,
      isVisualStyleLocked,
      isSurfaceLocked,
      isAccentLocked,
      isFontLocked,
    ],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);

  if (!value) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }

  return value;
}
