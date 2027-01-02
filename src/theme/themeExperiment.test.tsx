// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CaptureResult, PostHog } from "posthog-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SITE_FLAVOR_CONFIGS } from "@/config/siteFlavor";
import { ThemeProvider, useTheme } from "@/context/ThemeContext";
import {
  buildThemeBootstrapScript,
  COLOR_SCHEME_STORAGE_KEY,
  THEME_EXPERIMENT_EXISTING_MARKER,
  THEME_EXPERIMENT_ID,
  THEME_EXPERIMENT_STORAGE_KEY,
  THEME_META_ID,
  VISUAL_STYLE_STORAGE_KEY,
} from "@/theme";
import {
  ACCENT_HUE_PROPERTY,
  DEFAULT_APPEARANCE_COLORS,
} from "@/theme/appearanceChroma";
import {
  APPEARANCE_CHANGED_EVENT,
  attachPostHogThemeTracking,
  enrichPostHogEventWithTheme,
  getThemeAnalyticsProperties,
  resetThemeAnalyticsStateForTests,
} from "@/theme/themeAnalytics";

function resetDocument() {
  document.head.innerHTML = `<meta id="${THEME_META_ID}" name="theme-color" content="#000000" />`;
  for (const name of [...document.documentElement.getAttributeNames()]) {
    document.documentElement.removeAttribute(name);
  }
  document.documentElement.removeAttribute("style");
  localStorage.clear();
  history.replaceState({}, "", "/");
}

function runDoseWikiBootstrap() {
  new Function(buildThemeBootstrapScript(SITE_FLAVOR_CONFIGS.dosewiki))();
}

function createMockPostHog() {
  const register = vi.fn();
  const capture = vi.fn();
  return {
    posthog: { register, capture } as unknown as PostHog,
    register,
    capture,
  };
}

function ThemeControlsHarness() {
  const { setVisualStyle, setColorSchemePreference } = useTheme();
  return (
    <div>
      <button type="button" onClick={() => setVisualStyle("wiki")}>
        Switch to Wiki
      </button>
      <button type="button" onClick={() => setColorSchemePreference("light")}>
        Switch to Light
      </button>
    </div>
  );
}

beforeEach(() => {
  vi.stubGlobal("CSS", { supports: () => true });
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  resetDocument();
  resetThemeAnalyticsStateForTests();
});

afterEach(() => {
  cleanup();
  resetThemeAnalyticsStateForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Wiki default accent matching Vivid", () => {
  it("uses Vivid-matched default accent hues for Wiki in light and dark modes", () => {
    expect(DEFAULT_APPEARANCE_COLORS.wiki.light.accentHue).toBe(56);
    expect(DEFAULT_APPEARANCE_COLORS.wiki.dark.accentHue).toBe(60);

    localStorage.setItem(VISUAL_STYLE_STORAGE_KEY, "wiki");
    localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, "light");
    runDoseWikiBootstrap();
    expect(document.documentElement.style.getPropertyValue(ACCENT_HUE_PROPERTY)).toBe("56");

    resetDocument();
    localStorage.setItem(VISUAL_STYLE_STORAGE_KEY, "wiki");
    localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, "dark");
    runDoseWikiBootstrap();
    expect(document.documentElement.style.getPropertyValue(ACCENT_HUE_PROPERTY)).toBe("60");
  });
});

