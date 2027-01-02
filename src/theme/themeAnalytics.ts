"use client";

import type { CaptureResult, PostHog } from "posthog-js";
import {
  COLOR_SCHEME_STORAGE_KEY,
  VISUAL_STYLE_STORAGE_KEY,
  isColorScheme,
  isColorSchemePreference,
  type ColorScheme,
  type ColorSchemePreference,
  type VisualStyle,
} from "./index";
import {
  THEME_EXPERIMENT_ID,
  isThemeExperimentVariant,
  readThemeExperimentAssignment,
  type ThemeExperimentAssignment,
} from "./themeExperiment";
import { isVisualStyle } from "./visualStyle";

export const APPEARANCE_CHANGED_EVENT = "appearance_changed";

const MAX_PENDING_APPEARANCE_EVENTS = 20;

export type AppearanceChangePayload =
  | {
      readonly axis: "visual_style";
      readonly from: VisualStyle;
      readonly to: VisualStyle;
    }
  | {
      readonly axis: "color_scheme";
      readonly from: ColorSchemePreference;
      readonly to: ColorSchemePreference;
      readonly activeColorScheme?: ColorScheme;
    };

export type ThemeAnalyticsProperties = {
  readonly theme_exp_v1_assigned: ThemeExperimentAssignment;
  readonly theme_exp_v1_switched: boolean;
  readonly visual_style_active?: VisualStyle;
  readonly color_scheme_active?: ColorScheme;
  readonly color_scheme_preference: ColorSchemePreference;
  readonly [featureKey: `$feature/${string}`]: VisualStyle | undefined;
};

type QueuedAppearanceEvent = {
  readonly properties: Record<string, unknown>;
};

let activePostHog: PostHog | null = null;
let exposureCaptured = false;
const pendingAppearanceEvents: QueuedAppearanceEvent[] = [];

function readActiveVisualStyle(): VisualStyle | undefined {
  if (typeof document !== "undefined") {
    const painted = document.documentElement.dataset.visualStyle;
    if (isVisualStyle(painted)) return painted;
  }
  if (typeof window !== "undefined") {
    try {
      const stored = window.localStorage.getItem(VISUAL_STYLE_STORAGE_KEY);
      if (isVisualStyle(stored)) return stored;
    } catch {
    }
  }
  return undefined;
}

function readActiveColorScheme(): ColorScheme | undefined {
  if (typeof document !== "undefined") {
    const painted = document.documentElement.dataset.theme;
    if (isColorScheme(painted)) return painted;
  }
  return undefined;
}

function readColorSchemePreference(): ColorSchemePreference {
  if (typeof window !== "undefined") {
    try {
      const stored = window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY);
      if (isColorSchemePreference(stored)) return stored;
    } catch {
    }
  }
  return "system";
}

export function getThemeAnalyticsProperties(overrides?: {
  readonly visualStyle?: VisualStyle;
  readonly colorScheme?: ColorScheme;
  readonly colorSchemePreference?: ColorSchemePreference;
}): ThemeAnalyticsProperties {
  const assigned = readThemeExperimentAssignment();
  const activeStyle = overrides?.visualStyle ?? readActiveVisualStyle();
  const activeScheme = overrides?.colorScheme ?? readActiveColorScheme();
  const preference = overrides?.colorSchemePreference ?? readColorSchemePreference();
  const switched =
    isThemeExperimentVariant(assigned) &&
    activeStyle !== undefined &&
    activeStyle !== assigned;

  const base: Record<string, unknown> = {
    theme_exp_v1_assigned: assigned,
    theme_exp_v1_switched: switched,
    color_scheme_preference: preference,
  };

  if (activeStyle !== undefined) {
    base.visual_style_active = activeStyle;
  }
  if (activeScheme !== undefined) {
    base.color_scheme_active = activeScheme;
  }
  if (isThemeExperimentVariant(assigned)) {
    base[`$feature/${THEME_EXPERIMENT_ID}`] = assigned;
  }

  return base as ThemeAnalyticsProperties;
}

export function enrichPostHogEventWithTheme(
  event: CaptureResult | null,
): CaptureResult | null {
  if (!event) {
    return event;
  }
  const themeProperties = getThemeAnalyticsProperties();
  if (event.event === APPEARANCE_CHANGED_EVENT) {
    return {
      ...event,
      properties: {
        ...themeProperties,
        ...event.properties,
      },
    };
  }
  return {
    ...event,
    properties: {
      ...event.properties,
      ...themeProperties,
    },
  };
}

export function attachPostHogThemeTracking(posthog: PostHog): void {
  activePostHog = posthog;
  const props = getThemeAnalyticsProperties();
  posthog.register(props);

  if (!exposureCaptured && isThemeExperimentVariant(props.theme_exp_v1_assigned)) {
    exposureCaptured = true;
    posthog.capture("$feature_flag_called", {
      $feature_flag: THEME_EXPERIMENT_ID,
      $feature_flag_response: props.theme_exp_v1_assigned,
      ...props,
    });
  }

  while (pendingAppearanceEvents.length > 0) {
    const queued = pendingAppearanceEvents.shift();
    if (queued) {
      posthog.capture(APPEARANCE_CHANGED_EVENT, queued.properties);
    }
  }
}

export function trackAppearanceChange(change: AppearanceChangePayload): void {
  const nextProps =
    change.axis === "visual_style"
      ? getThemeAnalyticsProperties({ visualStyle: change.to })
      : getThemeAnalyticsProperties({
          colorSchemePreference: change.to,
          colorScheme:
            change.to === "system" ? change.activeColorScheme : change.to,
        });

  const eventProperties: Record<string, unknown> = {
    ...nextProps,
    axis: change.axis,
    from: change.from,
    to: change.to,
  };

  if (activePostHog) {
    activePostHog.register(nextProps);
    activePostHog.capture(APPEARANCE_CHANGED_EVENT, eventProperties);
    return;
  }

  if (pendingAppearanceEvents.length >= MAX_PENDING_APPEARANCE_EVENTS) {
    pendingAppearanceEvents.shift();
  }
  pendingAppearanceEvents.push({ properties: eventProperties });
}

export function resetThemeAnalyticsStateForTests(): void {
  activePostHog = null;
  exposureCaptured = false;
  pendingAppearanceEvents.length = 0;
}
