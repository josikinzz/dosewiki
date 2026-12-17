import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { verifyArtifact } from "./verify-artifact.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const budgets = JSON.parse(readFileSync(path.join(repoRoot, "scripts/perf/budgets.json"), "utf8"));

function buildFixture(files) {
  const root = mkdtempSync(path.join(os.tmpdir(), "dosewiki-artifact-"));
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), content);
  }
  return root;
}

const homeHtml = (links) => `<!DOCTYPE html><html><head>${links}</head><body></body></html>`;
const fullFloors = Object.fromEntries(
  Object.entries(budgets.prerender.floors).flatMap(([route, floor]) =>
    Array.from({ length: floor }, (_, index) => [`${route}-${index}`, { srcRoute: route }]),
  ),
);

function run(files, overrides = {}) {
  const buildDirectory = buildFixture(files);
  try {
    return verifyArtifact({ buildDirectory, budgets, surface: "public", flavor: "dosewiki", ...overrides });
  } finally {
    rmSync(buildDirectory, { recursive: true, force: true });
  }
}

const healthy = {
  "server/app/index.html": homeHtml('<link rel="stylesheet" href="/_next/static/css/app.css" data-precedence="next"/>'),
  "static/css/app.css": "body{color:red}",
  "static/chunks/app.js": 'self.x={"messages":{"Search":"搜索"}}',
  "server/app/page.js.nft.json": JSON.stringify({ version: 1, files: ["../../node_modules/react/index.js"] }),
  "prerender-manifest.json": JSON.stringify({ routes: fullFloors }),
};

test("a healthy public build passes", () => {
  const { failures, warnings, lines } = run(healthy);
  assert.deepEqual(failures, []);
  assert.deepEqual(warnings, []);
  assert.match(lines.join("\n"), /blocking CSS on \/ \((?:html|manifest)\): 1 sheets/);
});

test("a chroma sheet in the default head and oversized CSS fail", () => {
  const big = "a".repeat(budgets.css.defaultBlockingRawBytes + 1);
  const { failures } = run({
    ...healthy,
    "server/app/index.html": homeHtml(
      '<link rel="stylesheet" href="/_next/static/css/app.css"/><link id="appearance-chroma-fun-dark" rel="stylesheet" href="/appearance-chroma-fun-dark.css?v=1"/>',
    ),
    "static/css/app.css": big,
  });
  assert.equal(failures.length, 2, failures.join("\n"));
  assert.match(failures[0], /links \/appearance-chroma-fun-dark\.css\?v=1 before first paint/);
  assert.match(failures[1], /bytes raw, over the/);
});

test("a full catalog in a client chunk and a traced corpus snapshot fail", () => {
  const catalog = JSON.parse(readFileSync(path.join(repoRoot, "content/i18n/messages/zh-Hans.json"), "utf8"));
  const icons = readFileSync(path.join(repoRoot, "src/components/common/iconData.generated.json"), "utf8");
  const { failures } = run({
    ...healthy,
    "static/chunks/catalog.js": `self.m=${JSON.stringify(catalog)}`,
    "static/chunks/icons.js": `self.i=${JSON.stringify(JSON.parse(icons))}`,
    "server/app/[slug]/page.js.nft.json": JSON.stringify({ files: ["../../../.build-cache/public-corpus-snapshot.jsonl"] }),
  });
  assert.equal(failures.length, 3, failures.join("\n"));
  assert.match(failures.join("\n"), /static\/chunks\/catalog\.js carries the full zh-Hans catalog/);
  assert.match(failures.join("\n"), /static\/chunks\/icons\.js carries the full icon catalog/);
  assert.match(failures.join("\n"), /traces \.\.\/\.\.\/\.\.\/\.build-cache\/public-corpus-snapshot\.jsonl/);
});

