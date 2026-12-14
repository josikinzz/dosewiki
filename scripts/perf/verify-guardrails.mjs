#!/usr/bin/env node
// Source-level performance guardrails. Runs in verify:checkout on every PR, so
// a change that brings back an eager prefetch, a full catalog in a client
// chunk, an empty prerender, a cold build cache or a fatter blocking asset
// fails before it can reach readers. Budgets live in scripts/perf/budgets.json.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const SOURCE_FILE = /\.(?:tsx?|mjs|js)$/;
const ALIASES = [
  ["@/", "src/"],
  ["@server/", "lib/"],
  ["@lib/", "lib/"],
  ["@data/", "data/"],
  ["@content/", "content/"],
];
const RESOLVE_SUFFIXES = ["", ".ts", ".tsx", ".mjs", ".js", "/index.ts", "/index.tsx"];
const FULL_CATALOGS = [
  { label: "a full locale catalog", match: (file) => /^content\/i18n\/messages\/[^/]+\.json$/.test(file) },
  { label: "the full icon catalog", match: (file) => file === "src/components/common/iconData.generated.json" },
];
const VERSIONED_ASSET_DIRECTORIES = ["icons", "maps", "flags", "favicons"];

export function loadBudgets(root = REPO_ROOT) {
  return JSON.parse(readFileSync(path.join(root, "scripts/perf/budgets.json"), "utf8"));
}

function listFiles(root, directory, predicate) {
  const out = [];
  const walk = (relative) => {
    const absolute = path.join(root, relative);
    if (!existsSync(absolute)) return;
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      const child = path.posix.join(relative, entry.name);
      if (entry.isDirectory()) walk(child);
      else if (predicate(child)) out.push(child);
    }
  };
  walk(directory);
  return out.sort();
}

const matchesAllowlist = (file, { files = [], prefixes = [], suffixes = [] } = {}) =>
  files.includes(file) || prefixes.some((prefix) => file.startsWith(prefix)) || suffixes.some((suffix) => file.endsWith(suffix));

/** The opening tag starting at `start`, through its closing `>` outside braces and strings. */
function openingTag(source, start) {
  let depth = 0;
  let quote = null;
  for (let index = start; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (char === quote && source[index - 1] !== "\\") quote = null;
    } else if (char === '"' || char === "'" || char === "`") quote = char;
    else if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
    else if (char === ">" && depth === 0) return source.slice(start, index + 1);
  }
  return source.slice(start);
}

const lineOf = (source, index) => source.slice(0, index).split("\n").length;

