import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { parse } from "yaml";

import {
  keepPublicBuildInputs,
} from "./build-surface.mjs";

test("only NEXT_PUBLIC_* and NODE_OPTIONS lines survive as build inputs", () => {
  const pulled = [
    'NEXT_PUBLIC_SITE_FLAVOR="effectindex"',
    'POSTGRES_POOLED_URL="postgres://secret"',
    'NODE_OPTIONS="--max-old-space-size=8192"',
    'DATA_ADMIN_KEY="secret"',
    'NEXT_PUBLIC_lower="kept only when upper case"',
    'NEXT_PUBLIC_SITE_URL="https://dose.wiki"',
    '# NEXT_PUBLIC_COMMENTED="no"',
    ' NEXT_PUBLIC_INDENTED="no"',
    'NODE_OPTIONS_EXTRA="no"',
  ].join("\n");
  assert.equal(
    keepPublicBuildInputs(pulled),
    [
      'NEXT_PUBLIC_SITE_FLAVOR="effectindex"',
      'NODE_OPTIONS="--max-old-space-size=8192"',
      'NEXT_PUBLIC_SITE_URL="https://dose.wiki"',
    ].join("\n"),
  );
  assert.equal(keepPublicBuildInputs(""), "");
});

test("remote builds withhold database credentials and production promotion", async () => {
  const remote = parse(await readFile(new URL("../../.github/workflows/remote-build.yml", import.meta.url), "utf8"));
  const remoteSteps = Object.values(remote.jobs).flatMap((job) => job.steps);
  const remoteRuns = remoteSteps.map((step) => step.run ?? "").join("\n");
  const deploy = remote.jobs.deploy.steps.find((step) => step.id === "deploy");
  assert.match(deploy.run, /vercel" deploy --archive=tgz --yes \$prod_flags/);
  assert.match(deploy.run, /prod_flags="--prod --skip-domain"/);
  assert.doesNotMatch(remoteRuns, /--prebuilt|vercel\S* build|bun run build/);
  assert.doesNotMatch(remoteRuns, /vercel"? (promote|alias)/);
  assert.doesNotMatch(JSON.stringify(remote), /POSTGRES/);
});

test("remote builds keep the deploy token out of jobs that run code from the requested ref", async () => {
  const remote = parse(await readFile(new URL("../../.github/workflows/remote-build.yml", import.meta.url), "utf8"));
  const { prepare, deploy } = remote.jobs;
  assert.deepEqual(Object.keys(remote.jobs).sort(), ["deploy", "prepare"]);

  assert.equal(prepare.environment, undefined);
  assert.doesNotMatch(JSON.stringify(prepare), /\$\{\{\s*secrets\./);
  for (const step of prepare.steps.filter((candidate) => candidate.uses?.startsWith("actions/checkout@"))) {
    assert.equal(step.with["persist-credentials"], false);
  }
  for (const step of prepare.steps.filter((candidate) => candidate.run?.startsWith("node "))) {
    assert.match(step.run, /^node "\$GITHUB_WORKSPACE\/trusted\/scripts\//);
  }

  assert.equal(deploy.needs, "prepare");
  assert.equal(deploy.environment, "${{ inputs.environment }}");
  assert.equal(deploy.steps.some((step) => step.uses?.startsWith("actions/checkout@")), false);
  const tokenSteps = deploy.steps.filter((step) => /\$\{\{\s*secrets\./.test(JSON.stringify(step)));
  assert.deepEqual(tokenSteps.map((step) => step.id), ["deploy"]);
  const install = deploy.steps.findIndex((step) => step.run?.includes('"$VERCEL_CLI"'));
  assert.ok(install >= 0 && install < deploy.steps.indexOf(tokenSteps[0]));
  assert.doesNotMatch(tokenSteps[0].run, /--token|npx/);

  for (const step of [...prepare.steps, ...deploy.steps]) {
    assert.doesNotMatch(step.run ?? "", /\$\{\{/);
  }
});
