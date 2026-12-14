#!/usr/bin/env bun
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { argv, cwd, exit, stderr, stdout } from "node:process";
import tailwind from "@tailwindcss/postcss";
import postcss from "postcss";

// Each public sheet concatenates its sources in cascade order.
const APPEARANCE_SHEET_SOURCES = {
  proTheme: ["src/styles/pro-theme.css"],
  wikiTheme: ["src/styles/wiki-theme.css"],
  lightMode: ["src/styles/theme-light-mode.css", "src/styles/surface-tokens-light.generated.css"],
} as const;

const APPEARANCE_SHEET_COPIES = {
  proTheme: "public/pro-theme.css",
  wikiTheme: "public/wiki-theme.css",
  lightMode: "public/theme-light-mode.css",
} as const;

const APPEARANCE_SHEETS_MANIFEST_PATH = "src/theme/appearanceSheets.generated.json";

// These rules used to ship in the main bundle, so they get the same Tailwind
// pass: minified, with each color-mix() custom property split into a plain
// fallback and an @supports override. The empty @theme makes Tailwind run it.
const COMPILED_SHEETS: ReadonlySet<keyof typeof APPEARANCE_SHEET_SOURCES> = new Set(["lightMode"]);

async function compileLikeMainBundle(css: string, from: string): Promise<string> {
  const result = await postcss([tailwind({ optimize: { minify: true } })]).process(`@theme {}\n${css}`, {
    from: resolve(cwd(), from),
  });
  return `${result.css.replace(/^\/\*! tailwindcss [^*]*\*\/\n?/, "")}\n`;
}

async function buildAppearanceSheetArtifacts(): Promise<{ path: string; content: string }[]> {
  const versions: Record<string, string> = {};
  const empty: Record<string, boolean> = {};
  const artifacts: { path: string; content: string }[] = [];

  for (const key of Object.keys(APPEARANCE_SHEET_SOURCES) as (keyof typeof APPEARANCE_SHEET_SOURCES)[]) {
    const sources = APPEARANCE_SHEET_SOURCES[key];
    const authored = sources.map((source) => readFileSync(resolve(cwd(), source), "utf8")).join("\n");
    const css = COMPILED_SHEETS.has(key) ? await compileLikeMainBundle(authored, sources[0]) : authored;
    versions[key] = createHash("sha256").update(css).digest("hex").slice(0, 8);
    empty[key] = css.trim() === "";
    artifacts.push({ path: APPEARANCE_SHEET_COPIES[key], content: css });
  }

  artifacts.push({
    path: APPEARANCE_SHEETS_MANIFEST_PATH,
    content: `${JSON.stringify({ versions, empty }, null, 2)}\n`,
  });

  return artifacts;
}

const checkOnly = argv.includes("--check");
let stale = false;

for (const { path, content } of await buildAppearanceSheetArtifacts()) {
  let current: string | null = null;
  try {
    current = readFileSync(resolve(cwd(), path), "utf8");
  } catch {
    current = null;
  }
  if (current === content) {
    stdout.write(`${path} is up to date.\n`);
    continue;
  }
  stale = true;
  if (checkOnly) {
    stderr.write(`${path} is stale. Run: npm run generate:appearance-sheets\n`);
  } else {
    writeFileSync(resolve(cwd(), path), content, "utf8");
    stdout.write(`Wrote ${path}.\n`);
  }
}

exit(checkOnly && stale ? 1 : 0);