test("provisional prerender floors and build ceilings warn, and fail once final", () => {
  const files = {
    ...healthy,
    "prerender-manifest.json": JSON.stringify({ routes: { "/lsd": { srcRoute: "/[slug]" } } }),
    "build-timing.json": JSON.stringify({ snapshot: { captured: true, seconds: 9999 }, phases: { staticGeneration: 9999 } }),
  };
  const provisional = run(files);
  assert.deepEqual(provisional.failures, []);
  assert.match(provisional.warnings.join("\n"), new RegExp(`\\/\\[slug\\] prerendered 1 pages, under its floor of ${budgets.prerender.floors["/[slug]"]}`));
  assert.match(provisional.warnings.join("\n"), /corpus snapshot took 9999s/);
  const final = structuredClone(budgets);
  final.prerender.provisional = false;
  final.build.provisional = false;
  const buildDirectory = buildFixture(files);
  try {
    const result = verifyArtifact({ buildDirectory, budgets: final, surface: "public", flavor: "dosewiki" });
    assert.ok(result.failures.length >= 3, result.failures.join("\n"));
  } finally {
    rmSync(buildDirectory, { recursive: true, force: true });
  }
});

test("an editor build skips the public page and client-catalog checks", () => {
  const icons = readFileSync(path.join(repoRoot, "src/components/common/iconData.generated.json"), "utf8");
  const { failures } = run({ "static/chunks/icons.js": `self.i=${JSON.stringify(JSON.parse(icons))}` }, { surface: "editor" });
  assert.deepEqual(failures, []);
});

test("an effectindex build uses its Pro-light blocking CSS budget", () => {
  const betweenBudgets = "a".repeat(budgets.css.defaultBlockingRawBytes + 5000);
  const ok = run(
    {
      ...healthy,
      "static/css/app.css": betweenBudgets,
    },
    { surface: "public", flavor: "effectindex" },
  );
  assert.deepEqual(ok.failures, []);

  const tooBig = "a".repeat(budgets.css.effectIndexDefaultBlockingRawBytes + 1);
  const fail = run(
    {
      ...healthy,
      "static/css/app.css": tooBig,
    },
    { surface: "public", flavor: "effectindex" },
  );
  assert.equal(fail.failures.length, 1, fail.failures.join("\n"));
  assert.match(fail.failures[0], /bytes raw, over the/);
});

test("finds prerendered home HTML relocated by Vercel onBuildComplete adapter", () => {
  const root = buildFixture({
    ".vercel/output/functions/index.prerender-fallback.html": homeHtml(
      '<link rel="stylesheet" href="/_next/static/css/app.css"/>',
    ),
    ".vercel/output/static/_next/static/css/app.css": "body{color:green}",
    ".next/static/chunks/app.js": 'self.x={"messages":{"Search":"搜索"}}',
    ".next/server/app/page.js.nft.json": JSON.stringify({ version: 1, files: [] }),
    ".next/prerender-manifest.json": JSON.stringify({ routes: fullFloors }),
  });
  try {
    const { failures, lines } = verifyArtifact({
      buildDirectory: path.join(root, ".next"),
      budgets,
      surface: "public",
      flavor: "dosewiki",
      root,
    });
    assert.deepEqual(failures, []);
    assert.match(lines.join("\n"), /blocking CSS on \/ \((?:html|manifest)\): 1 sheets/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("falls back to page_client-reference-manifest when Vercel adapter removes index.html and ignores global-error CSS", () => {
  const root = buildFixture({
    ".next/static/css/app.css": "body{color:blue}",
    ".next/static/css/global-error.css": "a".repeat(budgets.css.defaultBlockingRawBytes + 1000),
    ".next/static/chunks/app.js": 'self.x={"messages":{"Search":"搜索"}}',
    ".next/server/app/page_client-reference-manifest.js":
      'globalThis.__RSC_MANIFEST={"/page":{"entryCSSFiles":{"/repo/src/app/layout":[{"inlined":false,"path":"static/css/app.css"}],"/repo/src/app/global-error":[{"inlined":false,"path":"static/css/global-error.css"}]}}}',
    ".next/server/app/page.js.nft.json": JSON.stringify({ version: 1, files: [] }),
    ".next/prerender-manifest.json": JSON.stringify({ routes: { "/": { srcRoute: "/" }, ...fullFloors } }),
  });
  try {
    const { failures, lines } = verifyArtifact({
      buildDirectory: path.join(root, ".next"),
      budgets,
      surface: "public",
      flavor: "dosewiki",
      root,
    });
    assert.deepEqual(failures, []);
    assert.match(lines.join("\n"), /blocking CSS on \/ \((?:html|manifest)\): 1 sheets/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
