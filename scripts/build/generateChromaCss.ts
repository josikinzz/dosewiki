#!/usr/bin/env bun
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { argv, cwd, exit, stderr, stdout } from "node:process";
import {
  CHROMA_DEFAULTS_STYLESHEET_PATH,
  CHROMA_SHEET_KEYS,
  buildChromaDefaultsStylesheet,
  buildChromaLevels,
  buildChromaStylesheets,
  chromaStylesheetPath,
} from "../../src/theme/chromaStylesheet";

import {
  WIKI_ACCENT_SEEDS,
  WIKI_STYLESHEET_SOURCE_PATH,
  WIKI_SURFACE_SEEDS,
  wikiSeedProperty,
  wikiTokenProperty,
} from "../../src/theme/wikiPalette";

export const CHROMA_MANIFEST_PATH = "src/theme/appearanceChroma.generated.json";

const wikiSheet = readFileSync(resolve(cwd(), WIKI_STYLESHEET_SOURCE_PATH), "utf8");
const wikiSeedNames = new Set<string>([
  ...WIKI_ACCENT_SEEDS.light,
  ...WIKI_ACCENT_SEEDS.dark,
  ...WIKI_SURFACE_SEEDS.light,
  ...WIKI_SURFACE_SEEDS.dark,
]);
const undeclaredWikiProperties = [...wikiSeedNames]
  .flatMap((name) => [wikiSeedProperty(name), wikiTokenProperty(name)])
  .filter((property) => !wikiSheet.includes(`${property}:`));
if (undeclaredWikiProperties.length > 0) {
  stderr.write(
    `${WIKI_STYLESHEET_SOURCE_PATH} does not declare ${undeclaredWikiProperties.join(", ")}. Every seed named in src/theme/wikiPalette.ts needs its --w-seed-* value and its --w-* alias there.\n`,
  );
  exit(1);
}

const sheets = buildChromaStylesheets();
const versionHash = createHash("sha256");
for (const key of CHROMA_SHEET_KEYS) versionHash.update(sheets[key]);
const manifest = `${JSON.stringify(
  {
    version: versionHash.digest("hex").slice(0, 8),
    levels: buildChromaLevels(),
  },
  null,
  2,
)}\n`;

const checkOnly = argv.includes("--check");
let stale = false;

for (const [path, next] of [
  ...CHROMA_SHEET_KEYS.map((key) => [chromaStylesheetPath(key), sheets[key]] as const),
  [CHROMA_MANIFEST_PATH, manifest] as const,
  [CHROMA_DEFAULTS_STYLESHEET_PATH, buildChromaDefaultsStylesheet()] as const,
]) {
  let current: string | null = null;
  try {
    current = readFileSync(resolve(cwd(), path), "utf8");
  } catch {
    current = null;
  }
  if (current === next) {
    stdout.write(`${path} is up to date.\n`);
    continue;
  }
  stale = true;
  if (checkOnly) {
    stderr.write(`${path} is stale. Run: npm run generate:chroma-css\n`);
  } else {
    writeFileSync(resolve(cwd(), path), next, "utf8");
    stdout.write(`Wrote ${path}.\n`);
  }
}

exit(checkOnly && stale ? 1 : 0);
