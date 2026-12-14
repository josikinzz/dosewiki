#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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
  const result = spawnSync(command, args, {
    cwd: REPO_ROOT,
    env,
    stdio: "inherit",
    shell: false,
  });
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

function writeBuildTiming({ startedAt, endedAt, exitStatus }) {
  let buildDirectory;
  try {
    buildDirectory = path.resolve(REPO_ROOT, resolveBuildDirectory(process.env));
  } catch (error) {
    console.error(`[vercel-build] Not recording build timing: ${error.message}`);
    return;
  }
  if (!existsSync(buildDirectory)) {
    console.error(`[vercel-build] Not recording build timing: ${buildDirectory} does not exist.`);
    return;
  }
  const record = {
    command: APP_BUILD_COMMAND,
    surface: resolveBuildSurface(process.env),
    flavor: normalizeSiteFlavor(process.env.NEXT_PUBLIC_SITE_FLAVOR),
    buildDirectory: path.relative(REPO_ROOT, buildDirectory),
    startedAt: startedAt.toISOString(),
    endedAt: endedAt.toISOString(),
    elapsedSeconds: Math.round((endedAt.getTime() - startedAt.getTime()) / 100) / 10,
    exitStatus,
  };
  writeFileSync(path.join(buildDirectory, BUILD_TIMING_FILE), `${JSON.stringify(record, null, 2)}\n`);
  console.log(`[vercel-build] Build ran ${record.elapsedSeconds}s; timing recorded in ${record.buildDirectory}/${BUILD_TIMING_FILE}`);
}

// One REPEATABLE READ READ ONLY transaction captures every public read, so
// next build prerenders from memory and opens no database connection.
function captureCorpusSnapshot() {
  const plan = corpusSnapshotPlan();
  if (!plan.capture) {
    console.log(`[vercel-build] Skipping the public corpus snapshot: ${plan.reason}.`);
    return { status: 0, env: process.env };
  }
  console.log("[vercel-build] Capturing the public corpus in one read-only transaction...");
  const status = run(
    "bun",
    ["--preload", "./scripts/postgres/preload-server-only.ts", CORPUS_SNAPSHOT_SCRIPT, "--out", CORPUS_SNAPSHOT_PATH],
    { env: { ...process.env, DATA_WRITES_FROZEN: "1" } },
  );
  return { status, env: { ...process.env, [CORPUS_SNAPSHOT_ENV]: CORPUS_SNAPSHOT_PATH } };
}

function checkCallsitesResolve() {
  console.log("[vercel-build] Checking owned Postgres function references...");
  return run("node", ["scripts/build/check-function-references.mjs"]);
}

function main() {
  const planOnly = process.argv.includes("--plan");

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

  console.log(`[vercel-build] ${APP_BUILD_COMMAND}`);
  const startedAt = new Date();
  let status;
  try {
    status = run("bun", ["run", "build"], { env: snapshot.env });
  } finally {
    rmSync(CORPUS_SNAPSHOT_PATH, { force: true });
  }
  writeBuildTiming({ startedAt, endedAt: new Date(), exitStatus: status });
  if (status === 0) {
    const censusStatus = run("node", ["scripts/build/prerender-census.mjs"]);
    if (censusStatus !== 0) {
      console.error(
        `[vercel-build] WARNING: the prerender census exited ${censusStatus}, so this log has no page count. ` +
          "The census only reports; the build succeeded and still deploys. " +
          "Run bun run build:census -- <build directory> before recording this release.",
      );
    }
  }
  process.exit(status);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  main();
}
