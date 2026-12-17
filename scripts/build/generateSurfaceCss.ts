#!/usr/bin/env bun
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { argv, cwd, exit, stderr, stdout } from "node:process";
import { SURFACE_STYLESHEET_PATHS, buildSurfaceStylesheetCss } from "../../src/theme/surfaceStylesheet";

const checkOnly = argv.includes("--check");
let stale = false;
for (const theme of ["dark", "light"] as const) {
  const path = SURFACE_STYLESHEET_PATHS[theme];
  const target = resolve(cwd(), path);
  const next = buildSurfaceStylesheetCss(theme);
  let current: string | null = null;
  try { current = readFileSync(target, "utf8"); } catch { current = null; }
  if (current === next) { stdout.write(`${path} is up to date.\n`); continue; }
  stale = true;
  if (checkOnly) { stderr.write(`${path} is stale. Run: npm run generate:surface-css\n`); continue; }
  writeFileSync(target, next, "utf8");
  stdout.write(`Wrote ${path}.\n`);
}
exit(checkOnly && stale ? 1 : 0);
