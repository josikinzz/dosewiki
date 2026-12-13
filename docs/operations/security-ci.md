# Security CI

This document owns the repository's automated secret and dependency reporting policy. The checks are intentionally split between controls that are already blocking and dependency findings that are still being introduced as non-blocking reports.

## Current controls

### Secret scanning

`scripts/security/scan-secrets.mjs` is the shared scanner used by CI and the pre-commit hook.

- CI runs `node scripts/security/scan-secrets.mjs --tracked` and scans every path returned by `git ls-files`, without an extension allowlist.
- `.husky/check-secrets.sh` runs the scanner with `--staged`, reading the exact Git index blobs rather than potentially different working-tree content.
- `bun run security:check` runs the same `--tracked` scan as CI.
- A finding prints only a stable rule ID and escaped filename. Matched values and matching lines are never printed.
- Synthetic CLI tests build temporary Git repositories and construct non-working credential-shaped fixtures at runtime. No real credential or complete fixture value is stored in the repository.

A detected credential blocks the commit or CI run. If a secret or private record enters Git, stop publishing. Report only its location and a redacted fingerprint to the owner in private. The owner decides on revocation and history cleanup because prior commits still contain the data.

The scanner is a deterministic pattern check, not a complete secret-management system. It does not scan Git history, untracked files, repository settings, or external logs. Periodic history scanning and provider-side secret protection remain separate operational controls.

### Reproducible CI execution

