import sheetsManifest from "./appearanceSheets.generated.json";
import { CHROMA_STYLESHEET_SELECTOR } from "./appearanceChroma";
import type { ColorScheme, VisualStyle } from "@/theme";

const LIGHT_MODE_STYLESHEET_ROUTE = "/theme-light-mode.css"
const PRO_THEME_STYLESHEET_ROUTE = "/pro-theme.css"
const WIKI_THEME_STYLESHEET_ROUTE = "/wiki-theme.css"

export const LIGHT_MODE_STYLESHEET_HREF = `${LIGHT_MODE_STYLESHEET_ROUTE}?v=${sheetsManifest.versions.lightMode}`;
export const PRO_THEME_STYLESHEET_HREF = `${PRO_THEME_STYLESHEET_ROUTE}?v=${sheetsManifest.versions.proTheme}`;
export const WIKI_THEME_STYLESHEET_HREF = `${WIKI_THEME_STYLESHEET_ROUTE}?v=${sheetsManifest.versions.wikiTheme}`;

export const LIGHT_MODE_STYLESHEET_REQUIRED = !sheetsManifest.empty.lightMode;
export const PRO_THEME_STYLESHEET_REQUIRED = !sheetsManifest.empty.proTheme;
export const WIKI_THEME_STYLESHEET_REQUIRED = !sheetsManifest.empty.wikiTheme;

export const LIGHT_MODE_STYLESHEET_LINK_ID = "theme-light-mode";
export const PRO_THEME_STYLESHEET_LINK_ID = "pro-theme";
export const WIKI_THEME_STYLESHEET_LINK_ID = "wiki-theme";

/** A new sheet goes before the first element matching its anchor, so later layers keep winning. */
export const LIGHT_MODE_STYLESHEET_ANCHOR = `#${PRO_THEME_STYLESHEET_LINK_ID}, #${WIKI_THEME_STYLESHEET_LINK_ID}, ${CHROMA_STYLESHEET_SELECTOR}`;
const VISUAL_STYLE_STYLESHEET_ANCHOR = CHROMA_STYLESHEET_SELECTOR;

export type AppearanceStylesheet = {
  readonly id: string;
  readonly href: string;
  readonly anchor: string;
  readonly blocksFirstPaint: boolean;
};

export const VISUAL_STYLE_STYLESHEETS: Readonly<Record<VisualStyle, AppearanceStylesheet | null>> = {
  fun: null,
  pro: PRO_THEME_STYLESHEET_REQUIRED
    ? {
        id: PRO_THEME_STYLESHEET_LINK_ID,
        href: PRO_THEME_STYLESHEET_HREF,
        anchor: VISUAL_STYLE_STYLESHEET_ANCHOR,
        blocksFirstPaint: false,
      }
    : null,
  wiki: WIKI_THEME_STYLESHEET_REQUIRED
    ? {
        id: WIKI_THEME_STYLESHEET_LINK_ID,
        href: WIKI_THEME_STYLESHEET_HREF,
        anchor: VISUAL_STYLE_STYLESHEET_ANCHOR,
        blocksFirstPaint: true,
      }
    : null,
};

function ensureAppearanceStylesheet(
  id: string,
  href: string,
  anchor: string,
): HTMLLinkElement {
  const existing = document.getElementById(id);
  if (existing instanceof HTMLLinkElement) {
    return existing;
  }
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = href;
  link.addEventListener(
    "error",
    () => {
      if (link.parentNode) link.remove();
    },
    { once: true },
  );
  const before = document.querySelector(anchor);
  document.head.insertBefore(link, before?.parentNode === document.head ? before : null);
  return link;
}

export function ensureColorSchemeStylesheet(colorScheme: ColorScheme): HTMLLinkElement | null {
  if (colorScheme !== "light" || !LIGHT_MODE_STYLESHEET_REQUIRED) {
    return null;
  }
  return ensureAppearanceStylesheet(
    LIGHT_MODE_STYLESHEET_LINK_ID,
    LIGHT_MODE_STYLESHEET_HREF,
    LIGHT_MODE_STYLESHEET_ANCHOR,
  );
}

export function ensureVisualStyleStylesheet(visualStyle: VisualStyle): HTMLLinkElement | null {
  const sheet = VISUAL_STYLE_STYLESHEETS[visualStyle];
  if (!sheet) {
    return null;
  }
  return ensureAppearanceStylesheet(sheet.id, sheet.href, sheet.anchor);
}

export function whenStylesheetLoaded(link: HTMLLinkElement): Promise<boolean> {
  if (link.sheet) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const onLoad = () => {
      link.removeEventListener("load", onLoad);
      link.removeEventListener("error", onError);
      resolve(true);
    };
    const onError = () => {
      link.removeEventListener("load", onLoad);
      link.removeEventListener("error", onError);
      resolve(false);
    };
    link.addEventListener("load", onLoad);
    link.addEventListener("error", onError);
  });
}
