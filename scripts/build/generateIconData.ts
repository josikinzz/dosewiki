#!/usr/bin/env bun
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { receptorSymbols } from "./receptorLettering";
import { argv } from "node:process";

const ICON_DATA_PATH = "src/components/common/iconData.generated.json";
const OPTIONS_PATH = "src/components/common/iconData.editor.generated.json";
const CLIENT_DATA_PATH = "src/components/common/iconData.client.generated.json";
const CORE_SPRITE_PATH = "src/components/common/iconCoreSprite.generated.json";
const SPRITE_DIR = "public/icons";
const spritePath = (hash: string) => `${SPRITE_DIR}/josie.${hash}.svg`;
const isSpriteFile = (name: string) => /^josie(?:\.[0-9a-f]+)?\.svg$/.test(name);
const LICENSE_PATH = "public/icons/LICENSE.txt";
const source = argv.find((arg) => arg.startsWith("--from="))?.slice("--from=".length);
const checkOnly = argv.includes("--check");
const read = (path: string) => readFileSync(path, "utf8");
const digest = (sprite: string) => createHash("sha256").update(sprite).digest("hex").slice(0, 16);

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
    if (!dosewiki) continue;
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

const snapshot = (): { sprite: string; catalog: Catalog; options: Record<string, string>; license: string } => {
  const catalog = JSON.parse(read(ICON_DATA_PATH)) as Catalog;
  return {
    sprite: read(spritePath(catalog.hash)),
    options: JSON.parse(read(OPTIONS_PATH)) as Record<string, string>,
    catalog,
    license: read(LICENSE_PATH),
  };
};
const refresh = argv.includes("--refresh-receptors");
const { catalog, options, license, sprite: originalSprite } = source ? importCollection(source) : snapshot();
let sprite = originalSprite;

if (catalog.hash !== digest(sprite)) throw new Error("Sprite does not match the Josie Icons catalog");
// A lettering-only refresh keeps the pinned collection intact. Full imports
// apply the same override so a later icon sync cannot undo the website marks.
if (source || refresh) {
  const drawings = sprite.trim().split("\n").slice(1, -1).filter((line) =>
    !receptorSymbols.has(line.match(/^ {2}<symbol id="([^"]+)"/)?.[1] ?? ""),
  );
  for (const [slug, { key, mark, symbol }] of receptorSymbols) {
    drawings.push(symbol);
    catalog.names[`target:${key}`] = slug;
    catalog.names[`receptor:${key}`] = slug;
    options[`josie:${slug}`] ??= mark;
  }
  sprite = `<svg xmlns="http://www.w3.org/2000/svg">\n${drawings.sort().join("\n")}\n</svg>\n`;
  catalog.hash = digest(sprite);
  catalog.names = Object.fromEntries(Object.entries(catalog.names).sort());
}
const SYMBOL_GROUP = '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">';
const symbols = new Set<string>();
const bodies = new Map<string, string>();
const lines = sprite.trim().split("\n");
if (lines.shift() !== '<svg xmlns="http://www.w3.org/2000/svg">' || lines.pop() !== "</svg>") {
  throw new Error("Invalid SVG sprite");
}
for (const line of lines) {
  const id = line.match(/^ {2}<symbol id="([^"]+)"/)?.[1];
  if (id && receptorSymbols.has(id)) {
    if (symbols.has(id) || receptorSymbols.get(id)?.symbol !== line) throw new Error("Stale receptor: " + id);
    symbols.add(id);
    bodies.set(id, line.slice(line.indexOf(">") + 1, -"</symbol>".length));
    continue;
  }
  const match = line.match(/^ {2}<symbol id="([a-z0-9-]+)" viewBox="0 0 24 24">(.+)<\/symbol>$/);
  if (match && !(match[2].startsWith(SYMBOL_GROUP) && match[2].endsWith("</g>"))) throw new Error("Invalid symbol group");
  if (match) match[2] = match[2].slice(SYMBOL_GROUP.length, -"</g>".length);
  if (!match || symbols.has(match[1])) throw new Error("Invalid or duplicate symbol");
  const [, slug, body] = match;
  if (body.replace(/<(?:path|circle|rect|ellipse)(?: (?:d|cx|cy|r|rx|ry|x|y|width|height)="[a-zA-Z0-9 ,.-]+")+\s*\/>/g, "")) {
    throw new Error(`Unexpected SVG markup in ${slug}`);
  }
  symbols.add(slug);
  bodies.set(slug, SYMBOL_GROUP + body + "</g>");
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
const coreNames = new Set<string>(["lucide:circle-help"]);
const chromeNames = new Set<string>(["lucide:circle-help"]);
const missing = new Set<string>();
const isCoreSource = (path: string) =>
  path === join("src", "utils", "iconNames.ts") ||
  path.startsWith(join("src", "components") + "/") ||
  path.startsWith(join("src", "app", "_components") + "/");
