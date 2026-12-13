#!/usr/bin/env bun
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { argv, cwd, exit, stderr, stdout } from "node:process";
import { Resvg } from "@resvg/resvg-js";
import { iconBody } from "../../lib/josieIconMarkup";
import { buildHomeQuickLinks } from "../../src/app/_components/homeQuickLinks";
import { SITE_FLAVOR_CONFIGS } from "../../src/config/siteFlavor";

export const HOME_TILE_GLYPH_METRICS_PATH =
  "src/app/_components/homeTileGlyphMetrics.generated.json";

const RASTER_WIDTH = 1024;
const INK_ALPHA = 8;
const DECIMALS = 3;

type GlyphMetrics = { scale: number; dx: number; dy: number };

function round(value: number): number {
  return Number(value.toFixed(DECIMALS));
}

function measure(name: string): GlyphMetrics {
  const width = RASTER_WIDTH;
  const height = RASTER_WIDTH;
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 24 24" color="#000">${iconBody(name)}</svg>`;
  const image = new Resvg(markup, { background: "rgba(0,0,0,0)" }).render();
  const pixels = image.pixels;

  let minX = image.width;
  let minY = image.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      if (pixels[(y * image.width + x) * 4 + 3] < INK_ALPHA) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) {
    throw new Error(`${name} rendered no ink; its markup is not what this script expects.`);
  }

  const fill = Math.max(maxX - minX + 1, maxY - minY + 1) / RASTER_WIDTH;
  const offsetX = (minX + maxX + 1) / (2 * width) - 0.5;
  const offsetY = (minY + maxY + 1) / (2 * height) - 0.5;

  stdout.write(`${name}: fill ${fill.toFixed(3)}\n`);
  return { scale: round(1 / fill), dx: round(-offsetX), dy: round(-offsetY) };
}

const names = [
  ...new Set(
    Object.values(SITE_FLAVOR_CONFIGS).flatMap((config) =>
      buildHomeQuickLinks(config).map((link) => link.icon),
    ),
  ),
].sort();

const metrics: Record<string, GlyphMetrics> = {};
for (const name of names) {
  metrics[name] = measure(name);
}
const output = `${JSON.stringify(metrics, null, 2)}\n`;

const checkOnly = argv.includes("--check");
let current: string | null = null;
try {
  current = readFileSync(resolve(cwd(), HOME_TILE_GLYPH_METRICS_PATH), "utf8");
} catch {
  current = null;
}

if (current === output) {
  stdout.write(`${HOME_TILE_GLYPH_METRICS_PATH} is up to date.\n`);
  exit(0);
}
if (checkOnly) {
  stderr.write(`${HOME_TILE_GLYPH_METRICS_PATH} is stale. Run: npm run generate:home-tile-glyphs\n`);
  exit(1);
}
writeFileSync(resolve(cwd(), HOME_TILE_GLYPH_METRICS_PATH), output, "utf8");
stdout.write(`Wrote ${HOME_TILE_GLYPH_METRICS_PATH}.\n`);
exit(0);
