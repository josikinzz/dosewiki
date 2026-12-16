import { readFileSync, readdirSync, statSync } from "node:fs";
import { extname, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { exemptions, writers } from "./production-writer-inventory.mjs";
import { detectProductionWriteSignals } from "./production-writer-detector.mjs";

const repoRoot = process.cwd();
const scriptsRoot = resolve(repoRoot, "scripts");
const scriptExtensions = new Set([".cjs", ".js", ".mjs", ".ts", ".tsx"]);

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules") continue;
    const path = resolve(dir, entry);
    const relativePath = relative(repoRoot, path);
    if (
      relativePath.startsWith("scripts/deprecated/") ||
      relativePath.includes("/archive/")
    ) {
      continue;
    }
    if (statSync(path).isDirectory()) {
      walk(path, files);
    } else if (
      scriptExtensions.has(extname(path)) &&
      !/\.(?:test|spec)\.[^.]+$/.test(path)
    ) {
      files.push(relativePath);
    }
  }
  return files;
}

const activeScriptDetections = walk(scriptsRoot).map((path) => ({
  path,
  detection: detectProductionWriteSignals(
    readFileSync(resolve(repoRoot, path), "utf8"),
    path,
  ),
}));

const SHARED_CLIENT_LIBRARIES = new Set([
  "scripts/lib/data-ops-run-context.mjs",
  "scripts/lib/data-client.ts",
]);

const POSTGRES_GUARDED_WRITER_PATTERN =
  /^scripts\/postgres\/(?:rehearse-[^/]+|parity[^/]*)\.ts$/;
const REHEARSAL_PATTERN = /^scripts\/postgres\/rehearse-[^/]+\.ts$/;

const writerPaths = new Set(writers.map(({ path }) => path));
const entrypointWriters = writers.filter(({ via }) => !via).map(({ path }) => path);
const exemptPaths = new Set(exemptions.map(({ path }) => path));
const readSource = (path) => readFileSync(resolve(repoRoot, path), "utf8");

function activeDirectMutationWriters() {
  return activeScriptDetections
    .filter(({ path }) => !SHARED_CLIENT_LIBRARIES.has(path) && !POSTGRES_GUARDED_WRITER_PATTERN.test(path))
    .filter(({ detection }) => detection.kinds.includes("data-mutation"))
    .map(({ path }) => path)
    .sort();
}

function postgresRehearsalWriters() {
  return activeScriptDetections
    .filter(({ path, detection }) => POSTGRES_GUARDED_WRITER_PATTERN.test(path) && detection.kinds.includes("data-mutation"))
    .map(({ path }) => path)
    .sort();
}

function unlistedRawSqlWriters(detections) {
  return detections
    .filter(({ path, detection }) => detection.kinds.includes("raw-sql-write") && !writerPaths.has(path))
    .map(({ path }) => path)
    .sort();
}

const INDIRECT_WRITE_KINDS = ["http-write", "library-write", "subprocess-write"];

function unlistedIndirectWriters(detections) {
  return detections
    .filter(({ path, detection }) =>
      detection.kinds.some((kind) => INDIRECT_WRITE_KINDS.includes(kind)) && !writerPaths.has(path) && !exemptPaths.has(path))
    .map(({ path }) => path)
    .sort();
}

const ASSERTION_ONLY_WRITER = `import { assertProductionWriteAllowed, createProductionWriteCommand } from "../lib/production-write-command.mjs";
const command = createProductionWriteCommand({ operation: "fixture" });
writeFileSync("public/fixture.json", "{}");
assertProductionWriteAllowed(command);`;

const AUTHORIZED_WRITER = `import { authorizeProductionWrite, createProductionWriteCommand } from "../lib/production-write-command.mjs";
const command = createProductionWriteCommand({ operation: "fixture" });
if (command.writeRequested) authorizeProductionWrite(command);
writeFileSync("public/fixture.json", "{}");`;

function callsProductionAuthorizer(source) {
  return (
    source.includes("production-write-command.mjs") &&
    source.includes("authorizeProductionWrite(") &&
    !source.includes("assertProductionWriteAllowed(")
  );
}