// Home renders only the header, footer, menus, search, appearance controls and
// these sources, so its document inlines just their core symbols. Every other
// route also mounts the rest of the core sprite.
const CHROME_SOURCES = [
  "src/app/_components/",
  "src/components/layout/Footer.tsx",
  "src/components/layout/Header.tsx",
  "src/features/appearance/",
  "src/features/effect-index/home/",
  "src/components/common/GlobalSearch",
  "src/components/common/SiteLicenceNotice.tsx",
  "src/components/ui/dialog.tsx",
  "src/components/ui/dropdown-menu.tsx",
  "src/components/ui/select.tsx",
  "src/config/siteFlavor.ts",
  "src/utils/routeChromeIcons.ts",
];
const isChromeSource = (path: string) =>
  CHROME_SOURCES.some((prefix) => path.startsWith(prefix)) && !path.startsWith("src/app/_components/public-routes/");
const NAMED_ICONS = new Map(
  [...read(join("src", "utils", "iconNames.ts")).matchAll(/^\s*(\w+):\s*"([^"]+)"/gm)].map(([, key, name]) => [key, name]),
);
for (const path of [...walkSources("src"), ...walkSources("lib"), ...EXTRA_SOURCES]) {
  const content = read(path);
  for (const match of content.matchAll(LITERAL_PATTERN)) {
    const [, prefix, name] = match;
    const before = content.slice(Math.max(0, match.index - 32), match.index);
    const explicit = /\b(?:icon|iconKey|iconName)["']?\s*[:=]\s*\{?\s*$/.test(before);
    const key = `${prefix}:${name}`;
    if (Object.hasOwn(catalog.names, key) || (prefix === "josie" && symbols.has(name))) {
      referenced.add(key);
      if (isCoreSource(path)) coreNames.add(key);
      if (isChromeSource(path)) chromeNames.add(key);
    } else if (explicit || iconPrefixes.has(prefix)) {
      missing.add(`${key} in ${path}`);
    }
  }
  if (!isChromeSource(path)) continue;
  for (const [, key] of content.matchAll(/\bicons\.(\w+)\b/g)) {
    const name = NAMED_ICONS.get(key);
    if (name) chromeNames.add(name);
  }
}
if (missing.size) throw new Error(`Missing local icons:\n${[...missing].join("\n")}`);

const slugOf = (name: string) => (name.startsWith("josie:") ? name.slice(6) : catalog.names[name]);

// Names that code builds from data at runtime, beyond the literal names scanned above.
const CLIENT_FAMILIES = new Set(["effect", "category", "class", "chemical-class", "organ", "pharmacology", "substance"]);
const clientNames: Record<string, Record<string, string>> = {};
for (const [key, slug] of Object.entries(catalog.names)) {
  const [prefix, name] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
  if (!referenced.has(key) && !CLIENT_FAMILIES.has(prefix)) continue;
  // "" means the slug equals the name; a trailing "-" is a prefix joined to the name.
  if (slug.endsWith("-")) throw new Error(`Slug ends with a hyphen: ${slug}`);
  const encoded = slug === name ? "" : slug.endsWith(`-${name}`) ? slug.slice(0, -name.length) : slug;
  (clientNames[prefix] ??= {})[name] = encoded;
}
const core = [...new Set([...coreNames].map(slugOf))].sort();
const chrome = [...new Set([...chromeNames].map(slugOf))].filter((slug) => core.includes(slug)).sort();
const clientData = { hash: catalog.hash, fallback: slugOf("lucide:circle-help"), core, names: clientNames };
const symbolMarkup = (slugs: string[]) =>
  slugs.map((slug) => `<symbol id="dw-icon-${slug}" viewBox="0 0 24 24">${bodies.get(slug)}</symbol>`).join("");
const coreSprite = {
  chrome: symbolMarkup(chrome),
  rest: symbolMarkup(core.filter((slug) => !chrome.includes(slug))),
};

const outputs: [string, string][] = [
  [CLIENT_DATA_PATH, JSON.stringify(clientData) + "\n"],
  [CORE_SPRITE_PATH, JSON.stringify(coreSprite) + "\n"],
];
if (source || refresh) {
  outputs.push(
    [spritePath(catalog.hash), sprite],
    [LICENSE_PATH, license],
    [OPTIONS_PATH, JSON.stringify(options, null, 2) + "\n"],
    [ICON_DATA_PATH, JSON.stringify(catalog, null, 2) + "\n"],
  );
}
if (!checkOnly) mkdirSync(SPRITE_DIR, { recursive: true });
for (const [path, value] of outputs) {
  if (existsSync(path) && read(path) === value) continue;
  if (checkOnly) throw new Error(`Stale Josie Icons asset: ${path}`);
  writeFileSync(path, value);
}
const staleSprites = readdirSync(SPRITE_DIR).filter(
  (name) => isSpriteFile(name) && join(SPRITE_DIR, name) !== spritePath(catalog.hash),
);
if (staleSprites.length && checkOnly) throw new Error(`Stale Josie Icons sprite: ${staleSprites.join(", ")}`);
for (const name of staleSprites) unlinkSync(join(SPRITE_DIR, name));
console.log(
  `Josie Icons ${catalog.version}: ${symbols.size} local drawings, ${referenced.size} static icon names verified, ${core.length} core symbols inlined (${chrome.length} on every route).`,
);
