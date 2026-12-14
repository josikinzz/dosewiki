#!/usr/bin/env node
// Production performance smoke check: bun run perf:smoke -- --base-url=https://dose.wiki
// Loads each budgeted route in a fresh headless Chromium and reads paint
// timings, long tasks, style recalculation, DOM and SVG counts. Hard checks
// fail on any console error, any RSC prefetch fired before the reader
// interacts, any inline icon <use> that resolves to nothing, and an icon sprite
// served without an immutable Cache-Control. Metric ceilings come from the
// smoke section of scripts/perf/budgets.json.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SETTLE_MS = 2500;

export function parseArgs(argv) {
  const options = { baseUrl: null, routes: null, cpu: 1, json: false };
  for (const arg of argv) {
    if (arg === "--") continue;
    if (arg === "--json") options.json = true;
    else if (arg.startsWith("--base-url=")) options.baseUrl = arg.slice("--base-url=".length).replace(/\/$/, "");
    else if (arg.startsWith("--routes=")) options.routes = arg.slice("--routes=".length).split(",").filter(Boolean);
    else if (arg.startsWith("--cpu=")) options.cpu = Number(arg.slice("--cpu=".length));
    else throw new Error(`Unknown option ${arg}`);
  }
  if (!options.baseUrl) throw new Error("Pass --base-url=<origin>, e.g. --base-url=https://dose.wiki");
  if (!Number.isFinite(options.cpu) || options.cpu < 1) throw new Error("--cpu takes a slowdown factor of 1 or more");
  return options;
}

/** Splits one route's measurements into hard failures and budget overruns. */
export function evaluateRoute(route, sample, ceilings = {}) {
  const failures = [];
  const overruns = [];
  for (const message of sample.consoleErrors) failures.push(`${route}: console error: ${message}`);
  for (const url of sample.mountPrefetches) failures.push(`${route}: prefetched ${url} before any interaction`);
  for (const href of sample.unresolvedIcons) failures.push(`${route}: <use href="${href}"> resolves to nothing`);
  const metrics = {
    domNodes: sample.domNodes,
    svgElements: sample.svgElements,
    fcpMs: sample.fcpMs,
    lcpMs: sample.lcpMs,
    tbtMs: sample.tbtMs,
    styleRecalcMs: sample.styleRecalcMs,
  };
  for (const [metric, ceiling] of Object.entries(ceilings)) {
    const value = metrics[metric];
    if (Number.isFinite(value) && value > ceiling) overruns.push(`${route}: ${metric} ${Math.round(value)} over ${ceiling}`);
  }
  return { failures, overruns, metrics };
}

async function measureRoute(browser, baseUrl, route, cpu) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await context.newPage();
  const consoleErrors = [];
  const mountPrefetches = [];
  let interacted = false;
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text().slice(0, 200));
  });
  page.on("pageerror", (error) => consoleErrors.push(String(error.message).slice(0, 200)));
  page.on("request", (request) => {
    const headers = request.headers();
    if (!interacted && (headers.rsc === "1" || headers["next-router-prefetch"] === "1")) {
      mountPrefetches.push(request.url().replace(baseUrl, ""));
    }
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  if (cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
  await page.addInitScript(() => {
    window.__perf = { lcp: 0, tbt: 0 };
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) window.__perf.lcp = entry.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) window.__perf.tbt += Math.max(0, entry.duration - 50);
    }).observe({ type: "longtask", buffered: true });
  });
  const response = await page.goto(`${baseUrl}${route}`, { waitUntil: "load", timeout: 60_000 });
  if (!response || response.status() >= 400) consoleErrors.push(`HTTP ${response?.status() ?? "no response"}`);
  await page.waitForTimeout(SETTLE_MS);
  interacted = true;
  const { metrics } = await cdp.send("Performance.getMetrics");
  const metric = (name) => metrics.find((entry) => entry.name === name)?.value ?? NaN;
  const sample = await page.evaluate(() => {
    const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? NaN;
    const unresolved = [...document.querySelectorAll('use[href^="#"]')]
      .map((use) => use.getAttribute("href"))
      .filter((href) => !document.getElementById(href.slice(1)));
    return {
      fcpMs: fcp,
      lcpMs: window.__perf.lcp,
      tbtMs: window.__perf.tbt,
      domNodes: document.getElementsByTagName("*").length,
      svgElements: document.getElementsByTagName("svg").length,
      unresolvedIcons: [...new Set(unresolved)],
    };
  });
  await context.close();
  return {
    ...sample,
    styleRecalcMs: metric("RecalcStyleDuration") * 1000,
    consoleErrors,
    mountPrefetches: [...new Set(mountPrefetches)],
  };
}

async function checkSpriteHeader(baseUrl) {
  const hash = JSON.parse(readFileSync(path.join(REPO_ROOT, "src/components/common/iconData.client.generated.json"), "utf8")).hash;
  const url = `${baseUrl}/icons/josie.${hash}.svg`;
  const response = await fetch(url, { method: "HEAD" });
  const cacheControl = response.headers.get("cache-control") ?? "";
  if (!response.ok) return [`${url} answered ${response.status}`];
  return /immutable/.test(cacheControl) ? [] : [`${url} is served with Cache-Control "${cacheControl}", not immutable`];
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const budgets = JSON.parse(readFileSync(path.join(REPO_ROOT, "scripts/perf/budgets.json"), "utf8")).smoke;
  const routes = options.routes ?? Object.keys(budgets.routes);
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : {});
  const failures = [...(await checkSpriteHeader(options.baseUrl))];
  const overruns = [];
  const rows = [];
  try {
    for (const route of routes) {
      const sample = await measureRoute(browser, options.baseUrl, route, options.cpu);
      const result = evaluateRoute(route, sample, budgets.routes[route]);
      failures.push(...result.failures);
      overruns.push(...result.overruns);
      rows.push({ route, ...result.metrics });
    }
  } finally {
    await browser.close();
  }
  if (options.json) console.log(JSON.stringify({ rows, failures, overruns }, null, 2));
  else {
    for (const row of rows) {
      console.log(
        `${row.route.padEnd(16)} FCP ${Math.round(row.fcpMs)}ms  LCP ${Math.round(row.lcpMs)}ms  TBT ${Math.round(row.tbtMs)}ms  ` +
          `style ${Math.round(row.styleRecalcMs)}ms  nodes ${row.domNodes}  svg ${row.svgElements}`,
      );
    }
  }
  const blocking = budgets.provisional ? failures : [...failures, ...overruns];
  if (budgets.provisional) for (const overrun of overruns) console.warn(`WARNING (provisional budget): ${overrun}`);
  if (blocking.length > 0) {
    for (const failure of blocking) console.error(`FAIL ${failure}`);
    process.exit(1);
  }
  console.log(`perf:smoke passed for ${routes.length} routes on ${options.baseUrl}.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
