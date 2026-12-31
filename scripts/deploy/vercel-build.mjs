#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeSiteFlavor, resolveBuildDirectory, resolveBuildSurface } from "../build/build-surface.mjs";
import { BUILD_TIMING_FILE } from "../build/prerender-census.lib.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const APP_BUILD_COMMAND = "bun run build";
const CORPUS_SNAPSHOT_SCRIPT = "scripts/build/snapshot-public-corpus.ts";
const CORPUS_SNAPSHOT_PATH = path.join(REPO_ROOT, ".build-cache", "public-corpus-snapshot.jsonl");
const CORPUS_SNAPSHOT_ENV = "DOSEWIKI_BUILD_CORPUS_SNAPSHOT";


export function corpusSnapshotPlan(env = process.env) {
  if (env.DATA_BACKEND !== "postgres" || !env.POSTGRES_POOLED_URL?.trim()) {
    return { capture: false, reason: "no DATA_BACKEND=postgres with POSTGRES_POOLED_URL" };
  }
  if (resolveBuildSurface(env) === "editor") {
    return { capture: false, reason: "editor builds prerender nothing from the corpus" };
  }
  return { capture: true, reason: "public build" };
}

function run(command, args, { env = process.env } = {}) {
  const phase = args.join(" ");
  const started = performance.now();
  console.log(`[vercel-build] Starting ${phase}`);
  const result = spawnSync(command, args, {
    cwd: REPO_ROOT,
    env,
    stdio: "inherit",
    shell: false,
  });
  console.log(`[vercel-build] ${phase} ended after ${seconds(performance.now() - started)}s (status ${result.status ?? result.signal ?? "unknown"}).`);
  if (result.error) {
    console.error(`Failed to run ${command}: ${result.error.message}`);
    return 1;
  }
  return result.status ?? 1;
}

function banner(lines) {
  const width = Math.max(...lines.map((line) => line.length));
  const rule = "-".repeat(width + 4);
  console.log(`\n${rule}`);
  for (const line of lines) console.log(`| ${line.padEnd(width)} |`);
  console.log(`${rule}\n`);
}

const seconds = (milliseconds) => Math.round(milliseconds / 100) / 10;

function resolvedBuildDirectory() {
  try {
    return path.resolve(REPO_ROOT, resolveBuildDirectory(process.env));
  } catch {
    return null;
  }
}

// Next's own build trace: one line per top-level phase, durations in µs.
const TRACE_PHASES = {
  "run-webpack": "compile",
  "run-typescript": "typecheck",
  "static-check": "pageData",
  "static-generation": "staticGeneration",
  "collect-build-traces": "traces",
};

export function readTracePhases(buildDirectory) {
  let events;
  try {
    events = JSON.parse(readFileSync(path.join(buildDirectory, "trace-build"), "utf8"));
  } catch {
    return null;
  }
  // Parallel compilers each record their own run-webpack span, so a phase is
  // the wall-clock span from its first start to its last end.
  const spans = {};
  for (const event of Array.isArray(events) ? events : []) {
    const phase = TRACE_PHASES[event?.name];
    if (!phase || !Number.isFinite(event.timestamp) || !Number.isFinite(event.duration)) continue;
    const span = (spans[phase] ??= { start: event.timestamp, end: event.timestamp + event.duration });
    span.start = Math.min(span.start, event.timestamp);
    span.end = Math.max(span.end, event.timestamp + event.duration);
  }
  const phases = Object.fromEntries(Object.entries(spans).map(([phase, span]) => [phase, seconds((span.end - span.start) / 1000)]));
  try {
    const audit = JSON.parse(readFileSync(path.join(buildDirectory, "editor-artifact-audit.json"), "utf8"));
    if (Number.isFinite(audit.elapsedMs)) phases.audit = seconds(audit.elapsedMs);
  } catch {
    // No audit file means webpack failed first; the exit status says so.
  }
  return phases;
}

