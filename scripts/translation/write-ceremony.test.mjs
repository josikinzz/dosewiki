import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const target = "postgres://127.0.0.1:1/translation-ceremony";
const deployment = "--expected-deployment=127.0.0.1/translation-ceremony";

function run(script, args, env = {}) {
  return spawnSync("bun", ["--no-env-file", "--preload", "./scripts/postgres/preload-server-only.ts", script, ...args, "--target", target], {
    cwd: repoRoot,
    encoding: "utf8",
    env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env },
  });
}

function assertRefused(result, pattern) {
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, pattern);
  assert.doesNotMatch(`${result.stdout}${result.stderr}`, /ECONNREFUSED|connect/i);
}

test("load-glosses refuses a write without the full ceremony before connecting", () => {
  const backend = { DATA_BACKEND: "postgres" };
  assertRefused(run("scripts/translation/load-glosses.ts", ["--write"]), /DATA_BACKEND=postgres/);
  assertRefused(run("scripts/translation/load-glosses.ts", ["--write"], backend), /requires --confirm-write=load-glosses/);
  assertRefused(run("scripts/translation/load-glosses.ts", ["--write", "--confirm-write=load-glosses", "--expected-deployment=other/db"], backend), /does not match target deployment/);
  assertRefused(run("scripts/translation/load-glosses.ts", ["--write", "--confirm-write=load-glosses", deployment], { ...backend, DATA_WRITES_FROZEN: "1" }), /DATA_WRITES_FROZEN/);
});

test("live-mirror refuses each mutating subcommand without its own confirmation", () => {
  const backend = { DATA_BACKEND: "postgres" };
  assertRefused(run("scripts/translation/live-mirror.ts", ["enqueue", "--slug=example", "--write", "--confirm-write=live-mirror-run", deployment], backend), /requires --confirm-write=live-mirror-enqueue/);
  assertRefused(run("scripts/translation/live-mirror.ts", ["import", "--run=missing", "--write", "--confirm-write=live-mirror-import", deployment], { ...backend, DATA_WRITES_FROZEN: "1" }), /DATA_WRITES_FROZEN/);
  assertRefused(run("scripts/translation/live-mirror.ts", ["status", "--write"], backend), /status is read-only/);
  assertRefused(run("scripts/translation/live-mirror.ts", ["enqueue", "--reapply", "--all", "--bulk", "--write", "--confirm-write=live-mirror-enqueue", deployment], backend), /requires --confirm-write=live-mirror-reapply/);
  assertRefused(run("scripts/translation/live-mirror.ts", ["enqueue", "--slug=example", "--write", "--confirm-write=live-mirror-reapply", deployment], backend), /requires --confirm-write=live-mirror-enqueue/);
  assertRefused(run("scripts/translation/live-mirror.ts", ["enqueue", "--retry-failed", "--locale=ru", "--write", "--confirm-write=live-mirror-enqueue", deployment], backend), /requires --confirm-write=live-mirror-retry-failed/);
  assertRefused(run("scripts/translation/live-mirror.ts", ["enqueue", "--retry-failed", "--locale=ru", "--write", "--confirm-write=live-mirror-retry-failed", deployment], { ...backend, DATA_WRITES_FROZEN: "1" }), /DATA_WRITES_FROZEN/);
  assertRefused(run("scripts/translation/live-mirror.ts", ["enqueue", "--retry-failed", "--write", "--confirm-write=live-mirror-retry-failed", deployment], backend), /needs an explicit --locale/);
});

test("backfill-segment-stamps refuses a write without the full ceremony before connecting", () => {
  const backend = { DATA_BACKEND: "postgres" };
  const script = "scripts/translation/backfill-segment-stamps.ts";
  const plan = `--confirm-plan=${"0".repeat(64)}`;
  assertRefused(run(script, ["--write", plan]), /DATA_BACKEND=postgres/);
  assertRefused(run(script, ["--write", plan, deployment], backend), /requires --confirm-write=backfill-segment-stamps/);
  assertRefused(run(script, ["--write", plan, "--confirm-write=live-mirror-stale", deployment], backend), /requires --confirm-write=backfill-segment-stamps/);
  assertRefused(run(script, ["--write", plan, "--confirm-write=backfill-segment-stamps", "--expected-deployment=other/db"], backend), /does not match target deployment/);
  assertRefused(run(script, ["--write", plan, "--confirm-write=backfill-segment-stamps", deployment], { ...backend, DATA_WRITES_FROZEN: "1" }), /DATA_WRITES_FROZEN/);
  assertRefused(run(script, ["--write", "--confirm-write=backfill-segment-stamps", deployment], backend), /--confirm-plan/);
});

test("import-glossary-drafts refuses a write without the full ceremony before connecting", () => {
  const backend = { DATA_BACKEND: "postgres" };
  const write = ["--locales", "de", "--write", "--confirm-write=import-glossary-drafts"];
  assertRefused(run("scripts/translation/import-glossary-drafts.ts", [...write, "--expected-deployment=other/db"], backend), /does not match target deployment/);
  assertRefused(run("scripts/translation/import-glossary-drafts.ts", [...write, deployment], { ...backend, DATA_WRITES_FROZEN: "1" }), /DATA_WRITES_FROZEN/);
});

