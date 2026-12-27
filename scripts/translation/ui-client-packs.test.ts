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

const messageCalls = new Map<string, Array<{ kind: string; key: string }>>();

function messageCallsIn(file: string) {
  let calls = messageCalls.get(file);
  if (!calls) {
    calls = [...read(file).matchAll(CALL)].map((match) => {
      const text = (match[2] ?? match[3] ?? match[4] ?? "").replace(/\\(.)/g, (_, ch: string) => (ch === "n" ? "\n" : ch));
      return { kind: match[1]!, key: uiMessageId(text) };
    });
    messageCalls.set(file, calls);
  }
  return calls;
}

function literalMessageKeys(scope: Scope): Set<string> {
  const keys = new Set<string>();
  const collect = (file: string, kinds: ReadonlySet<string>) => {
    if (!/\.(tsx?|jsx?|mjs)$/.test(file) || file.startsWith("src/i18n/")) return;
    for (const { kind, key } of messageCallsIn(file)) if (kinds.has(kind)) keys.add(key);
  };
  for (const file of scope.client) collect(file, new Set(["t", "msg"]));
  for (const file of scope.server) collect(file, new Set(["msg"]));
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
      for (const { page, pack, keys } of routeKeys) {
        const route = readPack(locale, pack);
        const missing = keys.filter((key) => key in catalog && !(key in core) && !(key in route));
        expect(missing, `${locale} ${page} (${pack} pack)`).toEqual([]);
        const changed = Object.entries(route).filter(([key, value]) => value !== catalog[key]);
        expect(changed, `${locale} ${pack} pack`).toEqual([]);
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
