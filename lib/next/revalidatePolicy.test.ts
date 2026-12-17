import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { expectedPageRevalidateSeconds } from "./revalidatePolicy";

const APP = path.resolve(__dirname, "../../src/app");

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(full);
    return /^(page|layout)\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

describe("public page revalidation", () => {
  const declared = routeFiles(APP).flatMap((file) => {
    const text = readFileSync(file, "utf8");
    const line = /^export const revalidate\b.*$/m.exec(text)?.[0];
    if (!line) return [];
    const route = path.relative(APP, path.dirname(file)).split(path.sep).filter((segment) => !/^\(.*\)$/.test(segment)).join("/");
    return [{ route, line }];
  });

  it("finds the public routes", () => {
    expect(declared.length).toBeGreaterThan(50);
  });

  it("declares each window as the static number Next can read", () => {
    const mismatched = declared.flatMap(({ route, line }) => {
      const expected = `export const revalidate = ${expectedPageRevalidateSeconds(route)};`;
      return line === expected ? [] : [`${route}: ${line} (expected ${expected})`];
    });
    expect(mismatched).toEqual([]);
  });
});