For exact action pins, runtime versions, jobs and artifact retention, inspect `.github/workflows/vercel-policy-checks.yml` and `package.json`. The policy-check workflow uses `contents: read`; this is not a repository-wide permission invariant. `.github/workflows/molecule-pack-nightly.yml` intentionally uses `contents: write` for its separately approved generated-pack publication, governed by [nightly molecule reads](data-credentials.md#nightly-molecule-reads).

### Remote build workflow

`.github/workflows/remote-build.yml` is a manually dispatched release build of
one surface (public, editor, or Effect Index). The runner does not build: it
uploads the checked-out source to Vercel, and Vercel's builders run the build
with the project's own environment. Release builds do not run on a laptop or
on a GitHub runner; Vercel's builders are the only place the public build
completes reliably (the reasons are in
[deployment](deployment.md#where-the-build-runs)). Its inputs are the
surface, a git ref (a branch, tag, or full commit SHA; `actions/checkout`
cannot fetch a short SHA), the GitHub environment, the target (`preview` by
default, or `production`), and a dry-run switch.

The workflow runs as two jobs so that the deploy token never shares a job
with files from the requested ref:

- `prepare` selects no environment, so no Vercel secret exists in it. It
  checks out the workflow's own commit into `trusted/` and the requested ref
  into `target/`, both without persisted Git credentials. Every script it
  runs (the secret scan, the surface resolver, and the cron stager) comes
  from `trusted/` and only reads or rewrites files in `target/`. Unless the
  run is a dry run, it packs `target/` without `.git` into one tarball and
  uploads it as a one-day workflow artifact, recording its SHA-256.
- `deploy` needs `prepare`, is skipped on a dry run, and is the only job that
  selects the surface's environment. It never checks out the ref and runs no
  script from it. It downloads the tarball, checks its SHA-256, unpacks it
  into an empty directory, and installs the pinned Vercel CLI into its own
  prefix with install scripts disabled, before any step holds the token. Only
  the upload step receives `VERCEL_TOKEN`, `VERCEL_ORG_ID`, and
  `VERCEL_PROJECT_ID`, as environment variables; the CLI reads the token from
  the environment, so it never appears in argv.

No `run:` body interpolates an input or step output directly; each one
reaches the shell through `env:` and is quoted there.
`scripts/build/build-surface.test.mjs` fails when this layout regresses.

What it can do:

- run the secret scan and stage the surface's cron jobs into the upload;
- upload the source with `vercel deploy`: a preview deployment, or with
  `target: production` a production deployment created with `--skip-domain`,
  which serves the production environment at its own URL and holds no domain
  until the release ceremony promotes it;
- print the deployment URL as the job summary. The build log on the Vercel
  deployment ends with the prerender census and elapsed time, which
  `bun run build:vercel` prints after a successful build.

What it cannot do, by construction:

- build on the runner or upload prebuilt output;
- hold a database URL: the build reads the Vercel project's own
  environment, never a GitHub secret;
- assign a domain or promote: every production upload passes
  `--skip-domain`, and there is no `alias` or `promote` step;
- run on push or on a schedule: `workflow_dispatch` only, so a dispatcher
  needs write access, and the selected environment must set
  `RELEASE_BUILD_ENABLED=true`. The environments have no required reviewer;
  [data credentials](data-credentials.md#environment-protection) records the
  live state.

The Vercel token it uses is a team token. Vercel does not scope tokens below
deploy capability, so the only thing keeping it from promoting is the absence
of a step that would. Treat it as production-capable and record its scope in
[data credentials](data-credentials.md#remote-build-deploy-token). A dry run
(`dry_run: true`) prints the commit, surface, target, and staged cron paths,
and uploads nothing.

### Dependency audit reporting

The policy-check workflow reports production and full dependency graphs separately.
Its job definition owns the exact audit commands, artifact names and retention.
Both audits write JSON with `continue-on-error`, because `bun audit` exits non-zero for any advisory, including low and moderate ones. The artifact upload runs whatever the outcome.

The production audit is blocking. `scripts/security/check-dependency-audit.mjs` reads `security-audit-production.json` and fails the job when it holds a critical, high, or unrated advisory, or when the report is missing, empty, or not valid JSON. It prints a table of the failing advisories to the log and the job summary. Low and moderate production advisories stay visible but do not block. The full graph stays informational.

The audit job runs Bun 1.4.0 while the rest of CI and `packageManager` stay on 1.3.5. Bun 1.3.5 counts the devDependencies of the `file:vendor/openchemlib` dependency (Vite, Vitest, ESLint) as production, so its `--production` report nearly equals the full graph. Run `bun audit --production` locally with Bun 1.4.0 or later to reproduce the gate. Move the audit job back to the shared version only once that version classifies the fork's devDependencies correctly.

Dependency upgrades and advisory remediation are tracked separately from this reporting control. Do not use `bun audit fix` automatically in CI.
`.github/dependabot.yml` opens weekly update pull requests for the Bun graph and the pinned GitHub Actions, with minor and patch bumps grouped per ecosystem. Nothing merges them automatically; each one goes through review and CI like any other change.
Time-limited exceptions and the reasons behind the top-level overrides are recorded under [Dependency overrides and exceptions](#dependency-overrides-and-exceptions); current status requires fresh evidence.

## Promotion to required checks

Promote a dependency audit from informational to required only when all of these conditions are met:

1. **Stable execution:** the audit has produced valid JSON artifacts in at least five consecutive default-branch runs without registry or tooling failures.
2. **Triage complete:** every current advisory is classified as production-reachable, development-only, or not reachable in this repository.
3. **High-impact production risk resolved:** no unexpired Critical or High production-reachable advisory remains.
4. **Exceptions are accountable:** every accepted advisory has a linked issue, rationale, owner, review date, and expiry date; an exception may not suppress an entire severity class.
5. **Ownership exists:** a named maintainer reviews new failures and dependency remediation stays tracked in the issue tracker.
6. **Preview proof:** the proposed blocking behavior passes on a pull request without changing application dependencies as part of the policy-only change.

Production auditing was promoted first, on 2026-12-10, through a gate step that follows the JSON report. Keep the full graph informational until development/build advisories meet the same triage and exception criteria; then promote it independently.

If registry downtime or a Bun regression causes false failures after promotion, temporarily return only the affected audit to informational mode in a reviewed change. Do not disable secret scanning, discard audit artifacts, or broadly ignore advisories.

## Dependency overrides and exceptions

`package.json` declares top-level `overrides`. Bun supports only top-level overrides, so each one must stay inside every consumer's declared range; an override that crosses a consumer's major version is not an acceptable fix.

| Override | Why it exists |
| --- | --- |
| `cross-spawn` `7.1.2` | Within the declared `^7.0.3` and `^7.0.6` ranges of `execa` (production, through `@vercel/functions`, `@vercel/oidc`, and `@vercel/cli-exec`) and ESLint; removes Windows command and argument injection advisories. |
| `dompurify` `3.5.1` | Within Mermaid's `^3.3.3` and posthog-js's `^3.4.13`; removes the `SAFE_FOR_TEMPLATES` bypass and `IN_PLACE` advisories from the browser bundle. |
| `source-map-js` `1.3.0` | Within every consumer's `^1.2.1` or `^1.2.4`; moves the nested Tailwind, css-tree, and magicast resolutions off 1.2.1 (indexed source-map denial of service). |
| `undici` `7.30.2` | Within jsdom's declared `^7.25.0` range; removes HTTP, proxy, WebSocket, cookie, and cache advisories from the test graph. |
| `fast-uri` `3.1.9` | Within Ajv's declared `^3.0.1` range; removes URL parsing advisories from webpack schema validation. |
| `flatted` `3.4.2` | Removes recursion and prototype-pollution advisories from ESLint cache handling. |
| `picomatch` `4.0.5` | Removes method-injection and ReDoS advisories from Vite, Vitest, and TypeScript ESLint chains. |

The `postcss` override was removed on 2026-12-10. Next 16.4.6 pins the patched `postcss@8.5.23`, and the root devDependency declares the same version.

Remove an override when the consumer declares the patched line itself.

Accepted advisories are dated reachability decisions, not fresh assertions about the checkout. Each keeps its rationale, review date, expiry, and exit condition until a new audit supplies current graph and call-site evidence. An exception may not suppress an entire severity class, and no exception is resolved merely because a declaration changed.

No accepted advisory is open. The three accepted on 2026-08-11 expired on 2026-10-11. On 2026-10-20 a `bun audit` from a frozen install still reported two of them. A lockfile refresh inside each consumer's declared range closed those two, with no override:

| Exception | Advisory | How it closed |
| --- | --- | --- |
| DEP-EXC-001 | `uuid` [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq) | `next-auth@4.24.15` declares `uuid ^11.1.1`, and the lockfile resolves `uuid@11.1.1`. |
| DEP-EXC-002 | `minimatch` and `brace-expansion` through `eslint-plugin-jsx-a11y` | `eslint-plugin-jsx-a11y`'s `minimatch ^3.1.2` resolves to `3.1.5`. Every `brace-expansion ^1.1.7` resolves to `1.1.21`. |
| DEP-EXC-003 | `ajv` [GHSA-2g4f-4pwh-qvx6](https://github.com/advisories/GHSA-2g4f-4pwh-qvx6) through `raw-loader` | `schema-utils@3.3.0`'s `ajv ^6.12.5` resolves to the hoisted `ajv@6.15.0`. |

Bun 1.3.5 does not re-resolve a deleted nested `bun.lock` entry. It falls back to the hoisted version, even when that version breaks the declared range. To move one nested resolution, rewrite its entry with the registry version, dependencies and integrity. Then prove the result with `bun install --frozen-lockfile` into an empty `node_modules`, and check that a plain `bun install` leaves `bun.lock` unchanged.

### Review procedure

Before claiming current advisory counts, resolving an exception, or extending it:

1. rerun `bun audit --production --json` and `bun audit --json` from a frozen install (`bun install --frozen-lockfile`);
2. run `bun why <package>` for each remaining package;
3. confirm the exact call site and trust boundary still match this record;
4. check upstream stable releases before extending an exception;
5. never extend beyond the expiry without a new dated rationale and owner.

## Verification

When changing this surface, use the focused scanner and CI-policy checks and the
applicable verification commands declared in `package.json`. Inspect the workflow
itself for its current execution graph rather than copying that graph here.
