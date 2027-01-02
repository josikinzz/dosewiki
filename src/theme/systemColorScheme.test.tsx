// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { THEME_BOOTSTRAP_CSP_HASHES } from "@server/next/cspObservationPolicy";
import { SITE_FLAVOR_CONFIGS } from "@/config/siteFlavor";
import { ThemeProvider, useTheme } from "@/context/ThemeContext";
import { AppearancePanel } from "@/features/appearance/AppearancePanel";
import {
  APPEARANCE_META_COLORS,
  buildThemeBootstrapScript,
  COLOR_SCHEME_STORAGE_KEY,
  THEME_META_ID,
  type ColorScheme,
} from "@/theme";

type MockSystemScheme = ColorScheme | "none";

function installMatchMedia(initial: MockSystemScheme) {
  let scheme: MockSystemScheme = initial;
  const listeners = new Map<string, Set<() => void>>();

  const notify = (query: string) => {
    for (const listener of listeners.get(query) ?? []) {
      listener();
    }
  };

  vi.stubGlobal("matchMedia", (query: string) => {
    return {
      media: query,
      get matches() {
        return query === "(prefers-color-scheme: light)"
          ? scheme === "light"
          : query === "(prefers-color-scheme: dark)"
            ? scheme === "dark"
            : false;
      },
      addEventListener: (_event: string, listener: () => void) => {
        const set = listeners.get(query) ?? new Set();
        set.add(listener);
        listeners.set(query, set);
      },
      removeEventListener: (_event: string, listener: () => void) => {
        listeners.get(query)?.delete(listener);
      },
    };
  });

  return {
    setScheme(next: MockSystemScheme) {
      scheme = next;
      notify("(prefers-color-scheme: light)");
      notify("(prefers-color-scheme: dark)");
    },
  };
}

function seedLoadedStylesheet(id: string) {
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  Object.defineProperty(link, "sheet", { configurable: true, value: {} });
  document.head.appendChild(link);
}

function resetDocument() {
  document.head.innerHTML = `<meta id="${THEME_META_ID}" name="theme-color" content="#000000" />`;
  for (const name of [...document.documentElement.getAttributeNames()]) {
    document.documentElement.removeAttribute(name);
  }
  document.documentElement.removeAttribute("style");
  localStorage.clear();
}

function ThemeObserver() {
  const { colorScheme, colorSchemePreference } = useTheme();
  return (
    <output data-testid="theme-state">
      {colorSchemePreference}:{colorScheme}
    </output>
  );
}

