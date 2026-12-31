import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import fa from "@content/i18n/messages/fa.json";
import { COPY_BLOCK_DEFAULTS } from "@/data/content/copyBlocks";
import { setRequestLocale, t } from "@/i18n/server";
import { uiMessageId } from "@/i18n/uiMessageDefinitions";

vi.mock("react", () => ({
  cache: (create: () => unknown) => {
    const value = create();
    return () => value;
  },
}));

describe.each(["code", "license", "how"])("docs/%s translations", (page) => {
  const source = readFileSync(new URL(`./${page}/page.tsx`, import.meta.url), "utf8");
  const prefix = `docs-${page}-`;

  it("translates text and each list item before rendering", () => {
    const raw = source
      .replace(/\bt\(\s*copy\.text\(/g, "")
      .replace(/copy\.items\("[^"]+"\)\.map\(\(text\) => t\(text\)\)/g, "");
    expect(raw.match(/copy\.(?:text|items)\s*\(/g)).toBeNull();
  });

  it("resolves every copy block and TOC label through the Persian catalog", () => {
    setRequestLocale("fa");
    const catalog: Record<string, string> = fa;
    const blocks = COPY_BLOCK_DEFAULTS.filter(({ key }) => key.startsWith(prefix));
    const keys = new Set(blocks.map(({ key }) => key));
    const referenced = Array.from(source.matchAll(/"(docs-(?:code|license|how)-[^"]+)"/g), (match) => match[1]);
    if (page === "how") {
      for (const [, id] of source.matchAll(/\{ id: "([^"]+)", icon:/g)) {
        referenced.push(`docs-how-toc-${id}`);
      }
    }
    expect(new Set(referenced)).toEqual(keys);
    for (const { key, body, items } of blocks) {
      for (const text of items ?? [body ?? ""]) {
        const expected = catalog[uiMessageId(text)];
        expect(expected, key).toBeTruthy();
        expect(t(text), key).toBe(expected);
      }
    }
  });
});