describe("pre-paint sticky theme randomization", () => {
  it.each([
    { randomValue: 0.0, expected: "fun", blockingSheets: [] },
    {
      randomValue: 0.4,
      expected: "pro",
      blockingSheets: ["pro-theme", "appearance-chroma-pro-dark"],
    },
    {
      randomValue: 0.8,
      expected: "wiki",
      blockingSheets: ["wiki-theme", "appearance-chroma-wiki-dark"],
    },
  ])(
    "assigns $expected for new visitors (random=$randomValue), sticks across reloads, and blocks first paint on needed sheets",
    ({ randomValue, expected, blockingSheets }) => {
      const randomSpy = vi.spyOn(Math, "random").mockReturnValue(randomValue);
      runDoseWikiBootstrap();

      expect(document.documentElement.dataset.visualStyle).toBe(expected);
      expect(localStorage.getItem(VISUAL_STYLE_STORAGE_KEY)).toBe(expected);
      expect(localStorage.getItem(THEME_EXPERIMENT_STORAGE_KEY)).toBe(expected);
      expect(
        [...document.head.querySelectorAll('link[rel="stylesheet"][blocking="render"]')].map(
          (link) => link.id,
        ),
      ).toEqual(blockingSheets);

      // Subsequent page load with a different random draw sticks to the assigned theme.
      document.head.innerHTML = `<meta id="${THEME_META_ID}" name="theme-color" content="#000000" />`;
      randomSpy.mockReturnValue(0.99);
      runDoseWikiBootstrap();

      expect(document.documentElement.dataset.visualStyle).toBe(expected);
      expect(localStorage.getItem(VISUAL_STYLE_STORAGE_KEY)).toBe(expected);
      expect(localStorage.getItem(THEME_EXPERIMENT_STORAGE_KEY)).toBe(expected);
    },
  );

  it("marks returning pre-experiment visitors as existing without changing their theme", () => {
    localStorage.setItem(VISUAL_STYLE_STORAGE_KEY, "fun");
    vi.spyOn(Math, "random").mockReturnValue(0.9);

    runDoseWikiBootstrap();

    expect(document.documentElement.dataset.visualStyle).toBe("fun");
    expect(localStorage.getItem(VISUAL_STYLE_STORAGE_KEY)).toBe("fun");
    expect(localStorage.getItem(THEME_EXPERIMENT_STORAGE_KEY)).toBe(
      THEME_EXPERIMENT_EXISTING_MARKER,
    );
  });

  it("preserves original experiment assignment when a participant switches themes manually", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.8);
    runDoseWikiBootstrap();
    expect(localStorage.getItem(THEME_EXPERIMENT_STORAGE_KEY)).toBe("wiki");

    localStorage.setItem(VISUAL_STYLE_STORAGE_KEY, "fun");
    runDoseWikiBootstrap();

    expect(document.documentElement.dataset.visualStyle).toBe("fun");
    expect(localStorage.getItem(THEME_EXPERIMENT_STORAGE_KEY)).toBe("wiki");
  });

  it("skips randomization on /embed/replications, /dev routes, webdriver browsers, storage errors, and Effect Index", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.8);

    history.replaceState({}, "", "/embed/replications");
    runDoseWikiBootstrap();
    expect(document.documentElement.dataset.visualStyle).toBe("fun");
    expect(localStorage.getItem(THEME_EXPERIMENT_STORAGE_KEY)).toBeNull();

    resetDocument();
    history.replaceState({}, "", "/dev/articles");
    runDoseWikiBootstrap();
    expect(document.documentElement.dataset.visualStyle).toBe("fun");
    expect(localStorage.getItem(THEME_EXPERIMENT_STORAGE_KEY)).toBeNull();

    resetDocument();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota exceeded", "QuotaExceededError");
    });
    runDoseWikiBootstrap();
    expect(document.documentElement.dataset.visualStyle).toBe("fun");

    vi.restoreAllMocks();
    resetDocument();
    vi.spyOn(Math, "random").mockReturnValue(0.8);
    new Function(buildThemeBootstrapScript(SITE_FLAVOR_CONFIGS.effectindex))();
    expect(document.documentElement.dataset.visualStyle).toBe("pro");
    expect(localStorage.getItem(THEME_EXPERIMENT_STORAGE_KEY)).toBeNull();
  });

  it("rolls back a newly created experiment assignment if writing the visual-style key fails, while preserving a pre-existing assignment", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.8);
    const originalSetItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === VISUAL_STYLE_STORAGE_KEY) {
        throw new DOMException("quota exceeded", "QuotaExceededError");
      }
      return originalSetItem.call(this, key, value);
    });

    // Newly created assignment rolls back cleanly.
    runDoseWikiBootstrap();
    expect(document.documentElement.dataset.visualStyle).toBe("fun");
    expect(localStorage.getItem(VISUAL_STYLE_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(THEME_EXPERIMENT_STORAGE_KEY)).toBeNull();

    // Pre-existing assignment is preserved when only the style write fails.
    originalSetItem.call(localStorage, THEME_EXPERIMENT_STORAGE_KEY, "wiki");
    runDoseWikiBootstrap();
    expect(document.documentElement.dataset.visualStyle).toBe("fun");
    expect(localStorage.getItem(VISUAL_STYLE_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(THEME_EXPERIMENT_STORAGE_KEY)).toBe("wiki");
  });
});

