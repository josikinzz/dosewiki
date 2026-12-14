#!/usr/bin/env node
// Post-build performance verifier. scripts/deploy/vercel-build.mjs runs it
// after the editor artifact audit and the prerender census; it reads only the
// build directory and the checkout, never the network or the database.
//
// Hard failures: blocking CSS on / over budget, a chroma sheet linked for the
// default reader, a full locale or icon catalog in a client chunk, and a
// server trace that ships the build-only corpus snapshot. Provisional budgets
// (prerender floors and build seconds) warn until budgets.json marks them final.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { gzipSync } from "node:zlib";
import { normalizeSiteFlavor, resolveBuildDirectory, resolveBuildSurface } from "../build/build-surface.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FULL_CATALOG_SHARE = 0.5;
const ICON_CATALOG_ENTRY = /"[a-z][a-z0-9-]*:[a-z0-9-]+":"[a-z0-9-]+"/g;
const ICON_CATALOG_ENTRY_LIMIT = 200;

function walk(directory, predicate, out = []) {
  if (!existsSync(directory)) return out;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const child = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(child, predicate, out);
    else if (predicate(entry.name)) out.push(child);
  }
  return out;
}

function resolveHomeHtmlPath(buildDirectory, root) {
  const candidates = [
    path.join(buildDirectory, "server", "app", "index.html"),
    path.join(root, ".vercel", "output", "functions", "index.prerender-fallback.html"),
    path.join(root, ".vercel", "output", "static", "index.html"),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

function resolveStylesheetPath(href, buildDirectory, root) {
  const cleanHref = decodeURIComponent(href.split("?")[0]);
  const candidates = href.startsWith("/_next/")
    ? [
        path.join(buildDirectory, cleanHref.slice("/_next/".length)),
        path.join(root, ".vercel", "output", "static", cleanHref.replace(/^\/+/, "")),
      ]
    : [
        path.join(root, "public", cleanHref.replace(/^\/+/, "")),
        path.join(root, ".vercel", "output", "static", cleanHref.replace(/^\/+/, "")),
      ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

function fallbackHomeCssHrefs(buildDirectory) {
  const prerenderManifestPath = path.join(buildDirectory, "prerender-manifest.json");
  if (!existsSync(prerenderManifestPath)) return null;
  const routes = JSON.parse(readFileSync(prerenderManifestPath, "utf8")).routes ?? {};
  if (!routes["/"]) return null;
  const clientManifestPath = path.join(buildDirectory, "server", "app", "page_client-reference-manifest.js");
  if (!existsSync(clientManifestPath)) return null;
  const manifestSource = readFileSync(clientManifestPath, "utf8");
  const sandbox = { globalThis: { __RSC_MANIFEST: {} } };
  vm.runInNewContext(manifestSource, sandbox, { timeout: 1000 });
  const entryCss = sandbox.globalThis.__RSC_MANIFEST?.["/page"]?.entryCSSFiles;
  if (!entryCss || typeof entryCss !== "object") return null;
  const hrefs = new Set();
  for (const [entryKey, files] of Object.entries(entryCss)) {
    // Only stylesheets attached to the home route itself (root layout + home page),
    // never error/not-found/global-error fallbacks that / does not link.
    if (/(?:^|\/)(?:error|global-error|not-found)$/.test(entryKey)) continue;
    for (const item of Array.isArray(files) ? files : []) {
      const cssPath = typeof item === "string" ? item : item?.path;
      if (typeof cssPath === "string" && cssPath.endsWith(".css")) {
        hrefs.add(cssPath.startsWith("/") ? cssPath : `/_next/${cssPath}`);
      }
    }
  }
  return [...hrefs];
}

/** Every stylesheet the prerendered home page links before first paint. */
export function checkBlockingCss(buildDirectory, budgets, { flavor, root = REPO_ROOT }) {
  const htmlPath = resolveHomeHtmlPath(buildDirectory, root);
  let hrefs = [];
  let source = "html";
  if (htmlPath) {
    const html = readFileSync(htmlPath, "utf8");
    const head = html.slice(0, Math.max(html.indexOf("</head>"), 0)) || html;
    for (const match of head.matchAll(/<link\b[^>]*>/g)) {
      const tag = match[0];
      if (!/\brel="stylesheet"/.test(tag)) continue;
      hrefs.push(/\bhref="([^"]+)"/.exec(tag)?.[1] ?? "");
    }
  } else {
    const manifestHrefs = fallbackHomeCssHrefs(buildDirectory);
    if (!manifestHrefs) {
      return {
        failures: [`${path.relative(root, path.join(buildDirectory, "server", "app", "index.html"))} is missing; the home page was not prerendered.`],
        report: null,
      };
    }
    hrefs = manifestHrefs;
    source = "manifest";
  }
  const failures = [];
  let raw = 0;
  let gzip = 0;
  const sheets = [];
  let largest = null;
  for (const href of hrefs) {
    if (/\/appearance-chroma-/.test(href) && flavor === "dosewiki") {
      failures.push(`/ links ${href} before first paint; default Fun dark readers must need no chroma sheet.`);
    }
    const local = resolveStylesheetPath(href, buildDirectory, root);
    if (!local) {
      failures.push(`/ links ${href}, which the build does not contain.`);
      continue;
    }
    const body = readFileSync(local);
    const sheetGz = gzipSync(body, { level: 9 }).length;
    raw += body.length;
    gzip += sheetGz;
    const name = path.basename(href.split("?")[0]);
    sheets.push(`${name}=${body.length}B`);
    if (!largest || body.length > largest.body.length) largest = { name, body };
  }
  const rawBudget = flavor === "effectindex"
    ? (budgets.css.effectIndexDefaultBlockingRawBytes ?? budgets.css.defaultBlockingRawBytes)
    : budgets.css.defaultBlockingRawBytes;
  const gzipBudget = flavor === "effectindex"
    ? (budgets.css.effectIndexDefaultBlockingGzipBytes ?? budgets.css.defaultBlockingGzipBytes)
    : budgets.css.defaultBlockingGzipBytes;
  let diagnostic = "";
  if ((raw > rawBudget || gzip > gzipBudget) && largest) {
    const text = largest.body.toString("utf8");
    const twBanners = (text.match(/tailwindcss/g) ?? []).length;
    const utilLayers = (text.match(/@layer utilities/g) ?? []).length;
    const hasMap = text.includes("sourceMappingURL");
    const utilIdx = text.indexOf("@layer utilities");
    const utilSample = utilIdx >= 0 ? text.slice(utilIdx, utilIdx + 180).replace(/\s+/g, " ") : "none";
    const tailSample = text.slice(-180).replace(/\s+/g, " ");
    diagnostic = ` [largest=${largest.name} tw=${twBanners} utilLayers=${utilLayers} sourceMap=${hasMap} util="${utilSample}" tail="${tailSample}"]`;
  }
  if (raw > rawBudget) {
    failures.push(`Blocking CSS on / (${source}: ${sheets.join(", ")}) is ${raw} bytes raw, over the ${rawBudget} byte budget.${diagnostic}`);
  }
  if (gzip > gzipBudget) {
    failures.push(`Blocking CSS on / (${source}: ${sheets.join(", ")}) is ${gzip} bytes gzipped, over the ${gzipBudget} byte budget.`);
  }
  return { failures, report: { sheets: sheets.length, raw, gzip, source, detail: sheets.join(", ") } };
}

function catalogFingerprints(root) {
  const packKeys = new Map();
  const packDirectory = path.join(root, "src", "i18n", "packs");
  for (const file of existsSync(packDirectory) ? readdirSync(packDirectory) : []) {
    const locale = file.split(".")[0];
    const keys = packKeys.get(locale) ?? new Set();
    for (const key of Object.keys(JSON.parse(readFileSync(path.join(packDirectory, file), "utf8")))) keys.add(key);
    packKeys.set(locale, keys);
  }
  const fingerprints = [];
  for (const [locale, keys] of packKeys) {
    const catalogPath = path.join(root, "content", "i18n", "messages", `${locale}.json`);
    if (!existsSync(catalogPath)) continue;
    // Translations, not English keys: every locale catalog shares the same keys.
    const serverOnly = Object.entries(JSON.parse(readFileSync(catalogPath, "utf8")))
      .filter(([key, value]) => !keys.has(key) && typeof value === "string" && value.length >= 12 && value !== key)
      .map(([, value]) => JSON.stringify(value).slice(1, -1));
    if (serverOnly.length >= 8) {
      fingerprints.push({
        locale,
        values: serverOnly.map((value) => [value, value.replace(/[\u0080-\uffff]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`)]),
      });
    }
  }
  return fingerprints;
}

/** Client chunks may carry route packs, never a whole locale catalog or the whole icon catalog. */
export function checkClientChunks(buildDirectory, root = REPO_ROOT) {
  const failures = [];
  const fingerprints = catalogFingerprints(root);
  const chunks = walk(path.join(buildDirectory, "static", "chunks"), (name) => name.endsWith(".js"));
  for (const chunk of chunks) {
    const source = readFileSync(chunk, "utf8");
    const relative = path.relative(buildDirectory, chunk);
    for (const { locale, values } of fingerprints) {
      const present = values.filter((forms) => forms.some((form) => source.includes(form))).length;
      if (present / values.length >= FULL_CATALOG_SHARE) {
        failures.push(`${relative} carries the full ${locale} catalog (${present} of ${values.length} server-only messages).`);
      }
    }
    const iconEntries = source.match(ICON_CATALOG_ENTRY)?.length ?? 0;
    if (iconEntries > ICON_CATALOG_ENTRY_LIMIT) {
      failures.push(`${relative} carries the full icon catalog (${iconEntries} prefixed icon names).`);
    }
  }
  return { failures, report: { chunks: chunks.length } };
}

/** The corpus snapshot exists only while next build runs; a server trace must never ship it. */
export function checkServerTraces(buildDirectory) {
  const failures = [];
  const traces = walk(path.join(buildDirectory, "server"), (name) => name.endsWith(".nft.json"));
  for (const trace of traces) {
    let files = [];
    try {
      files = JSON.parse(readFileSync(trace, "utf8")).files ?? [];
    } catch {
      failures.push(`${path.relative(buildDirectory, trace)} is not valid JSON.`);
      continue;
    }
    const leaked = files.filter((file) => /\.build-cache|public-corpus-snapshot/.test(file));
    if (leaked.length > 0) {
      failures.push(`${path.relative(buildDirectory, trace)} traces ${leaked[0]} into the deployment.`);
    }
  }
  return { failures, report: { traces: traces.length } };
}

export function checkPrerenderFloors(buildDirectory, budgets) {
  const manifestPath = path.join(buildDirectory, "prerender-manifest.json");
  if (!existsSync(manifestPath)) return { problems: ["prerender-manifest.json is missing."], report: null };
  const routes = JSON.parse(readFileSync(manifestPath, "utf8")).routes ?? {};
  const counts = {};
  for (const entry of Object.values(routes)) {
    const source = entry?.srcRoute;
    if (source) counts[source] = (counts[source] ?? 0) + 1;
  }
  const problems = [];
  for (const [route, floor] of Object.entries(budgets.prerender.floors)) {
    const count = counts[route] ?? 0;
    if (count < floor) problems.push(`${route} prerendered ${count} pages, under its floor of ${floor}.`);
  }
  return { problems, report: counts };
}

export function checkBuildSeconds(buildDirectory, budgets) {
  const timingPath = path.join(buildDirectory, "build-timing.json");
  if (!existsSync(timingPath)) return { problems: [], report: null };
  const timing = JSON.parse(readFileSync(timingPath, "utf8"));
  const problems = [];
  const snapshot = timing.snapshot?.captured ? timing.snapshot.seconds : null;
  if (Number.isFinite(snapshot) && snapshot > budgets.build.snapshotCaptureSeconds) {
    problems.push(`The corpus snapshot took ${snapshot}s, over the ${budgets.build.snapshotCaptureSeconds}s ceiling.`);
  }
  const staticGeneration = timing.phases?.staticGeneration;
  if (Number.isFinite(staticGeneration) && staticGeneration > budgets.build.staticGenerationSeconds) {
    problems.push(
      `Static generation took ${staticGeneration}s, over the ${budgets.build.staticGenerationSeconds}s ceiling.`,
    );
  }
  return { problems, report: { snapshot, staticGeneration } };
}

export function verifyArtifact({ buildDirectory, budgets, surface, flavor, root = REPO_ROOT }) {
  const failures = [];
  const warnings = [];
  const lines = [];
  const traces = checkServerTraces(buildDirectory);
  failures.push(...traces.failures);
  lines.push(`server traces scanned: ${traces.report.traces}`);
  if (surface === "public") {
    const clientChunks = checkClientChunks(buildDirectory, root);
    failures.push(...clientChunks.failures);
    lines.push(`client chunks scanned: ${clientChunks.report.chunks}`);
    const css = checkBlockingCss(buildDirectory, budgets, { flavor, root });
    failures.push(...css.failures);
    if (css.report) lines.push(`blocking CSS on / (${css.report.source}): ${css.report.sheets} sheets, ${css.report.raw} B raw, ${css.report.gzip} B gzip [${css.report.detail}]`);
    if (flavor === "dosewiki") {
      const floors = checkPrerenderFloors(buildDirectory, budgets);
      (budgets.prerender.provisional ? warnings : failures).push(...floors.problems);
    }
  }
  const seconds = checkBuildSeconds(buildDirectory, budgets);
  (budgets.build.provisional ? warnings : failures).push(...seconds.problems);
  return { failures, warnings, lines };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const argument = process.argv.slice(2).find((arg) => !arg.startsWith("-"));
  const buildDirectory = path.resolve(REPO_ROOT, argument ?? resolveBuildDirectory(process.env));
  const budgets = JSON.parse(readFileSync(path.join(REPO_ROOT, "scripts/perf/budgets.json"), "utf8"));
  const { failures, warnings, lines } = verifyArtifact({
    buildDirectory,
    budgets,
    surface: resolveBuildSurface(process.env),
    flavor: normalizeSiteFlavor(process.env.NEXT_PUBLIC_SITE_FLAVOR),
  });
  console.log(`[perf:artifact] ${path.relative(REPO_ROOT, buildDirectory)}: ${lines.join("; ")}`);
  for (const warning of warnings) console.warn(`[perf:artifact] WARNING: ${warning}`);
  if (failures.length > 0) {
    for (const failure of failures) console.error(`[perf:artifact] ${failure}`);
    console.error("[perf:artifact] Budgets: scripts/perf/budgets.json");
    process.exit(1);
  }
  console.log("[perf:artifact] Every artifact guardrail passed.");
}
