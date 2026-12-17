#!/usr/bin/env node

import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const EXPECTED_BUILD_COMMAND = "bun run build:vercel";
const WRAPPER = "scripts/deploy/vercel-build.mjs";

const problems = [];

const vercelConfig = JSON.parse(readFileSync(path.join(REPO_ROOT, "vercel.json"), "utf8"));
const packageJson = JSON.parse(readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));

if (vercelConfig.buildCommand !== EXPECTED_BUILD_COMMAND) {
  problems.push(
    `vercel.json buildCommand is ${JSON.stringify(vercelConfig.buildCommand)}, ` +
      `expected ${JSON.stringify(EXPECTED_BUILD_COMMAND)}. ` +
      "Anything else builds the app without verifying native data function references.",
  );
}

const buildVercel = packageJson.scripts?.["build:vercel"] ?? "";
if (!buildVercel.includes(WRAPPER)) {
  problems.push(
    `package.json script "build:vercel" is ${JSON.stringify(buildVercel)}, ` +
      `which does not run ${WRAPPER}.`,
  );
}

const build = packageJson.scripts?.build ?? "";
if (build.includes(WRAPPER) || build.includes("build:vercel")) {
  problems.push(
    `package.json script "build" is ${JSON.stringify(build)}, which would recurse: ` +
      "the wrapper invokes `bun run build` to perform the app build.",
  );
}

const { default: createIgnoreMatcher } = await import("ignore");
const { default: ts } = await import("typescript");

// The wrapper reaches other scripts through imports and through repo-relative
// paths it spawns or reads ("scripts/perf/budgets.json"). Follow both, within
// scripts/, so every file the Vercel build command needs is checked.
const SCRIPT_PATH_LITERAL = /["'](?:\.\/)?(scripts\/[\w./-]+\.(?:[cm]?js|ts|json))["']/g;
const RESOLVE_SUFFIXES = ["", ".ts", ".mjs", ".js", "/index.ts", "/index.mjs", "/index.js"];

function resolveScriptImport(fromFile, specifier) {
  if (!specifier.startsWith(".")) return null;
  const base = path.posix.join(path.posix.dirname(fromFile), specifier);
  return RESOLVE_SUFFIXES.map((suffix) => base + suffix).find(isRepoFile) ?? null;
}

function isRepoFile(file) {
  try {
    return statSync(path.join(REPO_ROOT, file)).isFile();
  } catch {
    return false;
  }
}

function wrapperExecutionChain() {
  const chain = new Set([WRAPPER]);
  for (const file of chain) {
    if (file.endsWith(".json")) continue;
    const source = readFileSync(path.join(REPO_ROOT, file), "utf8");
    const imports = ts.preProcessFile(source, true, true).importedFiles
      .map(({ fileName }) => resolveScriptImport(file, fileName));
    const literals = [...source.matchAll(SCRIPT_PATH_LITERAL)].map((match) => match[1]);
    for (const next of [...imports, ...literals]) {
      if (next?.startsWith("scripts/") && isRepoFile(next)) chain.add(next);
    }
  }
  return [...chain];
}

const WRAPPER_EXECUTION_CHAIN = wrapperExecutionChain();
try {
  const vercelignore = readFileSync(path.join(REPO_ROOT, ".vercelignore"), "utf8");
  const matcher = createIgnoreMatcher().add(vercelignore);
  for (const file of WRAPPER_EXECUTION_CHAIN) {
    if (matcher.ignores(file)) {
      problems.push(
        `.vercelignore excludes ${file}, so the Vercel upload will not contain it ` +
          "and the build command fails with MODULE_NOT_FOUND before anything runs.",
      );
    }
  }
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}

if (problems.length > 0) {
  console.error("Data-aware build wiring is broken:\n");
  for (const problem of problems) console.error(`  - ${problem}`);
  console.error("\nSee docs/operations/deployment.md for native function-reference verification.");
  process.exit(1);
}

console.log(
  `Build wiring intact: vercel.json -> ${EXPECTED_BUILD_COMMAND} -> ${WRAPPER} -> bun run build`,
);
