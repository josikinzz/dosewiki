#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { lstat, readFile, readlink } from "node:fs/promises";

function isRealCredentialCandidate(candidate) {
  return !/(?:your|example|placeholder|replace|generate|random|dummy|sample|synthetic|not-a-real|x{4,}|\.{3})/i.test(candidate);
}

const rules = [
  [
    "HOSTED_DEPLOY_KEY",
    /(?:^|[\r\n])\s*(?:export\s+)?[A-Z0-9_]*DEPLOY_KEY\s*=\s*(?:["']((?:prod|preview|dev):[A-Za-z0-9:_-]{3,}\|[A-Za-z0-9+/_=-]{20,})["']|((?:prod|preview|dev):[A-Za-z0-9:_-]{3,}\|[A-Za-z0-9+/_=-]{20,}))(?=\s|$)/,
    (match) => isRealCredentialCandidate(match[1] ?? match[2] ?? ""),
  ],
  [
    "CLOUDFLARE_R2_SECRET_ACCESS_KEY",
    /(?:^|[\r\n])\s*(?:export\s+)?CLOUDFLARE_R2_SECRET_ACCESS_KEY\s*=\s*(?:["']([A-Za-z0-9+/_=-]{32,})["']|([A-Za-z0-9+/_=-]{32,}))(?=\s|$)/,
    (match) => isRealCredentialCandidate(match[1] ?? match[2] ?? ""),
  ],
  ["OPENAI_STYLE_API_KEY", /sk[-_](?:live|test|or|proj)[-_][A-Za-z0-9]{20,}|(?<![A-Za-z0-9])sk-proj-[A-Za-z0-9_-]{32,}/],
  ["OPENROUTER_API_KEY", /(?<![A-Za-z0-9])sk-or-v1-[a-f0-9]{32,}/],
  ["ANTHROPIC_API_KEY", /(?<![A-Za-z0-9])sk-ant-[A-Za-z0-9_-]{32,}/],
  ["GITHUB_CLASSIC_PAT", /gh[pousr]_[A-Za-z0-9]{36,}/],
  ["GITHUB_FINE_GRAINED_PAT", /github_pat_[A-Za-z0-9_]{22,}/],
  ["SLACK_TOKEN", /xox[baprs]-[A-Za-z0-9-]{10,}/],
  ["GOOGLE_API_KEY", /AIza[A-Za-z0-9_-]{35}/],
  ["GOOGLE_OAUTH_TOKEN", /ya29\.[A-Za-z0-9_-]{20,}/],
  ["AWS_ACCESS_KEY_ID", /(?:AKIA|ASIA)[A-Z0-9]{16}/],
  ["NPM_ACCESS_TOKEN", /npm_[A-Za-z0-9]{36,}/],
  [
    "PRIVATE_KEY",
    /-----BEGIN\s+(?:RSA\s+|EC\s+|DSA\s+|OPENSSH\s+)?PRIVATE\s+KEY-----[\r\n]+(?:[A-Za-z0-9+/=]{16,}[\r\n]+){2,}-----END\s+(?:RSA\s+|EC\s+|DSA\s+|OPENSSH\s+)?PRIVATE\s+KEY-----/,
  ],
  [
    "CREDENTIAL_BEARING_URI",
    /(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|rediss?|amqps?):\/\/[^\s/:?#]*:([^\s/@?#]+)@([^\s/:?#]+)/i,
    (match) =>
      isRealCredentialCandidate(match[1]) &&
      !/^(?:localhost|127\.0\.0\.1|\[::1\]|example|(?:[^\s]*\.)?(?:example|test|invalid|localhost))$/i.test(match[2]),
  ],
  [
    "CREDENTIAL_BEARING_WEB_URL",
    /https?:\/\/[A-Za-z0-9._~%-]*:([A-Za-z0-9._~%+=-]{12,})@(\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9.-]+)/i,
    (match) =>
      isRealCredentialCandidate(match[1]) &&
      !/^(?:localhost|127\.0\.0\.1|\[::1\]|example|(?:.*\.)?(?:example|test|invalid|localhost))$/i.test(match[2]),
  ],
  [
    "TOKEN_ASSIGNMENT",
    /(?:^|[\r\n])\s*(?:export\s+)?[A-Z0-9_]*_TOKEN\s*=\s*(?:["']([A-Za-z0-9+_=-]{20,})["']|([A-Za-z0-9+_=-]{20,}))(?=\s|$)/,
    (match) => isRealCredentialCandidate(match[1] ?? match[2] ?? ""),
  ],
  [
    "GENERIC_SECRET_ASSIGNMENT",
    /(?:^|[\r\n])\s*(?:export\s+)?[A-Z0-9_]*(?:PASSWORD|API_KEY|SECRET_KEY|SECRET|AUTH_TOKEN|ADMIN_KEY|ACCESS_TOKEN|DATA_ADMIN_TOKEN)[A-Z0-9_]*\s*=\s*(?:["']([A-Za-z0-9+/_=:.|-]{20,})["']|([A-Za-z0-9+/_=:.|-]{20,}))(?=\s|$)/,
    (match) => isRealCredentialCandidate(match[1] ?? match[2] ?? ""),
  ],
];

function failIndexRead() {
  console.error("Secret scan could not read the Git index.");
  process.exit(2);
}

function runGit(args, input) {
  try {
    return execFileSync("git", args, {
      maxBuffer: 128 * 1024 * 1024,
      input,
      stdio: ["pipe", "pipe", "pipe"],
    });
  } catch (error) {
    if (input && error.code === "ENOBUFS") return null;
    failIndexRead();
  }
}

function splitNullSeparated(buffer) {
  return buffer
    .toString("utf8")
    .split("\0")
    .filter(Boolean);
}

function listPaths(mode) {
  if (mode === "--tracked") {
    return splitNullSeparated(runGit(["ls-files", "-z"]));
  }

  if (mode === "--staged") {
    return splitNullSeparated(
      runGit(["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"]),
    );
  }

  console.error("Usage: node scripts/security/scan-secrets.mjs --tracked|--staged");
  process.exit(2);
}

function* stagedBlobs(paths) {
  const batchSize = 128;
  for (let i = 0; i < paths.length; i += batchSize) {
    const batch = paths.slice(i, i + batchSize);
    const input = batch.map((file) => `:${file}\n`).join("");
    const data = batch.some((file) => /[\r\n]/.test(file))
      ? null
      : runGit(["cat-file", "--batch=%(objecttype) %(objectsize)"], input);
    if (!data) {
      for (const file of batch) yield runGit(["show", `:${file}`]);
      continue;
    }

    let offset = 0;
    for (let j = 0; j < batch.length; j++) {
      const newline = data.indexOf(10, offset);
      const header = data.toString("ascii", offset, newline);
      if (newline < 0 || !/^blob [0-9]+$/.test(header)) failIndexRead();
      const end = newline + 1 + Number(header.slice(5));
      if (data[end] !== 10) failIndexRead();
      offset = end + 1;
      if (j === batch.length - 1 && offset !== data.length) failIndexRead();
      yield data.subarray(newline + 1, end);
    }
  }
}

async function readTrackedContent(pathname) {
  try {
    const stats = await lstat(pathname);
    if (stats.isSymbolicLink()) {
      return Buffer.from(await readlink(pathname));
    }
    return await readFile(pathname);
  } catch {
    return runGit(["show", `:${pathname}`]);
  }
}

function printablePath(pathname) {
  let redacted = pathname;
  for (const [, pattern] of rules) {
    const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
    redacted = redacted.replace(new RegExp(pattern.source, flags), "[REDACTED]");
  }
  return redacted.replaceAll("\r", "\\r").replaceAll("\n", "\\n").replaceAll("\t", "\\t");
}

function hasAcceptedMatch(content, pattern, acceptsMatch) {
  if (!acceptsMatch) {
    return pattern.test(content);
  }

  const globalPattern = new RegExp(pattern.source, `${pattern.flags}g`);
  return [...content.matchAll(globalPattern)].some((match) => acceptsMatch(match));
}

const mode = process.argv[2] ?? "--tracked";
const paths = listPaths(mode);
const findings = [];

const staged = mode === "--staged" ? stagedBlobs(paths) : null;
for (const pathname of paths) {
  const blob = staged ? staged.next().value : await readTrackedContent(pathname);
  const content = blob.toString("utf8");
  for (const [ruleId, pattern, acceptsMatch] of rules) {
    if (hasAcceptedMatch(content, pattern, acceptsMatch)) {
      findings.push({ ruleId, pathname });
    }
  }
}

if (findings.length === 0) {
  console.log(`Scanned ${paths.length} ${mode === "--staged" ? "staged" : "tracked"} files; no potential secrets found.`);
  process.exit(0);
}

console.log(`Secret scan found ${findings.length} potential credential finding(s).`);
console.log("Rule Filename");
for (const finding of findings) {
  console.log(`${finding.ruleId} ${printablePath(finding.pathname)}`);
}
console.log("Matched values are intentionally redacted. Remove the credential or document a safe test fixture.");
process.exit(1);
