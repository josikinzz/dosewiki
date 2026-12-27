import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { CLIENT_MESSAGE_LOCALES, MIRROR_ROUTE_DIRECTORY_PACKS, ROUTE_MESSAGE_PACKS } from "../../src/i18n/routeMessagePacks";
import { uiMessageId } from "../../src/i18n/uiMessageDefinitions";
import { clientModules, coreEntries, mirrorRoutePages, reach, renderUiClientPacks, uiClientPackFile, type Scope } from "./ui-client-packs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (relative: string) => readFileSync(path.join(repoRoot, relative), "utf8");
const readPack = (locale: string, pack: string): Record<string, string> => JSON.parse(read(uiClientPackFile(locale, pack)));
const CALL = /\b(t|msg)\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`((?:[^`\\$]|\\.)*)`)/g;

const literalCache = new Map<string, { client: string[]; server: string[] }>();

function literalMessageKeys(scope: Scope): Set<string> {
  const keys = new Set<string>();
  for (const side of ["client", "server"] as const) {
    for (const file of scope[side]) {
      if (!/\.(tsx?|jsx?|mjs)$/.test(file) || file.startsWith("src/i18n/")) continue;
      let literals = literalCache.get(file);
      if (!literals) {
        literals = { client: [], server: [] };
        for (const match of read(file).matchAll(CALL)) {
          const text = (match[2] ?? match[3] ?? match[4] ?? "").replace(/\\(.)/g, (_, ch: string) => (ch === "n" ? "\n" : ch));
          const key = uiMessageId(text);
          literals.client.push(key);
          if (match[1] === "msg") literals.server.push(key);
        }
        literalCache.set(file, literals);
      }
      for (const key of literals[side]) keys.add(key);
    }
  }
  return keys;
}

describe("client UI message packs", () => {
  it("match the compiled catalogs and the mirror route source", () => {
    for (const [file, contents] of renderUiClientPacks()) expect(read(file), file).toBe(contents);
  }, 30_000);

  it("keep every full locale catalog out of client modules", () => {
    const leaked = [...clientModules()].filter((file) => file.startsWith("content/i18n/messages/"));
    expect(leaked).toEqual([]);
    expect(read("src/i18n/ChineseMessagesProvider.tsx")).toContain('from "./packs/zh-Hans.core.generated.json"');
    expect(read("src/i18n/RussianMessagesProvider.tsx")).toContain('from "./packs/ru.core.generated.json"');
  }, 30_000);

  it("cover every client message literal of each mirror route with the core or mounted route pack", () => {
    const coreKeys = literalMessageKeys(reach(coreEntries()));
    const routeKeys = mirrorRoutePages().map(({ page, pack, entries }) => ({
      page,
      pack,
      keys: [...literalMessageKeys(reach(entries))],
    }));
    for (const locale of CLIENT_MESSAGE_LOCALES) {
      const catalog = JSON.parse(read(`content/i18n/messages/${locale}.json`)) as Record<string, string>;
      const core = readPack(locale, "core");
      const uncovered = [...coreKeys].filter((key) => key in catalog && !(key in core));
      expect(uncovered, `${locale} core`).toEqual([]);
      const packs = new Map<string, Record<string, string>>();
      for (const { page, pack, keys } of routeKeys) {
        let route = packs.get(pack);
        if (!route) {
          route = readPack(locale, pack);
          for (const [key, value] of Object.entries(route)) expect(value, key).toBe(catalog[key]);
          packs.set(pack, route);
        }
        const missing = keys.filter((key) => key in catalog && !(key in core) && !(key in route));
        expect(missing, `${locale} ${page} (${pack} pack)`).toEqual([]);
      }
    }
  }, 30_000);

  it("mount one route pack loader per locale and family under each mirror layout", () => {
    const loader = read("src/i18n/LocaleRouteMessages.tsx");
    for (const locale of CLIENT_MESSAGE_LOCALES) {
      for (const pack of ROUTE_MESSAGE_PACKS) {
        expect(loader).toContain(`import("./packs/${locale}.${pack}.generated.json")`);
      }
    }
    expect(read("src/app/zh/layout.tsx")).toContain('<LocaleRouteMessages locale="zh-Hans">');
    expect(read("src/app/ru/layout.tsx")).toContain('<LocaleRouteMessages locale="ru">');
  });

  it("assign every static mirror route directory to a named pack", () => {
    for (const root of ["src/app/zh", "src/app/ru"]) {
      const directories = readdirSync(path.join(repoRoot, root)).filter((entry) =>
        statSync(path.join(repoRoot, root, entry)).isDirectory() && !entry.startsWith("[") && entry !== "articles");
      expect(directories.filter((entry) => !(entry in MIRROR_ROUTE_DIRECTORY_PACKS)), root).toEqual([]);
    }
  });
});
