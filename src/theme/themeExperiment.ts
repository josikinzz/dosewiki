import tokenInterface from "./theme-token-interface.json";
import type { VisualStyle } from "./index";

export const THEME_EXPERIMENT_ID = "dosewiki-default-theme-v1";
export const THEME_EXPERIMENT_STORAGE_KEY = "dosewiki-theme-exp-v1";
export const THEME_EXPERIMENT_EXISTING_MARKER = "existing";

export const THEME_EXPERIMENT_VARIANTS =
  tokenInterface.supportedVisualStyles as readonly VisualStyle[];

export type ThemeExperimentAssignment =
  | VisualStyle
  | typeof THEME_EXPERIMENT_EXISTING_MARKER
  | "unassigned";

export function isThemeExperimentVariant(
  value: string | null | undefined,
): value is VisualStyle {
  return (
    value !== null &&
    value !== undefined &&
    (THEME_EXPERIMENT_VARIANTS as readonly string[]).includes(value)
  );
}

export function readThemeExperimentAssignment(): ThemeExperimentAssignment {
  if (typeof window === "undefined") {
    return "unassigned";
  }
  try {
    const stored = window.localStorage.getItem(THEME_EXPERIMENT_STORAGE_KEY);
    if (isThemeExperimentVariant(stored) || stored === THEME_EXPERIMENT_EXISTING_MARKER) {
      return stored;
    }
  } catch {
  }
  return "unassigned";
}