// A snapshot build prerenders from the captured corpus, so a fetch-cache entry
// Vercel restored from an earlier deploy could only serve stale data. The
// webpack cache and .tsbuildinfo stay warm.
export function clearRestoredFetchCache(buildDirectory, env = process.env) {
  if (!env[CORPUS_SNAPSHOT_ENV] || !buildDirectory) return false;
  const fetchCache = path.join(buildDirectory, "cache", "fetch-cache");
  if (!existsSync(fetchCache)) return false;
  rmSync(fetchCache, { recursive: true, force: true });
  return true;
}

// Vercel restores <distDir>/cache between deploys; these say whether it did.
function describeBuildCache(buildDirectory) {
  if (!buildDirectory) return { tsBuildInfo: false, webpack: false };
  return {
    tsBuildInfo: existsSync(path.join(buildDirectory, "cache", ".tsbuildinfo")),
    webpack: existsSync(path.join(buildDirectory, "cache", "webpack")),
  };
}

function writeBuildTiming({ wrapperStartedAt, startedAt, endedAt, exitStatus, snapshot, cache }) {
  const buildDirectory = resolvedBuildDirectory();
  if (!buildDirectory) {
    console.error("[vercel-build] Not recording build timing: the build directory does not resolve.");
    return;
  }
  if (!existsSync(buildDirectory)) {
    console.error(`[vercel-build] Not recording build timing: ${buildDirectory} does not exist.`);
    return;
  }
  const phases = readTracePhases(buildDirectory);
  const record = {
    command: APP_BUILD_COMMAND,
    surface: resolveBuildSurface(process.env),
    flavor: normalizeSiteFlavor(process.env.NEXT_PUBLIC_SITE_FLAVOR),
    buildDirectory: path.relative(REPO_ROOT, buildDirectory),
    startedAt: startedAt.toISOString(),
    endedAt: endedAt.toISOString(),
    elapsedSeconds: seconds(endedAt.getTime() - startedAt.getTime()),
    totalSeconds: seconds(endedAt.getTime() - wrapperStartedAt.getTime()),
    snapshot,
    cacheRestored: cache,
    phases,
    exitStatus,
  };
  writeFileSync(path.join(buildDirectory, BUILD_TIMING_FILE), `${JSON.stringify(record, null, 2)}\n`);
  const phaseText = phases
    ? Object.entries(phases).map(([name, value]) => `${name} ${value}s`).join(", ")
    : "no trace-build";
  const snapshotText = snapshot.captured
    ? `snapshot ${snapshot.seconds}s (${snapshot.megabytes} MB)`
    : "no snapshot";
  console.log(
    `[vercel-build] Total ${record.totalSeconds}s: ${snapshotText}, next build ${record.elapsedSeconds}s (${phaseText}); ` +
      `timing recorded in ${record.buildDirectory}/${BUILD_TIMING_FILE}`,
  );
}

// One REPEATABLE READ READ ONLY transaction captures every public read, so
// next build prerenders from memory and opens no database connection.
function captureCorpusSnapshot() {
  const plan = corpusSnapshotPlan();
  if (!plan.capture) {
    console.log(`[vercel-build] Skipping the public corpus snapshot: ${plan.reason}.`);
    return { status: 0, env: process.env, timing: { captured: false } };
  }
  console.log("[vercel-build] Capturing the public corpus in one read-only snapshot...");
  const startedAt = performance.now();
  const timeout = Number(process.env.PUBLIC_SNAPSHOT_TIMEOUT_MS ?? 180_000);
  if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 2_147_483_647) {
    throw new Error("PUBLIC_SNAPSHOT_TIMEOUT_MS must be a positive integer up to 2147483647");
  }
  let status = 1;
  for (let attempt = 1; attempt <= 2; attempt++) {
    console.log(`[vercel-build] Snapshot attempt ${attempt}/2 (timeout ${timeout}ms).`);
    const start = performance.now();
    const result = spawnSync("bun", [
      "--preload", "./scripts/postgres/preload-server-only.ts", CORPUS_SNAPSHOT_SCRIPT, "--out", CORPUS_SNAPSHOT_PATH,
    ], {
      cwd: REPO_ROOT,
      env: { ...process.env, DATA_WRITES_FROZEN: "1" },
      stdio: "inherit",
      timeout,
      killSignal: "SIGKILL",
    });
    const elapsed = seconds(performance.now() - start);
    if (result.error?.code === "ETIMEDOUT") {
      status = 124;
      console.error(`[vercel-build] Snapshot timed out after ${elapsed}s. ${attempt === 1 ? "Retrying once." : "Retries exhausted."}`);
      continue;
    }
    status = result.status ?? 1;
    console.log(`[vercel-build] Snapshot attempt ended after ${elapsed}s (status ${status}).`);
    if (result.error) console.error(result.error.message);
    break;
  }
  let bytes = null;
  try {
    bytes = statSync(CORPUS_SNAPSHOT_PATH).size;
  } catch {
    bytes = null;
  }
  return {
    status,
    env: { ...process.env, [CORPUS_SNAPSHOT_ENV]: CORPUS_SNAPSHOT_PATH },
    timing: {
      captured: status === 0,
      seconds: seconds(performance.now() - startedAt),
      megabytes: bytes === null ? null : Math.round(bytes / 104_857.6) / 10,
    },
  };
}

