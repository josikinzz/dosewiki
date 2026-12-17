import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

import ts from "typescript";

import { CLIENT_MESSAGE_LOCALES, ROUTE_MESSAGE_PACKS, routeMessagePack, type RouteMessagePack } from "../../src/i18n/routeMessagePacks";
import { UI_MESSAGE_ALIASES, UI_MESSAGE_DEFINITIONS, uiMessageId } from "../../src/i18n/uiMessageDefinitions";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const UI_CLIENT_PACK_DIR = "src/i18n/packs";
const CATALOG_DIR = "content/i18n/messages";
const MIRROR_ROUTE_ROOTS = ["src/app/zh", "src/app/ru", "src/app/read/[language]"];
const SPECIAL_FILES = ["layout", "template", "loading", "error", "not-found", "default", "global-error"];
const SOURCE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs"];
const PATH_ALIASES: ReadonlyArray<readonly [string, string]> = [
  ["@/", "src/"], ["@data/", "data/"], ["@content/", "content/"], ["@lib/", "lib/"], ["@server/", "lib/"],
];

const NON_UI_SERVER_MODULES = /^(?:src\/i18n\/|scripts\/)/;
const CORE_FAMILIES = new Set(["glossary", "SubstanceIndex.classification", "psychoactiveIndexManual", "fieldRegistry"]);
const FAMILY_CONSUMERS: ReadonlyArray<{ family: string; consumers: readonly string[]; keys?: () => Set<string> }> = [
  { family: "warningBanners", consumers: ["src/features/article/components/sections/SubstanceWarningBannersView.tsx"] },
  { family: "psychoactiveSummaries", consumers: ["src/features/psychoactive-summaries/summaryDefinitions.ts"], keys: summaryLabelKeys },
  { family: "drugClassContent", consumers: ["src/data/drugClassContent.ts"], keys: drugClassLabelKeys },
];

type ModuleFacts = { client: boolean; deps: string[]; strings: string[]; serverStrings: string[]; prefixes: string[] };
export type Scope = { server: Set<string>; client: Set<string> };

const factsCache = new Map<string, ModuleFacts>();

function readJson<T>(relative: string): T {
  return JSON.parse(readFileSync(path.join(repoRoot, relative), "utf8")) as T;
}

function isFile(relative: string): boolean {
  const full = path.join(repoRoot, relative);
  return existsSync(full) && statSync(full).isFile();
}

function resolveImport(from: string, specifier: string): string | null {
  let base: string | null = null;
  if (specifier.startsWith(".")) base = path.posix.join(path.posix.dirname(from), specifier);
  else if (specifier === "@auth") base = "lib/auth/authOptions.ts";
  else for (const [alias, target] of PATH_ALIASES) {
    if (specifier.startsWith(alias)) {
      base = target + specifier.slice(alias.length);
      break;
    }
  }
  if (!base) return null;
  for (const candidate of [base, ...SOURCE_EXTENSIONS.map((ext) => base + ext), ...SOURCE_EXTENSIONS.map((ext) => `${base}/index${ext}`)]) {
    if (isFile(candidate)) return candidate;
  }
  return null;
}

function isServerTranslation(node: ts.Node): boolean {
  const parent = node.parent;
  return ts.isCallExpression(parent) && parent.arguments[0] === node
    && ts.isIdentifier(parent.expression) && parent.expression.text === "t";
}

