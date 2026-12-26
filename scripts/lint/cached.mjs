import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { ESLint } from "eslint";

const inputs = [
  "bun.lock",
  "eslint.config.mjs",
  "scripts/eslint-plugins/editor-guardrails/index.js",
  "scripts/eslint-plugins/vercel-guardrails/index.js",
];
const version = createHash("sha256").update(process.version);
for (const file of inputs) version.update(readFileSync(file));
for (const root of ["app", "pages", "src/app", "src/pages"]) {
  if (!existsSync(root)) continue;
  const paths = readdirSync(root, { recursive: true, withFileTypes: true })
    .map((entry) => `${entry.parentPath}/${entry.name}`)
    .sort();
  version.update(JSON.stringify([root, paths]));
}

const routes = "src/app/api/**/route.ts";
const cached = new ESLint({
  cache: true,
  cacheLocation: "node_modules/.cache/dosewiki/eslint",
  cacheStrategy: "content",
  overrideConfig: { settings: { dosewikiLintVersion: version.digest("hex") } },
  ignorePatterns: [routes],
});
const fresh = new ESLint();
const results = [...await cached.lintFiles("."), ...await fresh.lintFiles(routes)];
const formatter = await fresh.loadFormatter("stylish");
const output = await formatter.format(results);
if (output) console.log(output);
if (results.some((result) => result.errorCount > 0)) process.exitCode = 1;
