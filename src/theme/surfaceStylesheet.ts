import { CHROMA_SUPPORT_PROBE } from "./appearanceChroma";
import funTokenFallbacks from "./surfaceFunTokenFallbacks.generated.json";
import funTokens from "./surfaceFunTokens.generated.json";

export const SURFACE_ATTRIBUTE = "data-surface";

export const SURFACE_STYLESHEET_PATHS = {
  dark: "src/styles/surface-tokens.generated.css",
  light: "src/styles/surface-tokens-light.generated.css",
} as const;

export function surfaceBaseBlockSelector(theme: string): string {
  return `html:not([${SURFACE_ATTRIBUTE}])[data-theme="${theme}"]:where(:not([data-visual-style="pro"])):where(:not([data-visual-style="wiki"]))`;
}

type SchemeTokens = Readonly<Record<string, string>>;

function block(selector: string, declarations: SchemeTokens, indent = ""): string {
  const entries = Object.entries(declarations);
  if (!entries.length) return "";
  const body = entries.map(([key, value]) => `${indent}  ${key}: ${value};`).join("\n");
  return `${indent}${selector} {\n${body}\n${indent}}\n`;
}

function schemeBlocks(selector: string, tokens: SchemeTokens, fallbacks: SchemeTokens): string {
  const recipes = Object.fromEntries(
    Object.keys(fallbacks).filter((key) => key in tokens).map((key) => [key, tokens[key]]),
  );
  const base = block(selector, { ...tokens, ...fallbacks });
  const guarded = block(selector, recipes, "  ");
  return guarded
    ? `${base}\n@supports (color: ${CHROMA_SUPPORT_PROBE}) {\n${guarded}}\n`
    : base;
}

/** Dark tokens ship in the main bundle; light ones join the light-scheme sheet. */
export function buildSurfaceStylesheetCss(theme: "dark" | "light"): string {
  const base = funTokens.orchid as Record<"dark" | "light", SchemeTokens>;
  const fallbacks = funTokenFallbacks.orchid as Record<"dark" | "light", SchemeTokens>;
  const body = schemeBlocks(surfaceBaseBlockSelector(theme), base[theme], fallbacks[theme]);
  return `/* GENERATED FILE. Source: src/theme/surfaces.ts. Regenerate: npm run generate:surface-css */\n\n/* Orchid */\n${body}`;
}