describe("PostHog theme experiment tracking", () => {
  it("enriches outgoing PostHog events with assigned variant, active look, color scheme, and feature flag", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.8);
    runDoseWikiBootstrap();

    const enriched = enrichPostHogEventWithTheme({
      uuid: "test-uuid",
      event: "$pageview",
      properties: { $current_url: "https://dose.wiki/lsd" },
    } as CaptureResult);

    expect(enriched?.properties).toMatchObject({
      $current_url: "https://dose.wiki/lsd",
      theme_exp_v1_assigned: "wiki",
      theme_exp_v1_switched: false,
      visual_style_active: "wiki",
      color_scheme_active: "dark",
      color_scheme_preference: "system",
      [`$feature/${THEME_EXPERIMENT_ID}`]: "wiki",
    });
  });

  it("lets live theme state override stale registered properties on ordinary events while preserving appearance_changed snapshots", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.8);
    runDoseWikiBootstrap();

    // Simulate OS switching from dark to light while preference remains system.
    document.documentElement.dataset.theme = "light";

    const pageleave = enrichPostHogEventWithTheme({
      uuid: "pageleave-uuid",
      event: "$pageleave",
      properties: {
        color_scheme_active: "dark",
        visual_style_active: "wiki",
      },
    } as CaptureResult);

    expect(pageleave?.properties).toMatchObject({
      color_scheme_active: "light",
      color_scheme_preference: "system",
      visual_style_active: "wiki",
    });

    // Queued appearance_changed snapshot is preserved even if DOM later changed.
    const appearanceChanged = enrichPostHogEventWithTheme({
      uuid: "switch-uuid",
      event: APPEARANCE_CHANGED_EVENT,
      properties: {
        axis: "color_scheme",
        from: "system",
        to: "dark",
        color_scheme_active: "dark",
        color_scheme_preference: "dark",
      },
    } as CaptureResult);

    expect(appearanceChanged?.properties).toMatchObject({
      axis: "color_scheme",
      from: "system",
      to: "dark",
      color_scheme_active: "dark",
      color_scheme_preference: "dark",
    });
  });

  it("registers properties and captures one $feature_flag_called exposure for experiment participants only", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.4);
    runDoseWikiBootstrap();

    const { posthog, register, capture } = createMockPostHog();
    attachPostHogThemeTracking(posthog);

    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({
        theme_exp_v1_assigned: "pro",
        visual_style_active: "pro",
        [`$feature/${THEME_EXPERIMENT_ID}`]: "pro",
      }),
    );
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(
      "$feature_flag_called",
      expect.objectContaining({
        $feature_flag: THEME_EXPERIMENT_ID,
        $feature_flag_response: "pro",
        theme_exp_v1_assigned: "pro",
      }),
    );

    // Pre-existing users do not emit an experiment exposure or feature property.
    resetThemeAnalyticsStateForTests();
    resetDocument();
    localStorage.setItem(VISUAL_STYLE_STORAGE_KEY, "fun");
    runDoseWikiBootstrap();
    const existingMock = createMockPostHog();
    attachPostHogThemeTracking(existingMock.posthog);

    expect(existingMock.capture).not.toHaveBeenCalled();
    expect(getThemeAnalyticsProperties()).not.toHaveProperty(`$feature/${THEME_EXPERIMENT_ID}`);
    expect(getThemeAnalyticsProperties().theme_exp_v1_assigned).toBe("existing");
  });

  it("queues early appearance switches before PostHog loads and captures live switches afterwards", async () => {
    const user = userEvent.setup();
    vi.spyOn(Math, "random").mockReturnValue(0.0);
    runDoseWikiBootstrap();

    render(
      <ThemeProvider initialColorScheme="dark" initialVisualStyle="fun">
        <ThemeControlsHarness />
      </ThemeProvider>,
    );

    // Switch before PostHog lazy-loads: queued until attachPostHogThemeTracking runs.
    await user.click(screen.getByRole("button", { name: "Switch to Wiki" }));

    const { posthog, register, capture } = createMockPostHog();
    act(() => {
      attachPostHogThemeTracking(posthog);
    });

    expect(capture).toHaveBeenCalledWith(
      "$feature_flag_called",
      expect.objectContaining({
        $feature_flag: THEME_EXPERIMENT_ID,
        $feature_flag_response: "fun",
      }),
    );
    expect(capture).toHaveBeenCalledWith(
      APPEARANCE_CHANGED_EVENT,
      expect.objectContaining({
        axis: "visual_style",
        from: "fun",
        to: "wiki",
        theme_exp_v1_assigned: "fun",
        theme_exp_v1_switched: true,
        visual_style_active: "wiki",
      }),
    );

    // Subsequent switch after PostHog attaches captures immediately and refreshes super properties.
    await user.click(screen.getByRole("button", { name: "Switch to Light" }));
    expect(register).toHaveBeenLastCalledWith(
      expect.objectContaining({
        color_scheme_preference: "light",
        color_scheme_active: "light",
      }),
    );
    expect(capture).toHaveBeenLastCalledWith(
      APPEARANCE_CHANGED_EVENT,
      expect.objectContaining({
        axis: "color_scheme",
        from: "system",
        to: "light",
        color_scheme_preference: "light",
        color_scheme_active: "light",
      }),
    );
  });
});
