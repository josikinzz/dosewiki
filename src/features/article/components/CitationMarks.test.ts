import fs from "node:fs";
import path from "node:path";
import { parse } from "postcss";
import { describe, expect, it } from "vitest";
import { CITATION_LINK_CLASS_NAME } from "./CitationMarks.shared";

function readDeclMap(filePath: string, selector: string): Record<string, string> {
  const css = fs.readFileSync(path.resolve(process.cwd(), filePath), "utf8");
  const decls: Record<string, string> = {};
  parse(css).walkRules((rule) => {
    if (rule.selector.trim() !== selector) return;
    rule.walkDecls((decl) => {
      decls[decl.prop] = decl.value;
    });
  });
  return decls;
}

describe("inline citation marker wrapping", () => {
  it("keeps individual citation links from wrapping digits inside long clusters", () => {
    expect(CITATION_LINK_CLASS_NAME.split(/\s+/)).toContain("whitespace-nowrap");

    for (const [filePath, selector] of [
      ["src/styles/article-citations.css", ".theme-inline-citations > .theme-citation-marker"],
      ["src/styles/utilities-theme.css", ".theme-citation-marker"],
    ] as const) {
      const decls = readDeclMap(filePath, selector);
      expect(decls["white-space"], `${filePath} ${selector}`).toBe("nowrap");
      expect(decls["overflow-wrap"], `${filePath} ${selector}`).toBe("normal");
      expect(decls["word-break"], `${filePath} ${selector}`).toBe("normal");
    }
  });

  it("still allows clusters of 4+ citations to wrap between markers", () => {
    const shortClusterDecls = readDeclMap(
      "src/styles/article-citations.css",
      ".theme-inline-citations:not(:has(> :nth-child(4)))",
    );
    expect(shortClusterDecls["white-space"]).toBe("nowrap");
  });
});
