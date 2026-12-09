import sheetsManifest from "./appearanceSheets.generated.json";
import { CHROMA_STYLESHEET_LINK_ID } from "./appearanceChroma";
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

export const LIGHT_MODE_STYLESHEET_ANCHOR_IDS: readonly string[] = [
  PRO_THEME_STYLESHEET_LINK_ID,
  WIKI_THEME_STYLESHEET_LINK_ID,
  CHROMA_STYLESHEET_LINK_ID,
];
export const PRO_THEME_STYLESHEET_ANCHOR_IDS: readonly string[] = [CHROMA_STYLESHEET_LINK_ID];
export const WIKI_THEME_STYLESHEET_ANCHOR_IDS: readonly string[] = [CHROMA_STYLESHEET_LINK_ID];

export type AppearanceStylesheet = {
  readonly id: string;
  readonly href: string;
  readonly anchorIds: readonly string[];
  readonly blocksFirstPaint: boolean;
};

export const VISUAL_STYLE_STYLESHEETS: Readonly<Record<VisualStyle, AppearanceStylesheet | null>> = {
  fun: null,
  pro: PRO_THEME_STYLESHEET_REQUIRED
    ? {
        id: PRO_THEME_STYLESHEET_LINK_ID,
        href: PRO_THEME_STYLESHEET_HREF,
        anchorIds: PRO_THEME_STYLESHEET_ANCHOR_IDS,
        blocksFirstPaint: false,
      }
    : null,
  wiki: WIKI_THEME_STYLESHEET_REQUIRED
    ? {
        id: WIKI_THEME_STYLESHEET_LINK_ID,
        href: WIKI_THEME_STYLESHEET_HREF,
        anchorIds: WIKI_THEME_STYLESHEET_ANCHOR_IDS,
        blocksFirstPaint: true,
      }
    : null,
};

function ensureAppearanceStylesheet(
  id: string,
  href: string,
  anchorIds: readonly string[],
): HTMLLinkElement {
  const existing = document.getElementById(id);
  if (existing instanceof HTMLLinkElement) {
    return existing;
  }
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = href;
  let anchor: HTMLElement | null = null;
  for (const anchorId of anchorIds) {
    anchor = document.getElementById(anchorId);
    if (anchor) break;
  }
  document.head.insertBefore(link, anchor);
  return link;
}

export function ensureColorSchemeStylesheet(colorScheme: ColorScheme): HTMLLinkElement | null {
  if (colorScheme !== "light" || !LIGHT_MODE_STYLESHEET_REQUIRED) {
    return null;
  }
  return ensureAppearanceStylesheet(
    LIGHT_MODE_STYLESHEET_LINK_ID,
    LIGHT_MODE_STYLESHEET_HREF,
    LIGHT_MODE_STYLESHEET_ANCHOR_IDS,
  );
}

export function ensureVisualStyleStylesheet(visualStyle: VisualStyle): HTMLLinkElement | null {
  const sheet = VISUAL_STYLE_STYLESHEETS[visualStyle];
  if (!sheet) {
    return null;
  }
  return ensureAppearanceStylesheet(sheet.id, sheet.href, sheet.anchorIds);
}

export function whenStylesheetLoaded(link: HTMLLinkElement): Promise<void> {
  if (link.sheet) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const settle = () => {
      link.removeEventListener("load", settle);
      link.removeEventListener("error", settle);
      resolve();
    };
    link.addEventListener("load", settle);
    link.addEventListener("error", settle);
  });
}
