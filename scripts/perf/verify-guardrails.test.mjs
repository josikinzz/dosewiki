import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  checkBudgets,
  checkClientCatalogImports,
  checkEmptyStaticParams,
  checkGalleryTileBlur,
  checkLinkPrefetch,
  checkNextConfig,
  checkPublicCssBoundary,
  checkSpeculationRules,
  loadBudgets,
  runGuardrails,
} from "./verify-guardrails.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const budgets = loadBudgets(repoRoot);

function fixture(files) {
  const root = mkdtempSync(path.join(os.tmpdir(), "dosewiki-guardrails-"));
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), content);
  }
  return root;
}

function withFixture(files, run) {
  const root = fixture(files);
  try {
    return run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("the checkout passes every guardrail", () => {
  assert.deepEqual(runGuardrails(repoRoot, budgets), []);
});

test("an eager SmartLink or a prefetching public next/link fails", () => {
  const failures = withFixture(
    {
      "src/features/a/Eager.tsx": `export const A = () => <SmartLink\n  href="/x"\n  eager\n>x</SmartLink>;`,
      "src/features/a/Public.tsx": `import Link from "next/link";\nexport const B = () => <Link href={"/x"} className="a">x</Link>;`,
      "src/features/a/Quiet.tsx": `import Anchor from "next/link";\nexport const C = () => <Anchor href="/x" prefetch={false}>x</Anchor>;`,
      "src/features/dev/Editor.tsx": `import Link from "next/link";\nexport const D = () => <Link href="/dev">x</Link>;`,
    },
    (root) => checkLinkPrefetch(root, budgets),
  );
  assert.equal(failures.length, 2);
  assert.match(failures[0], /Eager\.tsx:1 renders <SmartLink eager>/);
  assert.match(failures[1], /Public\.tsx:2 renders next\/link without prefetch=\{false\}/);
});

test("a client module that reaches a full catalog through any import fails", () => {
  const failures = withFixture(
    {
      "content/i18n/messages/zh-Hans.json": "{}",
      "src/components/common/iconData.generated.json": "{}",
      "src/i18n/helper.ts": `import zh from "@content/i18n/messages/zh-Hans.json";\nexport default zh;`,
      "src/features/a/Widget.tsx": `"use client";\nimport helper from "@/i18n/helper";\nexport default helper;`,
      "src/features/a/Icons.tsx": `'use client';\nimport icons from "../../components/common/iconData.generated.json";\nexport default icons;`,
      "src/features/a/TypeOnly.tsx": `"use client";\nimport type zh from "@content/i18n/messages/zh-Hans.json";\nexport type Z = typeof zh;`,
      "src/features/a/Server.tsx": `import zh from "@content/i18n/messages/zh-Hans.json";\nexport default zh;`,
      "src/i18n/serverMessages.ts": `import "server-only";\nimport zh from "@content/i18n/messages/zh-Hans.json";\nexport default zh;`,
      "src/features/a/Allowed.tsx": `"use client";\nimport messages from "@/i18n/serverMessages";\nexport default messages;`,
    },
    (root) => checkClientCatalogImports(root, budgets),
  );
  assert.equal(failures.length, 2);
  assert.match(failures[0], /Icons\.tsx is a client module that bundles the full icon catalog/);
  assert.match(failures[1], /Widget\.tsx -> src\/i18n\/helper\.ts -> content\/i18n\/messages\/zh-Hans\.json/);
});

test("a blurred gallery tile fails", () => {
  const failures = withFixture(
    { "src/features/effects/gallery/GalleryMediaTile.tsx": `export const T = () => <div className="backdrop-blur-sm" />;` },
    (root) => checkGalleryTileBlur(root),
  );
  assert.equal(failures.length, 1);
});

test("next.config.ts must keep immutable versioned assets and a deploy-independent webpack cache", () => {
  const source = readFileSync(path.join(repoRoot, "next.config.ts"), "utf8");
  assert.deepEqual(withFixture({ "next.config.ts": source }, (root) => checkNextConfig(root)), []);
  const coldCache = source.replace(
    /config\.cache\.version = `([^`]*)`;/,
    "config.cache.version = `$1|deploy:${resolvedConfig.deploymentId}`;",
  );
  assert.notEqual(coldCache, source);
  const withoutMaps = source.replace(/versionedAssetDirectories = \["icons", "maps",/, 'versionedAssetDirectories = ["icons",');
  assert.notEqual(withoutMaps, source);
  const coldFailures = withFixture({ "next.config.ts": coldCache }, (root) => checkNextConfig(root));
  assert.equal(coldFailures.length, 1);
  assert.match(coldFailures[0], /cold cache/);
  const mapFailures = withFixture({ "next.config.ts": withoutMaps }, (root) => checkNextConfig(root));
  assert.equal(mapFailures.length, 1);
  assert.match(mapFailures[0], /\/maps\//);
});

test("a public dynamic route that prerenders nothing fails unless allowlisted", () => {
  const routes = Object.fromEntries(
    budgets.allowlists.emptyStaticParams.routes.map((route) => [route, "export function generateStaticParams() { return []; }"]),
  );
  const failures = withFixture(
    {
      ...routes,
      "src/app/effects/[effectSlug]/page.tsx": "export async function generateStaticParams() {\n  return [];\n}",
      "src/app/reports/[slug]/page.tsx": "export const generateStaticParams = async () => [];",
      "src/app/articles/[slug]/page.tsx": "export async function generateStaticParams() { return loadArticles(); }",
      "src/app/dev/[tool]/page.tsx": "export function generateStaticParams() { return []; }",
    },
    (root) => checkEmptyStaticParams(root, budgets),
  );
  assert.deepEqual(
    failures.map((failure) => failure.split(" ")[0]),
    ["src/app/effects/[effectSlug]/page.tsx", "src/app/reports/[slug]/page.tsx"],
  );
});

test("each budgeted asset fails once it grows past its ceiling", () => {
  const tight = structuredClone(budgets);
  tight.i18n["zh-Hans"].core = 10;
  tight.icons.chromeSpriteSymbols = 5;
  tight.replications.initialArtistRails = 1;
  tight.css.bakedChromaDefaultsRawBytes = 100;
  const failures = checkBudgets(repoRoot, tight);
  assert.equal(failures.length, 4, failures.join("\n"));
  assert.match(failures.join("\n"), /zh-Hans\.core\.generated\.json is \d+ bytes, over the 10 bytes budget/);
  assert.match(failures.join("\n"), /inline chrome sprite is \d+ symbols, over the 5 symbols budget/);
  assert.match(failures.join("\n"), /ARTIST_RAIL_INITIAL is 4 items, over the 1 items budget/);
  assert.match(failures.join("\n"), /chroma-fun-dark-defaults\.generated\.css is \d+ bytes/);
});

test("public CSS that scans editor-only source fails", () => {
  const failures = withFixture(
    {
      "src/app/_styles/dosewiki.ts": `import "./dosewiki-sheets";\nimport "../../styles.css";\n`,
      "src/app/_styles/effectindex.ts": `import "../../styles.public.css";\n`,
      "src/app/_styles/dosewiki-sheets.ts": `import "../../styles/font-type.css";\n`,
      "src/app/_styles/dosewiki-editor.ts": `import "./dosewiki-sheets";\nimport "../../styles.public.css";\n`,
      "src/styles.public.css": `@import "./styles.css";\n@source not "./features/dev";\n`,
    },
    (root) => checkPublicCssBoundary(root, budgets),
  );
  assert.ok(failures.some((failure) => /dosewiki\.ts imports src\/styles\.css/.test(failure)));
  assert.ok(failures.some((failure) => /no longer excludes \.\/app\/dev/.test(failure)));
  assert.ok(failures.some((failure) => /dosewiki-editor\.ts must import src\/styles\.css/.test(failure)));
  assert.ok(!failures.some((failure) => /effectindex/.test(failure)));
});

test("speculation rules that prefetch SmartLinks, or a pointerdown prefetch, fail", () => {
  const failures = withFixture(
    {
      "lib/next/speculationRules.ts": `export const RULES = '[rel~=nofollow]';`,
      "src/components/common/SmartLink.tsx": [
        "const handlePointerDown = useCallback(",
        "    () => {",
        "      prefetchOnIntent();",
        "    },",
        "    [prefetchOnIntent],",
        "  );",
        "export const L = () => <Link prefetch={false} />;",
      ].join("\n"),
    },
    (root) => checkSpeculationRules(root),
  );
  assert.equal(failures.length, 3);
  assert.match(failures[0], /no longer excludes \[data-smart-link\]/);
  assert.match(failures[1], /no longer marks its anchor/);
  assert.match(failures[2], /prefetches on pointerdown/);
});
