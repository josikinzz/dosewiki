#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const VERCEL_PRO_FUNCTION_LIMITS = { memory: 3008, maxDuration: 300 };

const repoRoot = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();

function vercelFunctionLimitViolations() {
  const configPath = path.join(repoRoot, "vercel.json");
  if (!existsSync(configPath)) return [];
  const functions = JSON.parse(readFileSync(configPath, "utf8")).functions ?? {};
  return Object.entries(functions).flatMap(([pattern, options]) =>
    Object.entries(VERCEL_PRO_FUNCTION_LIMITS)
      .filter(([setting, limit]) => (options?.[setting] ?? 0) > limit)
      .map(([setting, limit]) => `vercel.json functions["${pattern}"].${setting} exceeds the Pro plan limit of ${limit}`),
  );
}

function committedEnvFileViolations() {
  return execFileSync("git", ["ls-files", "-z"], { cwd: repoRoot, encoding: "utf8" })
    .split("\0")
    .filter((file) => {
      const name = path.posix.basename(file);
      return name.startsWith(".env") && name !== ".env.example";
    })
    .map((file) => `${file} is tracked; only .env.example may be committed`);
}

const POLICIES = [
  ["Vercel function limits", vercelFunctionLimitViolations],
  ["No committed .env files", committedEnvFileViolations],
];

for (const [name, findViolations] of POLICIES) {
  const violations = findViolations();
  if (violations.length === 0) {
    console.log(`ok    ${name}`);
    continue;
  }
  console.error(`FAIL  ${name}`);
  for (const violation of violations) console.error(`      ${violation}`);
  process.exitCode = 1;
}
