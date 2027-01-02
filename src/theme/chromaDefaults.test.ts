// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SITE_FLAVOR_CONFIGS } from "@/config/siteFlavor";
import {
  buildThemeBootstrapScript,
  COLOR_SCHEME_STORAGE_KEY,
  FONT_STORAGE_KEY,
  isFontPreference,
  SURFACE_CHROMA_STORAGE_KEY,
  VISUAL_STYLE_STORAGE_KEY,
} from "@/theme";
import { DEFAULT_APPEARANCE_COLORS, isBakedChromaDefault } from "./appearanceChroma";
import { buildChromaDefaultsStylesheet, CHROMA_DEFAULTS_STYLESHEET_PATH } from "./chromaStylesheet";

beforeEach(() => {
  vi.stubGlobal("CSS", { supports: () => true });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  document.head.innerHTML = "";
  for (const name of [...document.documentElement.getAttributeNames()]) document.documentElement.removeAttribute(name);
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const runBootstrap = () => new Function(buildThemeBootstrapScript(SITE_FLAVOR_CONFIGS.dosewiki))();
const chromaLinks = () => [...document.head.querySelectorAll('link[id^="appearance-chroma-"]')];

it("keeps the generated Fun dark defaults block current and fully resolved", () => {
  const generated = readFileSync(CHROMA_DEFAULTS_STYLESHEET_PATH, "utf8");
  expect(generated).toBe(buildChromaDefaultsStylesheet());
  const body = generated.slice(generated.indexOf("{"));
  expect(body).not.toMatch(/var\(|\(from\s|calc\(/);
  expect(generated).toContain('html[data-chroma="default"]:not([data-surface])[data-theme="dark"]');
});

it("bakes only Fun dark at exactly its default coordinates", () => {
  const { surfaceLevel, accentLevel, surfaceHue, accentHue } = DEFAULT_APPEARANCE_COLORS.fun.dark;
  expect(isBakedChromaDefault("fun", "dark", surfaceLevel, accentLevel, surfaceHue, accentHue)).toBe(true);
  expect(isBakedChromaDefault("fun", "light", surfaceLevel, accentLevel, surfaceHue, accentHue)).toBe(false);
  expect(isBakedChromaDefault("pro", "dark", surfaceLevel, accentLevel, surfaceHue, accentHue)).toBe(false);
  expect(isBakedChromaDefault("fun", "dark", 0.1, accentLevel, surfaceHue, accentHue)).toBe(false);
  expect(isBakedChromaDefault("fun", "dark", surfaceLevel, accentLevel, surfaceHue, accentHue + 1)).toBe(false);
  expect(isBakedChromaDefault("fun", "dark", null, accentLevel, surfaceHue, accentHue)).toBe(false);
});

it("paints a default Fun dark reader with no chroma sheet before first paint", () => {
  localStorage.setItem(VISUAL_STYLE_STORAGE_KEY, "fun");
  runBootstrap();
  expect(document.documentElement.dataset.chroma).toBe("default");
  expect(chromaLinks()).toHaveLength(0);
});

it("blocks first paint on the look's sheet once a reader moves off the defaults", () => {
  localStorage.setItem(VISUAL_STYLE_STORAGE_KEY, "fun");
  localStorage.setItem(`${SURFACE_CHROMA_STORAGE_KEY}-fun`, "0.4");
  runBootstrap();
  expect(document.documentElement.dataset.chroma).toBe("");
  expect(chromaLinks().map((link) => [link.id, link.getAttribute("blocking")])).toEqual([
    ["appearance-chroma-fun-dark", "render"],
  ]);
});

it("blocks first paint on another look's sheet at that look's defaults", () => {
  localStorage.setItem(VISUAL_STYLE_STORAGE_KEY, "pro");
  runBootstrap();
  expect(document.documentElement.dataset.chroma).toBe("");
  expect(chromaLinks().map((link) => link.id)).toEqual(["appearance-chroma-pro-dark"]);
});

it.each(["light", "dark"])("loads Wiki before its %s palette on the first paint", (scheme) => {
  localStorage.setItem(VISUAL_STYLE_STORAGE_KEY, "wiki");
  localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, scheme);
  localStorage.setItem(`${SURFACE_CHROMA_STORAGE_KEY}-wiki`, "0.4");
  runBootstrap();

  const sheets = document.head.querySelectorAll('link[rel="stylesheet"][blocking="render"]');
  expect([...sheets].map((link) => link.id)).toEqual([
    ...(scheme === "light" ? ["theme-light-mode"] : []),
    "wiki-theme",
    `appearance-chroma-wiki-${scheme}`,
  ]);
  expect(document.documentElement.style.getPropertyValue("--dw-surface-level")).toBe("0.4");
});

it("accepts and pre-paints the Wiki serif font option", () => {
  expect(isFontPreference("serif")).toBe(true);
  localStorage.setItem(FONT_STORAGE_KEY, "serif");
  runBootstrap();
  expect(document.documentElement.dataset.font).toBe("serif");
});