function checkCallsitesResolve() {
  console.log("[vercel-build] Checking owned Postgres function references...");
  return run("node", ["scripts/build/check-function-references.mjs"]);
}

function main() {
  const planOnly = process.argv.includes("--plan");
  const wrapperStartedAt = new Date();

  banner([
    "Postgres application verification and build only",
    "The public corpus is read once in a read-only transaction; nothing is written",
    "to the database and no provider deployment is performed.",
  ]);

  if (planOnly) return;

  const callsiteStatus = checkCallsitesResolve();
  if (callsiteStatus !== 0) {
    console.error(
      "[vercel-build] The app calls an owned function this checkout does not define. " +
        "Building would ship a call that can never resolve.",
    );
    process.exit(1);
  }

  console.log(
    "[vercel-build] Checkout-internal function reference integrity was enforced; " +
      "no deployment was read or mutated.",
  );
  const snapshot = captureCorpusSnapshot();
  if (snapshot.status !== 0) {
    console.error(
      `[vercel-build] The public corpus snapshot exited ${snapshot.status}. ` +
        "Refusing to prerender every public page against the live database instead.",
    );
    process.exit(snapshot.status);
  }

  const buildDirectory = resolvedBuildDirectory();
  if (clearRestoredFetchCache(buildDirectory, snapshot.env)) {
    console.log("[vercel-build] Cleared the restored fetch-cache; the corpus snapshot is the only data source.");
  }
  const cache = describeBuildCache(buildDirectory);
  console.log(
    `[vercel-build] Restored build cache: .tsbuildinfo ${cache.tsBuildInfo ? "present" : "absent"}, ` +
      `webpack ${cache.webpack ? "present" : "absent"}.`,
  );
  console.log(`[vercel-build] ${APP_BUILD_COMMAND}`);
  const startedAt = new Date();
  let status;
  try {
    status = run("bun", ["run", "build"], { env: snapshot.env });
  } finally {
    rmSync(CORPUS_SNAPSHOT_PATH, { force: true });
  }
  writeBuildTiming({ wrapperStartedAt, startedAt, endedAt: new Date(), exitStatus: status, snapshot: snapshot.timing, cache });
  if (status === 0) {
    const censusStatus = run("node", ["scripts/build/prerender-census.mjs"]);
    if (censusStatus !== 0) {
      console.error(
        `[vercel-build] WARNING: the prerender census exited ${censusStatus}, so this log has no page count. ` +
          "The census only reports; the build succeeded and still deploys. " +
          "Run bun run build:census -- <build directory> before recording this release.",
      );
    }
    const artifactStatus = run("node", ["scripts/perf/verify-artifact.mjs"]);
    if (artifactStatus !== 0) {
      console.error(
        `[vercel-build] The performance artifact check exited ${artifactStatus}. ` +
          "Refusing to ship a build that breaks a budget in scripts/perf/budgets.json.",
      );
      process.exit(artifactStatus);
    }
  }
  process.exit(status);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  main();
}
