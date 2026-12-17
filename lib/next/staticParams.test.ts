import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  getPublicSubstanceLookup: vi.fn(async () => [
    { slug: "lsd", priority: "high" },
    { slug: "rare-thing", priority: "low" },
  ]),
  getPublicRoutePlan: vi.fn(async () => ({
    staticPaths: [],
    families: { effects: [{ path: "/effects/euphoria", params: { effectSlug: "euphoria" } }] },
  })),
  getPublicChemicalClassKeys: vi.fn(() => ["tryptamines"]),
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("../data/publicData", () => ({ getPublicSubstanceLookup: mocks.getPublicSubstanceLookup }));
vi.mock("../data/publicChemicalClassIndex", () => ({
  getPublicChemicalClassKeys: mocks.getPublicChemicalClassKeys,
}));
vi.mock("./publicRoutePlan", () => ({
  getPublicRoutePlan: mocks.getPublicRoutePlan,
  getPublicRouteParams: (plan: { families: Record<string, { params: unknown }[]> }, family: string) =>
    plan.families[family]?.map((entry) => entry.params) ?? [],
}));

const PROBE = "__editor_dynamic_probe__";

async function loadFor(surface: "public" | "editor", flavor: "dosewiki" | "effectindex") {
  vi.resetModules();
  vi.stubEnv("DOSEWIKI_BUILD_SURFACE", surface);
  vi.stubEnv("NEXT_PUBLIC_SITE_FLAVOR", flavor);
  return import("./staticParams");
}

describe("route static params by build surface", () => {
  beforeEach(() => {
    mocks.connection.mockClear();
    mocks.getPublicSubstanceLookup.mockClear();
    mocks.getPublicRoutePlan.mockClear();
    mocks.getPublicChemicalClassKeys.mockClear();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("gives the editor build one probe param per route and never reads the corpus", async () => {
    const params = await loadFor("editor", "dosewiki");
    expect(params.EDITOR_DYNAMIC_PROBE).toBe(PROBE);
    expect(await params.getStaticSubstanceParams("en")).toEqual([{ slug: PROBE }]);
    expect(await params.getStaticSubstanceParams("ru")).toEqual([{ slug: PROBE }]);
    expect(await params.getStaticEffectParams("en")).toEqual([{ effectSlug: PROBE }]);
    expect(await params.getStaticPsychoactiveSummaryParams("en")).toEqual([{ summaryPath: [PROBE] }]);
    expect(await params.getStaticMechanismQualifierParams("en")).toEqual([
      { mechanismSlug: PROBE, qualifierSlug: PROBE },
    ]);
    expect(await params.getStaticChemicalClassParams("zh-Hans")).toEqual([{ classKey: PROBE }]);
    const load = vi.fn(() => [{ slug: "real" }]);
    expect(await params.routeStaticParams({ slug: PROBE }, load)).toEqual([{ slug: PROBE }]);
    expect(load).not.toHaveBeenCalled();
    expect(mocks.getPublicSubstanceLookup).not.toHaveBeenCalled();
    expect(mocks.getPublicRoutePlan).not.toHaveBeenCalled();
    expect(mocks.getPublicChemicalClassKeys).not.toHaveBeenCalled();
  });

  it("keeps the public dosewiki build on its real prerender list", async () => {
    const params = await loadFor("public", "dosewiki");
    expect(await params.getStaticSubstanceParams("en")).toEqual([{ slug: "lsd" }, { slug: "rare-thing" }]);
    expect(await params.getStaticSubstanceParams("nl")).toEqual([]);
    expect(await params.getStaticEffectParams("ru")).toEqual([{ effectSlug: "euphoria" }]);
    expect(await params.getStaticChemicalClassParams("en")).toEqual([{ classKey: "tryptamines" }]);
    expect(await params.routeStaticParams({ slug: PROBE }, () => [])).toEqual([]);
  });

  it("keeps the effectindex build on English-only prerendering", async () => {
    const params = await loadFor("public", "effectindex");
    expect(await params.getStaticSubstanceParams("en")).toEqual([{ slug: "lsd" }, { slug: "rare-thing" }]);
    expect(await params.getStaticSubstanceParams("zh-Hans")).toEqual([]);
    expect(await params.getStaticEffectParams("ru")).toEqual([]);
    expect(await params.getStaticChemicalClassParams("zh-Hans")).toEqual([]);
  });

  it("defers editor renders to request time and leaves public renders static", async () => {
    const params = await loadFor("public", "dosewiki");
    vi.stubEnv("NEXT_PUBLIC_EDITOR_BUILD", "false");
    await params.renderEditorOnRequest();
    expect(mocks.connection).not.toHaveBeenCalled();
    vi.stubEnv("NEXT_PUBLIC_EDITOR_BUILD", "true");
    await params.renderEditorOnRequest();
    expect(mocks.connection).toHaveBeenCalledTimes(1);
  });
});

const APP = path.resolve(__dirname, "../../src/app");

function pageFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return pageFiles(full);
    return entry.name === "page.tsx" ? [full] : [];
  });
}

function functionBody(source: string, signature: RegExp): string | null {
  const start = source.search(signature);
  if (start < 0) return null;
  let index = source.indexOf("(", start);
  for (let depth = 0; index < source.length; index++) {
    if (source[index] === "(") depth++;
    else if (source[index] === ")" && --depth === 0) break;
  }
  const open = source.indexOf("{", index);
  return source.slice(open + 1, open + 400);
}

describe("pages with generateStaticParams", () => {
  const pages = pageFiles(APP)
    .map((file) => ({ route: path.relative(APP, file), source: readFileSync(file, "utf8") }))
    .filter(({ source }) => /export (async )?function generateStaticParams\(/.test(source));

  it("finds every parameterized page", () => {
    expect(pages.length).toBeGreaterThanOrEqual(48);
  });

  it("route their params through the editor probe and reach connection() before any data read", () => {
    const offenders = pages.flatMap(({ route, source }) => {
      const problems: string[] = [];
      const staticParams = functionBody(source, /export (async )?function generateStaticParams\(/) ?? "";
      if (!/\b(routeStaticParams|getStatic[A-Za-z]+Params)\(/.test(staticParams)) {
        problems.push(`${route}: generateStaticParams bypasses the editor probe`);
      }
      for (const [label, signature] of [
        ["generateMetadata", /export async function generateMetadata\(/],
        ["page", /export default async function [A-Za-z]+\(/],
      ] as const) {
        const body = functionBody(source, signature);
        if (body !== null && !/^\s*await renderEditorOnRequest\(\);/.test(body)) {
          problems.push(`${route}: ${label} does not start with renderEditorOnRequest()`);
        }
      }
      return problems;
    });
    expect(offenders).toEqual([]);
  });
});