function moduleFacts(relative: string): ModuleFacts {
  const cached = factsCache.get(relative);
  if (cached) return cached;
  const facts: ModuleFacts = { client: false, deps: [], strings: [], serverStrings: [], prefixes: [] };
  factsCache.set(relative, facts);
  if (!SOURCE_EXTENSIONS.includes(path.extname(relative))) return facts;
  const text = readFileSync(path.join(repoRoot, relative), "utf8");
  const source = ts.createSourceFile(relative, text, ts.ScriptTarget.Latest, true, relative.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const first = source.statements[0];
  facts.client = !!first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === "use client";
  const addDependency = (specifier: string) => {
    const resolved = resolveImport(relative, specifier);
    if (resolved) facts.deps.push(resolved);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      if (!node.importClause?.isTypeOnly && ts.isStringLiteral(node.moduleSpecifier)) addDependency(node.moduleSpecifier.text);
      return;
    }
    if (ts.isExportDeclaration(node)) {
      if (!node.isTypeOnly && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) addDependency(node.moduleSpecifier.text);
      return;
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [argument] = node.arguments;
      if (argument && ts.isStringLiteralLike(argument)) addDependency(argument.text);
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      facts.strings.push(node.text);
      if (!isServerTranslation(node)) facts.serverStrings.push(node.text);
      if (node.text.length >= 4 && node.text.endsWith("-")) facts.prefixes.push(node.text);
    } else if (ts.isTemplateHead(node) && node.text.length >= 4) {
      facts.prefixes.push(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return facts;
}

export function reach(entries: readonly string[]): Scope {
  const scope: Scope = { server: new Set(), client: new Set() };
  const stack: Array<[string, boolean]> = entries.map((entry) => [entry, false]);
  while (stack.length > 0) {
    const [file, insideClient] = stack.pop()!;
    const facts = moduleFacts(file);
    const client = insideClient || facts.client;
    const seen = client ? scope.client : scope.server;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const dependency of facts.deps) stack.push([dependency, client]);
  }
  return scope;
}

function specialFilesIn(directory: string): string[] {
  return SPECIAL_FILES.flatMap((name) => SOURCE_EXTENSIONS.map((ext) => `${directory}/${name}${ext}`)).filter(isFile);
}

function walkPages(directory: string, out: string[]): void {
  for (const entry of readdirSync(path.join(repoRoot, directory)).sort()) {
    const relative = `${directory}/${entry}`;
    if (statSync(path.join(repoRoot, relative)).isDirectory()) walkPages(relative, out);
    else if (/^page\.(tsx?|jsx?)$/.test(entry)) out.push(relative);
  }
}

export function mirrorRoutePages(): Array<{ page: string; pack: RouteMessagePack; entries: string[] }> {
  const pages: string[] = [];
  for (const routeRoot of MIRROR_ROUTE_ROOTS) walkPages(routeRoot, pages);
  return pages.map((page) => {
    const routeRoot = MIRROR_ROUTE_ROOTS.find((candidate) => page.startsWith(`${candidate}/`))!;
    const segments = path.posix.dirname(page).slice(routeRoot.length).split("/").filter(Boolean);
    const entries = [page];
    for (let depth = 1; depth <= segments.length; depth += 1) {
      entries.push(...specialFilesIn(`${routeRoot}/${segments.slice(0, depth).join("/")}`));
    }
    return { page, pack: routeMessagePack(segments), entries };
  });
}

export function coreEntries(): string[] {
  return [...specialFilesIn("src/app"), ...MIRROR_ROUTE_ROOTS.flatMap(specialFilesIn)];
}

export function clientModules(): Set<string> {
  const entries: string[] = [];
  const walk = (directory: string) => {
    for (const entry of readdirSync(path.join(repoRoot, directory))) {
      const relative = `${directory}/${entry}`;
      if (statSync(path.join(repoRoot, relative)).isDirectory()) walk(relative);
      else if (moduleFacts(relative).client) entries.push(relative);
    }
  };
  walk("src");
  walk("lib");
  return reach(entries).client;
}

function clientTranslationKeys(scope: Scope): Set<string> {
  const out = new Set<string>();
  const add = (text: string) => {
    out.add(text);
    out.add(uiMessageId(text));
  };
  for (const file of scope.client) for (const text of moduleFacts(file).strings) add(text);
  for (const file of scope.server) {
    if (!NON_UI_SERVER_MODULES.test(file)) for (const text of moduleFacts(file).serverStrings) add(text);
  }
  return out;
}

type CopyBlock = { key: string; body?: string; items?: string[] };

function copyBlockKeys(scope: Scope, blocks: readonly CopyBlock[]): Set<string> {
  const literals = new Set<string>();
  const prefixes = new Set<string>();
  for (const file of [...scope.server, ...scope.client]) {
    const facts = moduleFacts(file);
    for (const text of facts.strings) literals.add(text);
    for (const prefix of facts.prefixes) prefixes.add(prefix);
  }
  const out = new Set<string>();
  for (const block of blocks) {
    const base = block.key.replace(/-effect-index$/, "");
    const referenced = literals.has(block.key) || literals.has(base) || [...prefixes].some((prefix) => block.key.startsWith(prefix));
    if (!referenced) continue;
    if (block.body?.trim()) out.add(block.body);
    for (const item of block.items ?? []) if (item.trim()) out.add(item);
  }
  return out;
}

const LIVE_COPY_MATCH_PREFIX = 40;

function sharedPrefixLength(left: string, right: string): number {
  let index = 0;
  while (index < left.length && index < right.length && left[index] === right[index]) index += 1;
  return index;
}

function attachLiveCopyVariants(blocks: CopyBlock[], copyKeys: ReadonlySet<string>): string[] {
  const known = new Set(blocks.flatMap((block) => [block.body ?? "", ...(block.items ?? [])]));
  const unplaced: string[] = [];
  for (const text of copyKeys) {
    if (known.has(text)) continue;
    let best: CopyBlock | undefined;
    let bestLength = 0;
    for (const block of blocks) {
      const length = sharedPrefixLength(text, block.body ?? "");
      if (length > bestLength) [best, bestLength] = [block, length];
    }
    if (best && bestLength >= LIVE_COPY_MATCH_PREFIX) (best.items ??= []).push(text);
    else unplaced.push(text);
  }
  return unplaced;
}

function summaryLabelKeys(): Set<string> {
  const summaries = readJson<Array<{ title: string; metadataTitle: string; sections: Array<{ title: string }>; seeAlso: Array<{ label: string }> }>>("content/taxonomy/psychoactive-summaries.json");
  return new Set(summaries.flatMap((summary) => [summary.title, summary.metadataTitle, ...summary.sections.map((section) => section.title), ...summary.seeAlso.map((link) => link.label)]));
}

function drugClassLabelKeys(): Set<string> {
  const classes = readJson<Array<{ title: string; sections?: Array<{ title: string }> }>>("content/taxonomy/drug-classes.json");
  return new Set(classes.flatMap((entry) => [entry.title.trim(), ...(entry.sections ?? []).map((section) => section.title.trim())]));
}

function chemicalClassLabelKeys(): Set<string> {
  const manual = readJson<{ classes?: Array<{ label?: string; aliases?: string[] }> }>("data/substances/chemicalIndexManual.json");
  return new Set((manual.classes ?? []).flatMap((entry) => [entry.label, ...(entry.aliases ?? [])]).filter((text): text is string => !!text?.trim()));
}

type UiClientPackKeys = { core: Set<string>; packs: Record<RouteMessagePack, Set<string>> };

function computeUiClientPackKeys(): UiClientPackKeys {
  const inventory = readJson<Record<string, { catalogKey: string; locations: string[] }>>("src/i18n/uiWorkbenchInventory.generated.json");
  const blocks = readJson<CopyBlock[]>("content/copy-blocks/copyBlocks.json");
  const familyKeys = new Map<string, Set<string>>();
  for (const { catalogKey, locations } of Object.values(inventory)) {
    for (const location of locations) {
      if (location.includes("/")) continue;
      if (!familyKeys.has(location)) familyKeys.set(location, new Set());
      familyKeys.get(location)!.add(catalogKey);
    }
  }
  const unplacedCopy = attachLiveCopyVariants(blocks, familyKeys.get("copyBlocks") ?? new Set());

  const coreScope = reach(coreEntries());
  const core = clientTranslationKeys(coreScope);
  for (const key of copyBlockKeys(coreScope, blocks)) core.add(key);
  for (const family of CORE_FAMILIES) for (const key of familyKeys.get(family) ?? []) core.add(key);
  for (const key of chemicalClassLabelKeys()) core.add(key);
  for (const key of unplacedCopy) core.add(key);
  for (const id of Object.keys(UI_MESSAGE_DEFINITIONS)) core.add(id);
  for (const alias of Object.keys(UI_MESSAGE_ALIASES)) core.add(alias);

  const packs = Object.fromEntries(ROUTE_MESSAGE_PACKS.map((pack) => [pack, new Set<string>()])) as Record<RouteMessagePack, Set<string>>;
  for (const { pack, entries } of mirrorRoutePages()) {
    const scope = reach(entries);
    const keys = packs[pack];
    for (const key of clientTranslationKeys(scope)) keys.add(key);
    for (const key of copyBlockKeys(scope, blocks)) keys.add(key);
    const reached = new Set([...scope.server, ...scope.client]);
    for (const { family, consumers, keys: subset } of FAMILY_CONSUMERS) {
      if (!consumers.some((consumer) => reached.has(consumer))) continue;
      const members = familyKeys.get(family) ?? new Set<string>();
      for (const key of subset ? [...subset()].filter((text) => members.has(text)) : members) keys.add(key);
    }
  }
  return { core, packs };
}

function project(catalog: Readonly<Record<string, string>>, keys: Iterable<string>, exclude?: ReadonlySet<string>): Record<string, string> {
  const selected = [...new Set(keys)].filter((key) => Object.prototype.hasOwnProperty.call(catalog, key) && !exclude?.has(key)).sort();
  return Object.fromEntries(selected.map((key) => [key, catalog[key]]));
}

export function uiClientPackFile(locale: string, pack: string): string {
  return `${UI_CLIENT_PACK_DIR}/${locale}.${pack}.generated.json`;
}

export function renderUiClientPacks(): Map<string, string> {
  const { core, packs } = computeUiClientPackKeys();
  const files = new Map<string, string>();
  for (const locale of CLIENT_MESSAGE_LOCALES) {
    const catalog = readJson<Record<string, string>>(`${CATALOG_DIR}/${locale}.json`);
    const coreMessages = project(catalog, core);
    files.set(uiClientPackFile(locale, "core"), `${JSON.stringify(coreMessages)}\n`);
    const coreKeys = new Set(Object.keys(coreMessages));
    for (const pack of ROUTE_MESSAGE_PACKS) {
      files.set(uiClientPackFile(locale, pack), `${JSON.stringify(project(catalog, packs[pack], coreKeys))}\n`);
    }
  }
  return files;
}

export async function writeUiClientPacks(files = renderUiClientPacks()): Promise<void> {
  const directory = path.join(repoRoot, UI_CLIENT_PACK_DIR);
  await mkdir(directory, { recursive: true });
  const expected = new Set([...files.keys()].map((file) => path.basename(file)));
  for (const entry of await readdir(directory)) {
    if (entry.endsWith(".generated.json") && !expected.has(entry)) await rm(path.join(directory, entry));
  }
  for (const [file, contents] of files) await writeFile(path.join(repoRoot, file), contents);
}

function describeSizes(files: Map<string, string>): string {
  return [...files].map(([file, contents]) => {
    const raw = Buffer.byteLength(contents);
    const gzip = gzipSync(contents, { level: 9 }).byteLength;
    return `${path.basename(file).padEnd(40)} ${String(Object.keys(JSON.parse(contents)).length).padStart(5)} keys ${String(raw).padStart(8)} B ${String(gzip).padStart(7)} B gzip`;
  }).join("\n");
}

if (import.meta.main) {
  const files = renderUiClientPacks();
  if (process.argv.includes("--write")) {
    await writeUiClientPacks(files);
    console.log(`Wrote ${files.size} client message packs to ${UI_CLIENT_PACK_DIR}\n${describeSizes(files)}`);
  } else {
    const stale: string[] = [];
    for (const [file, contents] of files) {
      const current = await readFile(path.join(repoRoot, file), "utf8").catch(() => "");
      if (current !== contents) stale.push(file);
    }
    const directory = path.join(repoRoot, UI_CLIENT_PACK_DIR);
    const extra = existsSync(directory)
      ? (await readdir(directory)).filter((entry) => entry.endsWith(".generated.json") && !files.has(`${UI_CLIENT_PACK_DIR}/${entry}`))
      : [];
    if (stale.length > 0 || extra.length > 0) {
      console.error(`Client message packs are out of date: ${[...stale, ...extra].join(", ")}. Run: bun run translate:ui:packs --write`);
      process.exit(1);
    }
    console.log(`Client message packs match the compiled catalogs.\n${describeSizes(files)}`);
  }
}