beforeEach(() => {
  vi.stubGlobal("CSS", { supports: () => true });
  resetDocument();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("theme bootstrap pre-paint system color scheme", () => {
  it("matches the pinned CSP hashes for both DoseWiki and Effect Index", () => {
    for (const flavor of ["dosewiki", "effectindex"] as const) {
      const script = buildThemeBootstrapScript(SITE_FLAVOR_CONFIGS[flavor]);
      const digest = `'sha256-${createHash("sha256").update(script).digest("base64")}'`;
      expect(THEME_BOOTSTRAP_CSP_HASHES[flavor]).toBe(digest);
    }
  });

  it("defaults first-time DoseWiki visitors to OS light before paint", () => {
    installMatchMedia("light");
    vi.spyOn(Math, "random").mockReturnValue(0);
    new Function(buildThemeBootstrapScript(SITE_FLAVOR_CONFIGS.dosewiki))();

    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.style.colorScheme).toBe("light");
    expect(document.getElementById(THEME_META_ID)?.getAttribute("content")).toBe(
      APPEARANCE_META_COLORS.fun.light,
    );
    const blockingIds = [
      ...document.head.querySelectorAll('link[rel="stylesheet"][blocking="render"]'),
    ].map((link) => link.id);
    expect(blockingIds).toEqual(["theme-light-mode", "appearance-chroma-fun-light"]);
  });

  it("defaults first-time DoseWiki visitors to OS dark with baked defaults", () => {
    installMatchMedia("dark");
    vi.spyOn(Math, "random").mockReturnValue(0);
    new Function(buildThemeBootstrapScript(SITE_FLAVOR_CONFIGS.dosewiki))();

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(document.documentElement.dataset.chroma).toBe("default");
    expect(document.head.querySelectorAll('link[rel="stylesheet"]')).toHaveLength(0);
    expect(document.getElementById(THEME_META_ID)?.getAttribute("content")).toBe(
      APPEARANCE_META_COLORS.fun.dark,
    );
  });

  it("defaults first-time Effect Index visitors to OS dark before paint", () => {
    installMatchMedia("dark");
    new Function(buildThemeBootstrapScript(SITE_FLAVOR_CONFIGS.effectindex))();

    expect(document.documentElement.dataset.visualStyle).toBe("pro");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(document.getElementById(THEME_META_ID)?.getAttribute("content")).toBe(
      APPEARANCE_META_COLORS.pro.dark,
    );
  });

  it("falls back to each flavor's default when OS exposes no preference", () => {
    installMatchMedia("none");
    new Function(buildThemeBootstrapScript(SITE_FLAVOR_CONFIGS.dosewiki))();
    expect(document.documentElement.dataset.theme).toBe("dark");

    resetDocument();
    new Function(buildThemeBootstrapScript(SITE_FLAVOR_CONFIGS.effectindex))();
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("still follows OS preference when localStorage throws", () => {
    installMatchMedia("light");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    new Function(buildThemeBootstrapScript(SITE_FLAVOR_CONFIGS.dosewiki))();

    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("preserves explicit stored light/dark choices over OS preference", () => {
    installMatchMedia("light");
    localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, "dark");
    new Function(buildThemeBootstrapScript(SITE_FLAVOR_CONFIGS.dosewiki))();
    expect(document.documentElement.dataset.theme).toBe("dark");

    resetDocument();
    installMatchMedia("dark");
    localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, "light");
    new Function(buildThemeBootstrapScript(SITE_FLAVOR_CONFIGS.effectindex))();
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("respects locked color scheme policies", () => {
    installMatchMedia("light");
    localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, "light");
    new Function(
      buildThemeBootstrapScript({
        ...SITE_FLAVOR_CONFIGS.dosewiki,
        showColorSchemeToggle: false,
      }),
    )();
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("removes failed bootstrap-created stylesheet links so post-hydration switches can retry", () => {
    installMatchMedia("light");
    new Function(buildThemeBootstrapScript(SITE_FLAVOR_CONFIGS.dosewiki))();

    const lightSheet = document.getElementById("theme-light-mode") as HTMLLinkElement;
    expect(lightSheet).not.toBeNull();
    lightSheet.dispatchEvent(new Event("error"));
    expect(document.getElementById("theme-light-mode")).toBeNull();
  });

  it("honors ?theme= on /embed/replications before paint without reading site localStorage", () => {
    installMatchMedia("light");
    localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, "light");
    history.replaceState({}, "", "/embed/replications?theme=dark");
    try {
      new Function(buildThemeBootstrapScript(SITE_FLAVOR_CONFIGS.dosewiki))();
      expect(document.documentElement.dataset.theme).toBe("dark");
      expect(document.documentElement.dataset.chroma).toBe("default");

      resetDocument();
      history.replaceState({}, "", "/embed/replications");
      localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, "dark");
      new Function(buildThemeBootstrapScript(SITE_FLAVOR_CONFIGS.dosewiki))();
      expect(document.documentElement.dataset.theme).toBe("light");
    } finally {
      history.replaceState({}, "", "/");
    }
  });
});

describe("ThemeProvider + AppearancePanel system color scheme runtime", () => {
  it("defaults to System without writing localStorage and live-updates on OS changes", () => {
    const media = installMatchMedia("light");
    // Simulate pre-paint bootstrap having painted light mode before hydration.
    document.documentElement.dataset.theme = "light";
    document.documentElement.dataset.visualStyle = "fun";

    render(
      <ThemeProvider initialColorScheme="dark" initialVisualStyle="fun">
        <ThemeObserver />
        <AppearancePanel
          showVisualStyle
          showColorScheme
          showSurface={false}
          showAccent={false}
          showFont={false}
        />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("theme-state")).toHaveTextContent("system:light");
    expect(screen.getByRole("radio", { name: "System" })).toHaveAttribute("aria-checked", "true");
    expect(localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBeNull();
    expect(document.documentElement.dataset.theme).toBe("light");

    act(() => {
      media.setScheme("dark");
    });

    expect(screen.getByTestId("theme-state")).toHaveTextContent("system:dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(document.getElementById(THEME_META_ID)?.getAttribute("content")).toBe(
      APPEARANCE_META_COLORS.fun.dark,
    );
    expect(localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBeNull();
  });

  it("persists explicit Dark/Light/System choices and stops OS updates when pinned", async () => {
    const user = userEvent.setup();
    const media = installMatchMedia("dark");

    render(
      <ThemeProvider initialColorScheme="dark" initialVisualStyle="fun">
        <ThemeObserver />
        <AppearancePanel
          showVisualStyle={false}
          showColorScheme
          showSurface={false}
          showAccent={false}
          showFont={false}
        />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("theme-state")).toHaveTextContent("system:dark");

    await user.click(screen.getByRole("radio", { name: "Light" }));
    expect(screen.getByTestId("theme-state")).toHaveTextContent("light:light");
    expect(localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBe("light");

    act(() => {
      media.setScheme("dark");
    });
    expect(screen.getByTestId("theme-state")).toHaveTextContent("light:light");

    await user.click(screen.getByRole("radio", { name: "System" }));
    expect(screen.getByTestId("theme-state")).toHaveTextContent("system:dark");
    expect(localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBe("system");

    act(() => {
      media.setScheme("light");
    });
    expect(screen.getByTestId("theme-state")).toHaveTextContent("system:light");
  });

  it("hydrates previously stored explicit preference on return visits", () => {
    installMatchMedia("light");
    seedLoadedStylesheet("pro-theme");
    localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, "dark");

    render(
      <ThemeProvider initialColorScheme="light" initialVisualStyle="pro">
        <ThemeObserver />
        <AppearancePanel
          showVisualStyle={false}
          showColorScheme
          showSurface={false}
          showAccent={false}
          showFont={false}
        />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("theme-state")).toHaveTextContent("dark:dark");
    expect(screen.getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("follows OS preference on Effect Index defaults and falls back to light when OS has no preference", () => {
    const media = installMatchMedia("none");
    seedLoadedStylesheet("theme-light-mode");
    seedLoadedStylesheet("pro-theme");

    render(
      <ThemeProvider
        initialColorScheme="light"
        initialVisualStyle="pro"
        isVisualStyleLocked
        isSurfaceLocked
        isAccentLocked
        isFontLocked
      >
        <ThemeObserver />
        <AppearancePanel
          showVisualStyle={false}
          showColorScheme
          showSurface={false}
          showAccent={false}
          showFont={false}
        />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("theme-state")).toHaveTextContent("system:light");
    expect(screen.getByRole("radio", { name: "System" })).toHaveAttribute("aria-checked", "true");

    act(() => {
      media.setScheme("dark");
    });
    expect(screen.getByTestId("theme-state")).toHaveTextContent("system:dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("keeps baked Fun dark palette intact until both light sheets finish loading on live OS switch", async () => {
    const media = installMatchMedia("dark");
    document.documentElement.dataset.theme = "dark";
    document.documentElement.dataset.visualStyle = "fun";
    document.documentElement.dataset.chroma = "default";

    render(
      <ThemeProvider initialColorScheme="dark" initialVisualStyle="fun">
        <ThemeObserver />
      </ThemeProvider>,
    );

    act(() => {
      media.setScheme("light");
    });

    const lightSheet = document.getElementById("theme-light-mode") as HTMLLinkElement;
    const chromaSheet = document.getElementById("appearance-chroma-fun-light") as HTMLLinkElement;
    expect(lightSheet).not.toBeNull();
    expect(chromaSheet).not.toBeNull();

    // Chroma sheet finishes first while light theme sheet is still in flight.
    await act(async () => {
      Object.defineProperty(chromaSheet, "sheet", { configurable: true, value: {} });
      chromaSheet.dispatchEvent(new Event("load"));
      await Promise.resolve();
    });
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.dataset.chroma).toBe("default");

    // Once both sheets have loaded, theme and chroma commit atomically.
    await act(async () => {
      Object.defineProperty(lightSheet, "sheet", { configurable: true, value: {} });
      lightSheet.dispatchEvent(new Event("load"));
      await Promise.resolve();
    });
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.dataset.chroma).toBe("");
  });

  it("removes failed stylesheet links so a later theme switch can retry and succeed", async () => {
    const media = installMatchMedia("dark");
    document.documentElement.dataset.theme = "dark";
    document.documentElement.dataset.visualStyle = "fun";
    document.documentElement.dataset.chroma = "default";

    render(
      <ThemeProvider initialColorScheme="dark" initialVisualStyle="fun">
        <ThemeObserver />
      </ThemeProvider>,
    );

    act(() => {
      media.setScheme("light");
    });
    const failedLightSheet = document.getElementById("theme-light-mode") as HTMLLinkElement;
    const chromaSheet = document.getElementById("appearance-chroma-fun-light") as HTMLLinkElement;
    await act(async () => {
      failedLightSheet.dispatchEvent(new Event("error"));
      Object.defineProperty(chromaSheet, "sheet", { configurable: true, value: {} });
      chromaSheet.dispatchEvent(new Event("load"));
      await Promise.resolve();
    });
    expect(document.getElementById("theme-light-mode")).toBeNull();
    expect(document.documentElement.dataset.theme).toBe("dark");

    act(() => {
      media.setScheme("dark");
    });
    act(() => {
      media.setScheme("light");
    });
    const retriedLightSheet = document.getElementById("theme-light-mode") as HTMLLinkElement;
    expect(retriedLightSheet).not.toBeNull();
    await act(async () => {
      Object.defineProperty(retriedLightSheet, "sheet", { configurable: true, value: {} });
      retriedLightSheet.dispatchEvent(new Event("load"));
      await Promise.resolve();
    });
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("updates all matching theme-color meta tags in place without removing React-owned nodes", () => {
    installMatchMedia("light");
    const reactOwnedMeta = document.createElement("meta");
    reactOwnedMeta.id = THEME_META_ID;
    reactOwnedMeta.name = "theme-color";
    reactOwnedMeta.content = "#000000";
    document.head.appendChild(reactOwnedMeta);
    seedLoadedStylesheet("theme-light-mode");
    seedLoadedStylesheet("appearance-chroma-fun-light");

    render(
      <ThemeProvider initialColorScheme="dark" initialVisualStyle="fun">
        <ThemeObserver />
      </ThemeProvider>,
    );

    const metas = [...document.head.querySelectorAll('meta[name="theme-color"]')];
    expect(metas).toHaveLength(2);
    expect(metas.map((meta) => meta.getAttribute("content"))).toEqual([
      APPEARANCE_META_COLORS.fun.light,
      APPEARANCE_META_COLORS.fun.light,
    ]);
    expect(reactOwnedMeta.parentNode).toBe(document.head);
  });
});