test("propose-glossary-drafts refuses a write without the full ceremony before connecting", () => {
  const backend = { DATA_BACKEND: "postgres" };
  const plan = "scripts/translation/write-ceremony.test.mjs";
  const write = ["--locale", "de", "--plan", plan, "--write"];
  assertRefused(run("scripts/translation/propose-glossary-drafts.ts", write), /DATA_BACKEND=postgres/);
  assertRefused(run("scripts/translation/propose-glossary-drafts.ts", [...write, deployment], backend), /requires --confirm-write=propose-glossary-drafts/);
  assertRefused(run("scripts/translation/propose-glossary-drafts.ts", [...write, "--confirm-write=propose-glossary-drafts", "--expected-deployment=other/db"], backend), /does not match target deployment/);
  assertRefused(run("scripts/translation/propose-glossary-drafts.ts", [...write, "--confirm-write=propose-glossary-drafts", deployment], { ...backend, DATA_WRITES_FROZEN: "1" }), /DATA_WRITES_FROZEN/);
});

test("approve-glossary-drafts refuses a write without the full ceremony before connecting", () => {
  const backend = { DATA_BACKEND: "postgres" };
  const plan = "scripts/translation/write-ceremony.test.mjs";
  const script = "scripts/translation/approve-glossary-drafts.ts";
  const write = ["--locale", "de", "--plan", plan, "--reason", "Reviewed plan", "--write"];
  assertRefused(run(script, write), /DATA_BACKEND=postgres/);
  assertRefused(run(script, [...write, deployment], backend), /requires --confirm-write=approve-glossary-drafts/);
  assertRefused(run(script, [...write, "--confirm-write=propose-glossary-drafts", deployment], backend), /requires --confirm-write=approve-glossary-drafts/);
  assertRefused(run(script, [...write, "--confirm-write=approve-glossary-drafts", "--expected-deployment=other/db"], backend), /does not match target deployment/);
  assertRefused(run(script, [...write, "--confirm-write=approve-glossary-drafts", deployment], { ...backend, DATA_WRITES_FROZEN: "1" }), /DATA_WRITES_FROZEN/);
  const ceremony = ["--locale", "de", "--plan", plan, "--write", "--confirm-write=approve-glossary-drafts", deployment, "--actor-email=admin@example.com", "--recovery-out=unused-journal.jsonl", `--confirm-plan=${"0".repeat(64)}`];
  assertRefused(run(script, [...ceremony, "--reason", "Reviewed plan"], backend), /Missing admin token for editorArticleWrite/);
  assertRefused(run(script, ceremony, { ...backend, DATA_ADMIN_TOKEN_EDITOR_ARTICLE_WRITE: "example-token" }), /Pass --reason/);
});

test("apply-style-guide refuses a write without the full ceremony before connecting", () => {
  const backend = { DATA_BACKEND: "postgres" };
  const guide = "scripts/translation/write-ceremony.test.mjs";
  const script = "scripts/translation/apply-style-guide.ts";
  const write = ["--locale", "de", "--guide", guide, "--save", "--approve", "--reason", "Reviewed guide", "--write"];
  assertRefused(run(script, write), /DATA_BACKEND=postgres/);
  const untargeted = spawnSync("bun", ["--no-env-file", "--preload", "./scripts/postgres/preload-server-only.ts", script, ...write, "--confirm-write=apply-style-guide", deployment], {
    cwd: repoRoot,
    encoding: "utf8",
    env: { PATH: process.env.PATH, HOME: process.env.HOME, ...backend },
  });
  assertRefused(untargeted, /Pass --target <postgres-url> or set TARGET_POSTGRES_URL/);
  assertRefused(run(script, [...write, deployment], backend), /requires --confirm-write=apply-style-guide/);
  assertRefused(run(script, [...write, "--confirm-write=approve-glossary-drafts", deployment], backend), /requires --confirm-write=apply-style-guide/);
  assertRefused(run(script, [...write, "--confirm-write=apply-style-guide", "--expected-deployment=other/db"], backend), /does not match target deployment/);
  assertRefused(run(script, [...write, "--confirm-write=apply-style-guide", deployment], { ...backend, DATA_WRITES_FROZEN: "1" }), /DATA_WRITES_FROZEN/);
  const ceremony = ["--locale", "de", "--guide", guide, "--save", "--write", "--confirm-write=apply-style-guide", deployment, "--actor-email=admin@example.com", "--recovery-out=unused-journal.jsonl", `--confirm-plan=${"0".repeat(64)}`];
  assertRefused(run(script, [...ceremony, "--reason", "Reviewed guide"], backend), /Missing admin token for editorArticleWrite/);
  assertRefused(run(script, ceremony, { ...backend, DATA_ADMIN_TOKEN_EDITOR_ARTICLE_WRITE: "example-token" }), /Pass --reason/);
});

test("repair-scrambled-dates refuses a write without the full ceremony before connecting", () => {
  const backend = { DATA_BACKEND: "postgres" };
  const script = "scripts/translation/repair-scrambled-dates.ts";
  const plan = `--confirm-plan=${"0".repeat(64)}`;
  assertRefused(run(script, ["--write", plan]), /DATA_BACKEND=postgres/);
  assertRefused(run(script, ["--write", plan, deployment], backend), /requires --confirm-write=repair-scrambled-dates/);
  assertRefused(run(script, ["--write", plan, "--confirm-write=backfill-segment-stamps", deployment], backend), /requires --confirm-write=repair-scrambled-dates/);
  assertRefused(run(script, ["--write", plan, "--confirm-write=repair-scrambled-dates", "--expected-deployment=other/db"], backend), /does not match target deployment/);
  assertRefused(run(script, ["--write", plan, "--confirm-write=repair-scrambled-dates", deployment], { ...backend, DATA_WRITES_FROZEN: "1" }), /DATA_WRITES_FROZEN/);
  assertRefused(run(script, ["--write", "--confirm-write=repair-scrambled-dates", deployment], backend), /--confirm-plan/);
});