export function checkLinkPrefetch(root, budgets) {
  const failures = [];
  const allowlist = budgets.allowlists.eagerLinks;
  for (const file of listFiles(root, "src", (name) => name.endsWith(".tsx"))) {
    const source = readFileSync(path.join(root, file), "utf8");
    for (const match of source.matchAll(/<SmartLink\b/g)) {
      const tag = openingTag(source, match.index);
      if (/\seager(?:[\s=/>])/.test(tag)) {
        failures.push(`${file}:${lineOf(source, match.index)} renders <SmartLink eager>; public links prefetch on intent only.`);
      }
    }
    if (matchesAllowlist(file, allowlist)) continue;
    const binding = /import\s+(\w+)\s+from\s+["']next\/link["']/.exec(source)?.[1];
    if (!binding) continue;
    for (const match of source.matchAll(new RegExp(`<${binding}\\b`, "g"))) {
      const tag = openingTag(source, match.index);
      if (!/\sprefetch=\{false\}/.test(tag)) {
        failures.push(
          `${file}:${lineOf(source, match.index)} renders next/link without prefetch={false}; use SmartLink or pass prefetch={false}.`,
        );
      }
    }
  }
  return failures;
}

function resolveImport(root, from, specifier) {
  let base = null;
  for (const [alias, target] of ALIASES) {
    if (specifier.startsWith(alias)) base = target + specifier.slice(alias.length);
  }
  if (base === null && specifier.startsWith(".")) base = path.posix.join(path.posix.dirname(from), specifier);
  if (base === null) return null;
  for (const suffix of RESOLVE_SUFFIXES) {
    const candidate = path.posix.normalize(base + suffix);
    const absolute = path.join(root, candidate);
    if (existsSync(absolute) && statSync(absolute).isFile()) return candidate;
  }
  return null;
}

const IMPORT_PATTERN =
  /(?:^|[\n;])\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;

function importsOf(root, file, cache) {
  if (cache.has(file)) return cache.get(file);
  const imports = [];
  if (SOURCE_FILE.test(file)) {
    const source = readFileSync(path.join(root, file), "utf8");
    for (const match of source.matchAll(IMPORT_PATTERN)) {
      const resolved = resolveImport(root, file, match[1] ?? match[2]);
      if (resolved) imports.push(resolved);
    }
  }
  cache.set(file, imports);
  return imports;
}

const isClientModule = (source) => /^\s*(?:\/\/[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*["']use client["']/.test(source);

export function checkClientCatalogImports(root, budgets) {
  const allowlist = budgets.allowlists.fullCatalogImports;
  const cache = new Map();
  const reach = new Map();
  const forbiddenChain = (file, visiting) => {
    if (reach.has(file)) return reach.get(file);
    const catalog = FULL_CATALOGS.find((entry) => entry.match(file));
    if (catalog) return [file];
    if (visiting.has(file) || matchesAllowlist(file, allowlist)) return null;
    visiting.add(file);
    let chain = null;
    for (const imported of importsOf(root, file, cache)) {
      const below = forbiddenChain(imported, visiting);
      if (below) {
        chain = [file, ...below];
        break;
      }
    }
    visiting.delete(file);
    reach.set(file, chain);
    return chain;
  };
  const failures = [];
  for (const file of listFiles(root, "src", (name) => /\.tsx?$/.test(name))) {
    if (matchesAllowlist(file, allowlist)) continue;
    if (!isClientModule(readFileSync(path.join(root, file), "utf8"))) continue;
    const chain = forbiddenChain(file, new Set());
    if (chain) {
      const catalog = FULL_CATALOGS.find((entry) => entry.match(chain.at(-1)));
      failures.push(`${file} is a client module that bundles ${catalog.label}: ${chain.join(" -> ")}.`);
    }
  }
  return failures;
}

export function checkGalleryTileBlur(root) {
  const file = "src/features/effects/gallery/GalleryMediaTile.tsx";
  const absolute = path.join(root, file);
  if (!existsSync(absolute)) return [];
  const source = readFileSync(absolute, "utf8");
  return /backdrop-blur|backdrop-filter|backdropFilter/.test(source)
    ? [`${file} blurs its backdrop; every tile repaints a blur layer while the gallery scrolls.`]
    : [];
}

export function checkNextConfig(root) {
  const source = readFileSync(path.join(root, "next.config.ts"), "utf8");
  const failures = [];
  const directories = /versionedAssetDirectories\s*=\s*\[([^\]]*)\]/.exec(source)?.[1] ?? "";
  for (const directory of VERSIONED_ASSET_DIRECTORIES) {
    if (!directories.includes(`"${directory}"`)) {
      failures.push(`next.config.ts no longer serves versioned /${directory}/ assets with an immutable Cache-Control.`);
    }
  }
  if (!/versionedAssetDirectories\.map\(\(dir\)\s*=>\s*\(\{[\s\S]{0,200}?headers:\s*immutable/.test(source)) {
    failures.push("next.config.ts maps versionedAssetDirectories to headers other than immutable.");
  }
  if (!/source:\s*"\/icons\/josie\.:hash[^"]*\.svg",\s*headers:\s*immutable/.test(source)) {
    failures.push("next.config.ts no longer serves the content-hashed /icons/josie.<hash>.svg sprite as immutable.");
  }
  if (!/source:\s*"\/molecules\/:path\*",[\s\S]{0,200}?\.\.\.immutable/.test(source)) {
    failures.push("next.config.ts no longer serves /molecules/ as immutable.");
  }
  if (!/const immutable = \[\{ key: "Cache-Control", value: "public, max-age=31536000, immutable" \}\]/.test(source)) {
    failures.push("next.config.ts changed the shared immutable Cache-Control value.");
  }
  for (const match of source.matchAll(/config\.cache\.version\s*=([^;]*);/g)) {
    if (/deploymentId|DEPLOYMENT_ID|VERCEL_GIT_COMMIT|BUILD_ID/.test(match[1])) {
      failures.push(
        "next.config.ts keys the webpack cache version on the deployment; every deploy would start from a cold cache.",
      );
    }
  }
  return failures;
}

const EMPTY_STATIC_PARAMS =
  /generateStaticParams\s*\([^)]*\)\s*(?::[^{=]*)?(?:\{\s*return\s*(?:\[\s*\]|Promise\.resolve\(\s*\[\s*\]\s*\))\s*;?\s*\}|=>\s*(?:\[\s*\]|Promise\.resolve\(\s*\[\s*\]\s*\)))|generateStaticParams\s*=\s*(?:async\s*)?\([^)]*\)\s*=>\s*(?:\[\s*\]|Promise\.resolve\(\s*\[\s*\]\s*\))/;

export function checkEmptyStaticParams(root, budgets) {
  const allowlist = budgets.allowlists.emptyStaticParams;
  const failures = [];
  const routeFiles = listFiles(root, "src/app", (name) => /\/(?:page|layout|route)\.tsx?$/.test(name) && name.includes("["));
  for (const file of routeFiles) {
    if (allowlist.routes.includes(file) || allowlist.prefixes.some((prefix) => file.startsWith(prefix))) continue;
    const source = readFileSync(path.join(root, file), "utf8");
    if (EMPTY_STATIC_PARAMS.test(source)) {
      failures.push(
        `${file} prerenders nothing (generateStaticParams returns []). Return its records or add it to ` +
          "allowlists.emptyStaticParams in scripts/perf/budgets.json with a reason.",
      );
    }
  }
  for (const listed of allowlist.routes) {
    if (!existsSync(path.join(root, listed))) {
      failures.push(`allowlists.emptyStaticParams names ${listed}, which no longer exists; remove it.`);
    }
  }
  return failures;
}

const bytes = (root, file) => readFileSync(path.join(root, file)).length;

function overBudget(label, actual, ceiling, unit = "bytes") {
  return actual > ceiling ? [`${label} is ${actual} ${unit}, over the ${ceiling} ${unit} budget.`] : [];
}

export function checkBudgets(root, budgets) {
  const failures = [];
  for (const [locale, packs] of Object.entries(budgets.i18n)) {
    if (locale.startsWith("$")) continue;
    for (const [pack, ceiling] of Object.entries(packs)) {
      const file = `src/i18n/packs/${locale}.${pack}.generated.json`;
      failures.push(...overBudget(`${file}`, bytes(root, file), ceiling));
    }
  }
  failures.push(
    ...overBudget(
      "src/components/common/iconData.client.generated.json",
      bytes(root, "src/components/common/iconData.client.generated.json"),
      budgets.icons.clientIconMapRawBytes,
    ),
  );
  const sprite = JSON.parse(readFileSync(path.join(root, "src/components/common/iconCoreSprite.generated.json"), "utf8"));
  if (typeof sprite.chrome !== "string" || typeof sprite.rest !== "string") {
    failures.push("iconCoreSprite.generated.json must split its symbols into chrome and rest.");
  } else {
    const symbols = (markup) => markup.match(/<symbol\b/g)?.length ?? 0;
    const elements = (markup) => markup.match(/<[a-z]/g)?.length ?? 0;
    failures.push(
      ...overBudget("The inline chrome sprite", symbols(sprite.chrome), budgets.icons.chromeSpriteSymbols, "symbols"),
      ...overBudget("The inline chrome sprite", elements(sprite.chrome) + 1, budgets.icons.chromeSpriteNodes, "DOM nodes"),
      ...overBudget(
        "The inline core sprite",
        symbols(sprite.chrome) + symbols(sprite.rest),
        budgets.icons.coreSpriteSymbols,
        "symbols",
      ),
    );
  }
  const bakedFile = "src/styles/chroma-fun-dark-defaults.generated.css";
  if (!existsSync(path.join(root, bakedFile))) {
    failures.push(`${bakedFile} is missing; default Fun dark readers would need a chroma sheet before first paint.`);
  } else {
    failures.push(...overBudget(bakedFile, bytes(root, bakedFile), budgets.css.bakedChromaDefaultsRawBytes));
    const sheets = "src/app/_styles/dosewiki-sheets.ts";
    const styles = readFileSync(path.join(root, sheets), "utf8");
    if (!styles.includes("chroma-fun-dark-defaults.generated.css")) {
      failures.push(`${sheets} does not import the baked Fun dark chroma defaults.`);
    }
  }
  const gallery = readFileSync(path.join(root, "src/features/effects/gallery/galleryTypes.ts"), "utf8");
  const constant = (name) => Number(new RegExp(`export const ${name}\\s*=\\s*(\\d+)`).exec(gallery)?.[1] ?? NaN);
  for (const [name, ceiling] of [
    ["ARTIST_RAIL_INITIAL", budgets.replications.initialArtistRails],
    ["RAIL_PREVIEW_LIMIT", budgets.replications.railPreviewLimit],
  ]) {
    const value = constant(name);
    if (!Number.isFinite(value)) failures.push(`galleryTypes.ts no longer exports a numeric ${name}.`);
    else failures.push(...overBudget(`/replications ${name}`, value, ceiling, "items"));
  }
  return failures;
}

const PUBLIC_STYLE_MODULES = ["src/app/_styles/dosewiki.ts", "src/app/_styles/effectindex.ts", "src/app/_styles/dosewiki-sheets.ts"];
const PUBLIC_TAILWIND_ENTRY = "src/styles.public.css";

/** Public and Effect Index CSS scans no editor-only source; the editor CSS scans all of it. */
export function checkPublicCssBoundary(root, budgets) {
  const failures = [];
  for (const file of PUBLIC_STYLE_MODULES) {
    if (!existsSync(path.join(root, file))) {
      failures.push(`${file} is missing.`);
      continue;
    }
    const source = readFileSync(path.join(root, file), "utf8");
    if (/["'][./]*styles\.css["']/.test(source)) {
      failures.push(`${file} imports src/styles.css, which scans editor-only source; import ${PUBLIC_TAILWIND_ENTRY}.`);
    }
  }
  if (!existsSync(path.join(root, PUBLIC_TAILWIND_ENTRY))) {
    failures.push(`${PUBLIC_TAILWIND_ENTRY} is missing.`);
  } else {
    const entry = readFileSync(path.join(root, PUBLIC_TAILWIND_ENTRY), "utf8");
    for (const source of budgets.css.publicExcludedSources) {
      if (!entry.includes(`@source not "${source}";`)) {
        failures.push(`${PUBLIC_TAILWIND_ENTRY} no longer excludes ${source}; its editor utilities would ship in public CSS.`);
      }
    }
  }
  const editor = "src/app/_styles/dosewiki-editor.ts";
  if (existsSync(path.join(root, editor)) && !/["']\.\.\/\.\.\/styles\.css["']/.test(readFileSync(path.join(root, editor), "utf8"))) {
    failures.push(`${editor} must import src/styles.css so editor utilities stay in the editor stylesheet.`);
  }
  return failures;
}

/** Speculation rules must not prefetch documents for links the client router handles. */
export function checkSpeculationRules(root) {
  const failures = [];
  const rules = "lib/next/speculationRules.ts";
  const link = "src/components/common/SmartLink.tsx";
  if (!readFileSync(path.join(root, rules), "utf8").includes("[data-smart-link]")) {
    failures.push(`${rules} no longer excludes [data-smart-link]; a tapped SmartLink would also download its full HTML document.`);
  }
  const source = readFileSync(path.join(root, link), "utf8");
  if (!/\sdata-smart-link=/.test(source)) {
    failures.push(`${link} no longer marks its anchor with data-smart-link.`);
  }
  const pointerDown = /const handlePointerDown = useCallback\(([\s\S]*?)\n {2}\);/.exec(source)?.[1] ?? "";
  if (/prefetch/i.test(pointerDown)) {
    failures.push(`${link} prefetches on pointerdown; the click lands before it finishes and Next fetches the page again.`);
  }
  return failures;
}

export function runGuardrails(root = REPO_ROOT, budgets = loadBudgets(root)) {
  return [
    ...checkLinkPrefetch(root, budgets),
    ...checkPublicCssBoundary(root, budgets),
    ...checkSpeculationRules(root),
    ...checkClientCatalogImports(root, budgets),
    ...checkGalleryTileBlur(root),
    ...checkNextConfig(root),
    ...checkEmptyStaticParams(root, budgets),
    ...checkBudgets(root, budgets),
  ];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const startedAt = performance.now();
  const failures = runGuardrails();
  const elapsed = Math.round(performance.now() - startedAt);
  if (failures.length > 0) {
    console.error(`Performance guardrails failed (${failures.length}):`);
    for (const failure of failures) console.error(`  - ${failure}`);
    console.error("Budgets and allowlists: scripts/perf/budgets.json");
    process.exit(1);
  }
  console.log(`Performance guardrails passed in ${elapsed} ms.`);
}
