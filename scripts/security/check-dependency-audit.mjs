#!/usr/bin/env node
import { appendFileSync, readFileSync } from "node:fs";

const BLOCKING_SEVERITIES = new Set(["critical", "high"]);
const reportPath = process.argv[2];

if (!reportPath) {
  console.error("Usage: node scripts/security/check-dependency-audit.mjs <bun-audit-json-report>");
  process.exit(2);
}

function fail(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}

let raw;
try {
  raw = readFileSync(reportPath, "utf8");
} catch (error) {
  fail(`Cannot read audit report ${reportPath}: ${error.message}`);
}

let report;
try {
  report = raw.trim() === "" ? null : JSON.parse(raw);
} catch (error) {
  fail(`Audit report ${reportPath} is not valid JSON: ${error.message}`);
}

if (report === null || typeof report !== "object" || Array.isArray(report)) {
  fail(`Audit report ${reportPath} is empty or not a package-to-advisories object; the audit did not complete.`);
}

const counts = new Map();
const blocking = [];

for (const [packageName, advisories] of Object.entries(report)) {
  if (!Array.isArray(advisories)) {
    fail(`Audit report entry for ${packageName} is not an advisory list.`);
  }
  for (const advisory of advisories) {
    const severity = String(advisory?.severity ?? "unknown").toLowerCase();
    counts.set(severity, (counts.get(severity) ?? 0) + 1);
    if (BLOCKING_SEVERITIES.has(severity) || severity === "unknown") {
      blocking.push({
        severity,
        packageName,
        range: advisory?.vulnerable_versions ?? "",
        url: advisory?.url ?? "",
        title: String(advisory?.title ?? "").replace(/\|/g, "\\|"),
      });
    }
  }
}

const order = ["critical", "high", "moderate", "low", "unknown"];
const summary = order.filter((level) => counts.has(level)).map((level) => `${level}: ${counts.get(level)}`).join(", ") || "none";
console.log(`Advisories in ${reportPath}: ${summary}`);

if (blocking.length === 0) {
  console.log("No critical or high advisories. Gate passed.");
  process.exit(0);
}

blocking.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity) || a.packageName.localeCompare(b.packageName));
const table = [
  "| Severity | Package | Vulnerable versions | Advisory | Title |",
  "| --- | --- | --- | --- | --- |",
  ...blocking.map((entry) => `| ${entry.severity} | ${entry.packageName} | ${entry.range} | ${entry.url} | ${entry.title} |`),
].join("\n");
console.log(`\n${table}`);
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n### Blocking advisories in ${reportPath}\n\n${table}\n`);
}
fail(`${blocking.length} critical, high, or unrated advisory(ies) block this check. See docs/operations/security-ci.md.`);
