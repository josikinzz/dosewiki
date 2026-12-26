import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const scannerPath = path.join(repoRoot, "scripts/security/scan-secrets.mjs");

function git(root, ...args) {
  const result = spawnSync("git", args, {
    cwd: root,
    encoding: "utf8",
  });

  assert.equal(result.status, 0, result.stderr);
}

async function createRepo() {
  const root = await mkdtemp(path.join(os.tmpdir(), "dosewiki-secret-scan-"));
  git(root, "init", "--quiet");
  git(root, "config", "user.email", "scanner-test@example.invalid");
  git(root, "config", "user.name", "Secret Scanner Test");
  return root;
}

function runScanner(root, mode = "--tracked") {
  return spawnSync(process.execPath, [scannerPath, mode], {
    cwd: root,
    encoding: "utf8",
  });
}

test("tracked scan covers files regardless of extension or binary bytes", async () => {
  const root = await createRepo();

  try {
    await writeFile(path.join(root, "notes.uncommon-extension"), "ordinary documentation\n");
    await writeFile(path.join(root, "asset.bin"), Buffer.from([0, 1, 2, 3, 4]));
    git(root, "add", "notes.uncommon-extension", "asset.bin");

    const result = runScanner(root);

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Scanned 2 tracked files; no potential secrets found\./);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("findings report only the rule and filename, never the matched value", async () => {
  const root = await createRepo();
  const syntheticValue = ["sk", "live", "A".repeat(24)].join("-");

  try {
    await writeFile(path.join(root, "configuration.weird"), `token=${syntheticValue}\n`);
    git(root, "add", "configuration.weird");

    const result = runScanner(root);

    assert.equal(result.status, 1);
    assert.match(result.stdout, /OPENAI_STYLE_API_KEY\s+configuration\.weird/);
    assert.doesNotMatch(result.stdout, new RegExp(syntheticValue));
    assert.doesNotMatch(result.stderr, new RegExp(syntheticValue));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("staged scan reads the index rather than an unstaged clean replacement", async () => {
  const root = await createRepo();
  const syntheticValue = ["ghp", "B".repeat(36)].join("_");

  try {
    await writeFile(path.join(root, "credentials.txt"), `${syntheticValue}\n`);
    git(root, "add", "credentials.txt");
    await writeFile(path.join(root, "credentials.txt"), "clean working tree content\n");

    const result = runScanner(root, "--staged");

    assert.equal(result.status, 1);
    assert.match(result.stdout, /GITHUB_CLASSIC_PAT\s+credentials\.txt/);
    assert.doesNotMatch(result.stdout, new RegExp(syntheticValue));
    assert.doesNotMatch(result.stderr, new RegExp(syntheticValue));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("repository-specific hosted deploy-key and R2 credential shapes are detected and redacted", async () => {
  const root = await createRepo();
  const deploySecret = ["prod", "acme-deployment"].join(":") + "|" + "D".repeat(40);
  const r2Secret = ["E".repeat(20), "F".repeat(20)].join("");

  try {
    await writeFile(
      path.join(root, "provider.env"),
      `PROVIDER_DEPLOY_KEY=${deploySecret}\nCLOUDFLARE_R2_SECRET_ACCESS_KEY="${r2Secret}"\n`,
    );
    git(root, "add", "provider.env");

    const result = runScanner(root);

    assert.equal(result.status, 1);
    assert.match(result.stdout, /HOSTED_DEPLOY_KEY\s+provider\.env/);
    assert.match(result.stdout, /CLOUDFLARE_R2_SECRET_ACCESS_KEY\s+provider\.env/);
    for (const secret of [deploySecret, r2Secret]) {
      assert.doesNotMatch(result.stdout, new RegExp(secret));
      assert.doesNotMatch(result.stderr, new RegExp(secret));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("repository-native admin token and secret variable names are detected and redacted", async () => {
  const root = await createRepo();
  const editorToken = ["Q7wR9tY2uI4oP6aS8dF1gH"].join("");
  const authSecret = ["Zx3Cv5Bn7M9kL1jH4gF2dSa"].join("");
  const cronSecret = ["Lq0wE9rT8yU7iO6pL5kJ4hGf"].join("");

  try {
    await writeFile(
      path.join(root, "native.env"),
      [
        `DATA_ADMIN_TOKEN_EDITOR_ARTICLE_WRITE=${editorToken}`,
        `AUTH_SECRET=${authSecret}`,
        `CRON_SECRET="${cronSecret}"`,
        "",
      ].join("\n"),
    );
    git(root, "add", "native.env");

    const result = runScanner(root);

    assert.equal(result.status, 1);
    assert.match(result.stdout, /GENERIC_SECRET_ASSIGNMENT\s+native\.env/);
    for (const secret of [editorToken, authSecret, cronSecret]) {
      assert.doesNotMatch(result.stdout, new RegExp(secret));
      assert.doesNotMatch(result.stderr, new RegExp(secret));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("credential-shaped text in a filename is redacted from findings", async () => {
  const root = await createRepo();
  const syntheticValue = ["sk", "proj", "C".repeat(24)].join("-");
  const pathname = `leak-${syntheticValue}.txt`;

  try {
    await writeFile(path.join(root, pathname), `${syntheticValue}\n`);
    git(root, "add", pathname);

    const result = runScanner(root);

    assert.equal(result.status, 1);
    assert.match(result.stdout, /OPENAI_STYLE_API_KEY\s+leak-\[REDACTED\]\.txt/);
    assert.doesNotMatch(result.stdout, new RegExp(syntheticValue));
    assert.doesNotMatch(result.stderr, new RegExp(syntheticValue));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

const SHAPE_FIXTURES = [
  ["an OpenRouter key", "OPENROUTER_API_KEY", `token=${["sk", "or", "v1", "a1b2c3d4".repeat(8)].join("-")}\n`],
  ["an Anthropic key", "ANTHROPIC_API_KEY", `token=${["sk", "ant", "api03", "Cd_3".repeat(12)].join("-")}\n`],
  ["an OpenAI project key", "OPENAI_STYLE_API_KEY", `token=${["sk", "proj", "Ef-4_Gh5".repeat(6)].join("-")}\n`],
  ["a rediss URL with a password", "CREDENTIAL_BEARING_URI", `cache=${["rediss", "//default:"].join(":")}${"h6J7".repeat(8)}@cache.internal.dosewiki:6379\n`],
  ["a rediss URL with a password and no user", "CREDENTIAL_BEARING_URI", `cache=${["rediss", "//:"].join(":")}${"r4S5".repeat(8)}@cache.internal.dosewiki:6379\n`],
  ["an https URL with a password", "CREDENTIAL_BEARING_WEB_URL", `hook=${["https", "//deploy:"].join(":")}${"k8L9".repeat(8)}@hooks.internal.dosewiki/path\n`],
  ["an Upstash REST token", "TOKEN_ASSIGNMENT", `${["UPSTASH_REDIS_REST", "TOKEN"].join("_")}=${"m0N1".repeat(8)}\n`],
  ["a Vercel token", "TOKEN_ASSIGNMENT", `${["VERCEL", "TOKEN"].join("_")}="${"p2Q3".repeat(8)}"\n`],
];

for (const [label, rule, content] of SHAPE_FIXTURES) {
  test(`${label} is reported as ${rule}`, async () => {
    const root = await createRepo();

    try {
      await writeFile(path.join(root, "leaked.env"), content);
      git(root, "add", "leaked.env");

      const result = runScanner(root);

      assert.equal(result.status, 1);
      assert.match(result.stdout, new RegExp(`${rule}\\s+leaked\\.env`));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
}

test("placeholders, plain links, code that builds a URL and token-named settings stay clean", async () => {
  const root = await createRepo();
  const slug = ["mask", "ant", "colony-macro-photograph-2019-large-original.jpg"].join("-");

  try {
    await writeFile(
      path.join(root, "sample.txt"),
      [
        "UPSTASH_REDIS_REST_TOKEN=",
        "VERCEL_TOKEN=your-vercel-token-goes-here",
        "REDIS_URL=rediss://default:replace-with-your-password@cache.example.com:6379",
        "REDIS_NOTIFY_URL=rediss://cache.internal.dosewiki:6379?notify=ops@alerts.internal.dosewiki",
        "REDIS_FRAG_URL=rediss://cache.internal.dosewiki:6379#owner=ops@alerts.internal.dosewiki",
        "DOCS_URL=https://dose.wiki/guide?next=/sign-in",
        "LOCAL_URL=http://localhost:3000/dev",
        "CSRF_TOKEN_COOKIE=__Host-next-auth.csrf-token",
        "REVALIDATE_TOKEN_HEADER=x-dosewiki-revalidate-token",
        "KUBE_TOKEN_FILE=/var/run/secrets/kubernetes.io/serviceaccount/token",
        "TOKENIZER=sentence-transformers/all-MiniLM-L6-v2",
        "const url = `https://${user}:${pass}@${host}/x`;",
        "git remote set-url origin https://x-access-token:${GITHUB_TOKEN}@github.com/o/r.git",
        'expect(isSafe("https://user:pass@evil.example")).toBe(false);',
        "Reject URLs such as http://admin:hunter2@10.0.0.1/ at intake.",
        'var u="https://"+a+":"+b+"@"+c;',
        '{"homepage":"https://","time":"10:30","email":"dev@dose.wiki"}',
        `image=${slug}`,
      ].join("\n"),
    );
    git(root, "add", "sample.txt");

    const result = runScanner(root);

    assert.equal(result.status, 0, result.stdout);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("adjacent placeholder and real token assignments both scan cleanly and flag the real token", async () => {
  const root = await createRepo();
  const realToken = "p2Q3".repeat(8);

  try {
    await writeFile(
      path.join(root, "adjacent.env"),
      `VERCEL_TOKEN=your-vercel-token-goes-here\nVERCEL_TOKEN=${realToken}\n`,
    );
    git(root, "add", "adjacent.env");

    const result = runScanner(root);

    assert.equal(result.status, 1);
    assert.match(result.stdout, /TOKEN_ASSIGNMENT\s+adjacent\.env/);
    assert.doesNotMatch(result.stdout, new RegExp(realToken));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("staged batches keep binary bytes, empty files and repeated blobs separate", async () => {
  const root = await createRepo();
  const token = ["ghp", "B".repeat(36)].join("_");

  try {
    for (let i = 0; i < 126; i++) {
      await writeFile(path.join(root, `a empty ${i}.txt`), "");
    }
    await writeFile(path.join(root, "b.bin"), Buffer.from([0, 255, 10, 0, 13]));
    for (const file of ["c.txt", "d.txt"]) {
      await writeFile(path.join(root, file), `\0☃\n${token}`);
    }
    git(root, "add", ".");
    await writeFile(path.join(root, "d.txt"), "clean replacement");

    const result = runScanner(root, "--staged");

    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout, /GITHUB_CLASSIC_PAT\s+c\.txt/);
    assert.match(result.stdout, /GITHUB_CLASSIC_PAT\s+d\.txt/);
    assert.doesNotMatch(result.stdout + result.stderr, new RegExp(token));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a newline in a staged path cannot inject a batch request", { skip: process.platform === "win32" }, async () => {
  const root = await createRepo();
  const token = ["ghp", "B".repeat(36)].join("_");

  try {
    await writeFile(path.join(root, "line\nbreak.txt"), token);
    git(root, "add", ".");

    const result = runScanner(root, "--staged");

    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout, /GITHUB_CLASSIC_PAT\s+line\\nbreak\.txt/);
    assert.doesNotMatch(result.stdout + result.stderr, new RegExp(token));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
