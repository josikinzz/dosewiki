#!/usr/bin/env bun
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { argv } from "node:process";

const ICON_DATA_PATH = "src/components/common/iconData.generated.json";
const OPTIONS_PATH = "src/components/common/iconData.editor.generated.json";
const SPRITE_PATH = "public/icons/josie.svg";
const LICENSE_PATH = "public/icons/LICENSE.txt";
const source = argv.find((arg) => arg.startsWith("--from="))?.slice("--from=".length);
const checkOnly = argv.includes("--check");
const read = (path: string) => readFileSync(path, "utf8");
const digest = (sprite: string) => createHash("sha256").update(sprite).digest("hex").slice(0, 16);
const isGalleryOnly = (slug: string) => slug.startsWith("dose-substance-");

type Catalog = { version: string; hash: string; names: Record<string, string> };
type Drawing = {
  slug: string;
  label: string;
  dosewiki?: { keys: string[]; effect?: { id: string; label: string; aliases?: string[] } };
};

function importCollection(dir: string) {
  const { version, icons }: { version: string; icons: Drawing[] } =
    JSON.parse(read(join(dir, "manifest.json")));
  const names = new Map<string, string>();
  const symbols: string[] = [];
  const options = new Map<string, string>();
  for (const { slug, label, dosewiki } of icons) {
    if (!dosewiki || isGalleryOnly(slug)) continue;
    if (!/^[a-z0-9-]+$/.test(slug)) throw new Error(`Invalid slug: ${slug}`);
    const option = dosewiki.effect ? `effect:${dosewiki.effect.id}` : `josie:${slug}`;
    options.set(option, dosewiki.effect?.label ?? label);
    const keys = [...dosewiki.keys];
    if (dosewiki.effect) {
      const { id, aliases = [] } = dosewiki.effect;
      for (const key of [id, ...aliases]) keys.push(`effect:${key}`);
    }
    for (const key of keys) {
      if (names.has(key)) throw new Error(`Duplicate icon name: ${key}`);
      names.set(key, slug);
    }
    const svg = read(join(dir, "svg", `${slug}.svg`)).trim();
    const body = svg.match(/^<svg [^>]*viewBox="0 0 24 24"[^>]*>([\s\S]*)<\/svg>$/)?.[1];
    if (!body) throw new Error(`Expected a 24x24 outline for ${slug}`);
    const shapes = body.trim().replace(/>\s+</g, "><");
    symbols.push(`  <symbol id="${slug}" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">${shapes}</g></symbol>`);
  }
  const sprite = `<svg xmlns="http://www.w3.org/2000/svg">\n${symbols.sort().join("\n")}\n</svg>\n`;
  const catalog = { version, hash: digest(sprite), names: Object.fromEntries([...names].sort()) };
  return { sprite, catalog, options: Object.fromEntries([...options].sort()), license: read(join(dir, "LICENSE")) };
}

const { sprite, catalog, options, license } = source ? importCollection(source) : {
  sprite: read(SPRITE_PATH),
  options: JSON.parse(read(OPTIONS_PATH)) as Record<string, string>,
  catalog: JSON.parse(read(ICON_DATA_PATH)) as Catalog,
  license: read(LICENSE_PATH),
};

if (catalog.hash !== digest(sprite)) throw new Error("Sprite does not match the Josie Icons catalog");
const symbols = new Set<string>();
const lines = sprite.trim().split("\n");
if (lines.shift() !== '<svg xmlns="http://www.w3.org/2000/svg">' || lines.pop() !== "</svg>") {
  throw new Error("Invalid SVG sprite");
}
for (const line of lines) {
  const match = line.match(/^ {2}<symbol id="([a-z0-9-]+)" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">(.+)<\/g><\/symbol>$/);
  if (!match || symbols.has(match[1])) throw new Error("Invalid or duplicate symbol");
  const [, slug, body] = match;
  if (isGalleryOnly(slug)) throw new Error(`Gallery-only drawing in DoseWiki sprite: ${slug}`);
  if (body.replace(/<(?:path|circle|rect|ellipse)(?: (?:d|cx|cy|r|rx|ry|x|y|width|height)="[a-zA-Z0-9 ,.-]+")+\s*\/>/g, "")) {
    throw new Error(`Unexpected SVG markup in ${slug}`);
  }
  symbols.add(slug);
}
for (const [key, slug] of Object.entries(catalog.names)) {
  if (!/^[a-z0-9-]+:[a-z0-9-]+$/.test(key) || !symbols.has(slug)) {
    throw new Error(`Invalid icon mapping: ${key} -> ${slug}`);
  }
}
const labeled = new Set<string>();
for (const [name, label] of Object.entries(options)) {
  const slug = name.startsWith("josie:") ? name.slice(6) : catalog.names[name];
  if (!label || !symbols.has(slug) || labeled.has(slug)) throw new Error(`Invalid editor entry: ${name}`);
  labeled.add(slug);
}
if (labeled.size !== symbols.size || new Set(Object.values(catalog.names)).size !== symbols.size) throw new Error("Unmapped Josie icon");

const EXTRA_SOURCES = [
  "content/taxonomy/effect-categories.json",
  "scripts/translation/build-offline.mjs",
  "scripts/translation/offline/app.js",
  "data/substances/chemicalIndexManual.json",
  "data/substances/psychoactiveIndexManual.json",
];

const iconPrefixes = new Set(Object.keys(catalog.names).map((key) => key.split(":")[0]));
iconPrefixes.add("josie");

const LITERAL_PATTERN =
  /["'`]([a-z][a-z0-9]*(?:-[a-z0-9]+)*):([a-z0-9]+(?:-[a-z0-9]+)*)["'`]/g;

function* walkSources(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      yield* walkSources(path);
    } else if (
      /\.tsx?$/.test(entry.name) &&
      !entry.name.includes(".generated.") &&
      !entry.name.includes(".test.")
    ) {
      yield path;
    }
  }
}

const referenced = new Set<string>();
const missing = new Set<string>();
for (const path of [...walkSources("src"), ...walkSources("lib"), ...EXTRA_SOURCES]) {
  const content = read(path);
  for (const match of content.matchAll(LITERAL_PATTERN)) {
    const [, prefix, name] = match;
    const before = content.slice(Math.max(0, match.index - 32), match.index);
    const explicit = /\b(?:icon|iconKey|iconName)["']?\s*[:=]\s*\{?\s*$/.test(before);
    const key = `${prefix}:${name}`;
    if (Object.hasOwn(catalog.names, key) || (prefix === "josie" && symbols.has(name))) {
      referenced.add(key);
    } else if (explicit || iconPrefixes.has(prefix)) {
      missing.add(`${key} in ${path}`);
    }
  }
}
if (missing.size) throw new Error(`Missing local icons:\n${[...missing].join("\n")}`);

if (source) {
  if (!checkOnly) mkdirSync("public/icons", { recursive: true });
  for (const [path, value] of [
    [SPRITE_PATH, sprite],
    [LICENSE_PATH, license],
    [OPTIONS_PATH, JSON.stringify(options, null, 2) + "\n"],
    [ICON_DATA_PATH, JSON.stringify(catalog, null, 2) + "\n"],
  ]) {
    if (existsSync(path) && read(path) === value) continue;
    if (checkOnly) throw new Error(`Stale Josie Icons asset: ${path}`);
    writeFileSync(path, value);
  }
}
console.log(`Josie Icons ${catalog.version}: ${symbols.size} local drawings, ${referenced.size} static icon names verified.`);