function callsStorageAuthorizer(source) {
  return (
    source.includes("storage-write-authorization.mjs") &&
    /\bauthorizeStorageWrite\(/.test(source) &&
    /\bassertDataWritesNotFrozen\(/.test(source)
  );
}

function hasStrongBoundary(source) {
  return (
    (source.includes("production-write-command.mjs") &&
      /authorizeProductionWrite\(|executeProductionWrite\(/.test(source) &&
      !source.includes("assertProductionWriteAllowed(")) ||
    (source.includes("assertDataOpsWriteAllowed") &&
      source.includes("data-ops-run-context.mjs")) ||
    source.includes("createBatchTargetClient") ||
    callsStorageAuthorizer(source)
  );
}

function admitsOnlyLoopbackRehearsal(source) {
  return /resolveLocalRehearsalTarget\(/.test(source) && !/guardTarget\(|resolveTarget\(/.test(source);
}

function readsApplicationConnection(source) {
  return /(?<!delete )process\.env\.(?:POSTGRES_POOLED_URL|POSTGRES_DIRECT_URL)(?!\s*=[^=])/.test(
    source.replace(/const\s+readUrl\s*=\s*command\.targetUrl\s*(?:\?\?|\|\|)[^;]+;/g, ""),
  );
}

describe("production writer command surface", () => {
  it("lists every active direct Postgres mutation file", () => {
    expect(activeDirectMutationWriters().filter((path) => !writerPaths.has(path))).toEqual([]);
  });

  it("holds the derived-table rebuild to the production boundary, not the rehearsal exemption", () => {
    const rebuild = "scripts/postgres/rebuild-derived-tables.ts";
    expect(POSTGRES_GUARDED_WRITER_PATTERN.test(rebuild)).toBe(false);
    expect(activeDirectMutationWriters()).toContain(rebuild);
    expect(callsProductionAuthorizer(readSource(rebuild))).toBe(true);
  });

  it("lists every active raw SQL writer", () => {
    expect(unlistedRawSqlWriters(activeScriptDetections)).toEqual([]);
  });

  it("fails for a raw SQL writer that is not listed", () => {
    const path = "scripts/fixture/unclassified-truncate.mjs";
    const detection = detectProductionWriteSignals(`await client.query("TRUNCATE x")`, path);
    expect(unlistedRawSqlWriters([...activeScriptDetections, { path, detection }])).toEqual([path]);
  });

  it.each(postgresRehearsalWriters())("%s writes only behind a Postgres target guard", (path) => {
    if (REHEARSAL_PATTERN.test(path)) {
      expect(writerPaths.has(path)).toBe(true);
      return;
    }
    expect(readSource(path)).toMatch(/guardTarget\(|createDataClient\(/);
  });

  it.each(
    activeScriptDetections
      .map(({ path }) => path)
      .filter((path) => REHEARSAL_PATTERN.test(path) && !writerPaths.has(path)),
  )("%s is a read-only rehearsal outside the writer list", (path) => {
    expect(readSource(path)).not.toMatch(/insertDocument|patchDocument|deleteDocument|withTransaction|spawnSync|\.mutation\(|\.sql\(/);
    expect(activeScriptDetections.find((entry) => entry.path === path).detection.kinds).toEqual([]);
  });

  it("lists indirect library, subprocess, and HTTP write entrypoints", () => {
    expect(unlistedIndirectWriters(activeScriptDetections)).toEqual([]);
  });

  it.each([
    "scripts/postgres/migrate.ts",
    "scripts/translation/live-mirror.ts",
    "scripts/translation/load-glosses.ts",
    "scripts/build/publishSocialCardsToR2.mjs",
    "scripts/replications/prepare-r2-image-renditions.ts",
    "scripts/replications/run-local-r2-upload-batches.mjs",
  ])("%s produces a write signal the inventory must answer", (path) => {
    const { detection } = activeScriptDetections.find((entry) => entry.path === path);
    expect(detection.kinds.filter((kind) => INDIRECT_WRITE_KINDS.includes(kind))).not.toEqual([]);
  });

  it.each([
    ["scripts/fixture/library-writer.ts", `import { upsertGlosses } from "../../lib/translation/glossaryGloss";\nawait upsertGlosses(rows, "fixture");`],
    ["scripts/fixture/namespace-writer.ts", `import * as store from "../../lib/translation/segmentStore";\nawait store.enqueueTranslationJobs(["zh-Hans"], slugs);`],
    ["scripts/fixture/rclone-upload.mjs", `const copy = ["copy", root, remote];\nspawnSync("rclone", copy);`],
    ["scripts/fixture/schema-launch.ts", `const command = ["bunx", "drizzle-kit", "migrate"];\nspawnSync(command[0], command.slice(1));`],
    ["scripts/fixture/parameterized-put.ts", `const send = (method, url) => fetch(url, { method });\nawait send("PUT", key);`],
    ["scripts/fixture/shell-rclone.mjs", `execSync("rclone copy src remote:");`],
    ["scripts/fixture/shell-migrate.mjs", `execSync("bunx drizzle-kit migrate --config drizzle.config.ts");`],
    ["scripts/fixture/shell-template.mjs", `execSync(\`rclone copy \${src} \${remote}\`);`],
    ["scripts/fixture/aliased-launcher.mjs", `import { spawnSync as launch } from "node:child_process";\nlaunch("rclone", ["copy", src, dst]);`],
    ["scripts/fixture/required-launcher.cjs", `const { execFileSync: run } = require("node:child_process");\nrun("rclone", ["sync", src, dst]);`],
    ["scripts/fixture/shadowed-args.mjs", `const args = ["lsjson", remote];\nspawnSync("rclone", args);\nfunction upload(args) { return spawnSync("rclone", args); }\nupload(["copy", src, dst]);`],
    ["scripts/fixture/computed-method.mjs", `const method = options.write ? "PUT" : "GET";\nawait fetch(url, { method });`],
    ["scripts/fixture/method-wrapped-put.mjs", `const storage = { signed: (method, url) => fetch(url, { method }) };\nawait storage.signed("PUT", key);`],
  ])("fails admission for an unclassified write in %s", (path, source) => {
    const detection = detectProductionWriteSignals(source, path);
    expect(unlistedIndirectWriters([...activeScriptDetections, { path, detection }])).toEqual([path]);
  });

  it.each([
    ["scripts/fixture/library-reader.ts", `import { loadGlosses } from "../../lib/translation/glossaryGloss";\nawait loadGlosses();`],
    ["scripts/fixture/script-guard.ts", `import { authorizeProductionWrite } from "../lib/production-write-command.mjs";\nauthorizeProductionWrite(command);`],
    ["scripts/fixture/rclone-read.mjs", `execFile("rclone", ["lsjson", remote]);`],
    ["scripts/fixture/schema-generate.ts", `spawnSync("bunx", ["drizzle-kit", "generate"]);`],
    ["scripts/fixture/static-read.ts", `const head = (method, url) => fetch(url, { method: "HEAD" });\nawait head("PUT", key);`],
    ["scripts/fixture/rclone-read-with-labels.mjs", `spawnSync("rclone", ["lsjson", remote]);\nconst reportLabels = ["copy", "notes"];`],
    ["scripts/fixture/wrapped-head.mjs", `const request = (method, url) => fetch(url, { method });\nrecordLabel("PUT");\nawait request("HEAD", url);`],
  ])("raises no write signal for the read-only %s", (path, source) => {
    expect(detectProductionWriteSignals(source, path).signals).toEqual([]);
  });

  it("rejects a production writer that only asserts the ceremony", () => {
    expect(callsProductionAuthorizer(ASSERTION_ONLY_WRITER)).toBe(false);
    expect(hasStrongBoundary(ASSERTION_ONLY_WRITER)).toBe(false);
    expect(callsProductionAuthorizer(AUTHORIZED_WRITER)).toBe(true);
    expect(hasStrongBoundary(AUTHORIZED_WRITER)).toBe(true);
  });

  it.each(entrypointWriters)("%s reaches a write guard before its first side effect", (path) => {
    const source = readSource(path);
    if (REHEARSAL_PATTERN.test(path)) {
      expect(admitsOnlyLoopbackRehearsal(source), `${path} must use resolveLocalRehearsalTarget`).toBe(true);
      return;
    }
    expect(hasStrongBoundary(source), `${path} must call authorizeProductionWrite or another write guard`).toBe(true);
    if (source.includes("authorizeStorageWrite")) expect(callsStorageAuthorizer(source)).toBe(true);
    if (path.startsWith("scripts/translation/")) expect(callsProductionAuthorizer(source)).toBe(true);
    if (callsProductionAuthorizer(source)) expect(readsApplicationConnection(source)).toBe(false);
  });

  it.each(writers.filter(({ via }) => via))("$path is reachable only through guarded entrypoints", ({ via }) => {
    expect(via.length).toBeGreaterThan(0);
    for (const entrypoint of via) {
      expect(writerPaths.has(entrypoint), entrypoint).toBe(true);
      if (REHEARSAL_PATTERN.test(entrypoint)) continue;
      expect(hasStrongBoundary(readSource(entrypoint)), entrypoint).toBe(true);
    }
  });

  it("never lists a file as both a writer and an exemption", () => {
    expect([...exemptPaths].filter((path) => writerPaths.has(path))).toEqual([]);
    expect(exemptions.every(({ reason }) => reason.length > 0)).toBe(true);
  });
});
