# Data credentials and write targets

This is the current authority for production data targets, credentials, write preconditions, expected results, and recovery. PlanetScale Postgres is the only active database backend.

## Authority and allowlist

A production write needs two things: the command is a listed writer in `scripts/lib/production-writer-inventory.mjs`, and a human approves the exact operation. Adding a writer to the inventory, or changing one, is an ordinary reviewed pull request. Running it against production still needs approval.

The owner's autonomous citation program covers verifying, repairing or pruning citations, references, claims and legality text on draft and public articles. Each wave requires a fresh PlanetScale backup, a short-lived database role deleted after the wave, cross-model verification, quote checks, a dry run and post-write verification. These fixes leave editorial review status unchanged.

For a qualifying wave, the owner's standing authorization satisfies the approval requirement for the exact operation, production target and verified changes in that wave's reviewed plan. No second approval is needed for that scope. If the target or changes fall outside the grant, obtain explicit owner approval before writing.

All other production writes require human approval. Destructive non-citation data or schema deletions and migrations require explicit owner approval. A successful dry run or guard check is evidence, not approval.

Application writes remain role- and intent-scoped. Public service writes are limited to the existing create-only allowlist. In the native source contract, Public DoseWiki receives only `DATA_ADMIN_TOKEN_PUBLIC_INTAKE_CREATE`; Effect Index receives no data write credential and forwards intake to the approved receiver. Only the editor deployment may carry the general admin credential tier. This describes the required release configuration, not a claim that live variables have been renamed.

## Running a remote Postgres command

Reads and writes take different paths.

**Reads.** A read-only command against an explicit pooled or read-only target is routine and needs no write approval. Load credentials without printing or committing them, and prefer `POSTGRES_POOLED_URL` for application-shaped reads. Read-only commands built on `guardReadTarget` in `scripts/postgres/targetGuard.ts` need only the explicit target; they set `DATA_WRITES_FROZEN=1` for their own process. Commands that read through `createDataClient` or `guardTarget` still refuse a non-loopback host without `--allow-remote` and `POSTGRES_IMPORT_CONFIRM=<host>`; that guard's message says "write" even for a read. A matching `--expected-deployment` does not satisfy this guard.

**Writes.** Run the command's dry run or plan mode first and review its target, plan, counts, rejects and recovery output. Then, with approval for the exact target and changes, repeat it with `--write` and its confirmations. The command prints the exact confirmation phrase and deployment value it expects. For a writer built on `createProductionWriteCommand`, a matching `--expected-deployment=<host>/<database>` confirms the remote host at the write boundary; `POSTGRES_IMPORT_CONFIRM` is optional there, but a value naming another host refuses. That covers only the boundary check. `postgres:migrate` also runs `guardTarget`, and writers that open their connection through `createDataClient` (for example `data:repair-chemistry-dose-hygiene`) hit that guard too, so they still need `--allow-remote` and `POSTGRES_IMPORT_CONFIRM`. Data-ops writers (`createDataOpsRunContext`) need both as well. The shape below satisfies both:

```bash
set -a && . ./.env.local && set +a
export DATA_BACKEND=postgres
export TARGET_POSTGRES_URL="$POSTGRES_POOLED_URL"
export POSTGRES_IMPORT_CONFIRM=<region>.pg.psdb.cloud

bun run <command> -- <operation-args> --dry-run --allow-remote
bun run <command> -- <operation-args> --write --allow-remote \
  --confirm-write=<operation-phrase> \
  --expected-deployment=<region>.pg.psdb.cloud/postgres
```

For commands that accept only a planning invocation rather than `--dry-run`, omit `--write` and follow the command's printed next step. Operation-specific confirmations remain additional requirements.

For a local rehearsal, use an explicit target:

```bash
DATA_BACKEND=postgres bun run <command> -- <operation-args> \
  --target postgres://localhost:5432/dosewiki
```

Application fallback variables never select a privileged target. Migrations use the fixed Drizzle configuration and direct connection owned by `drizzle.config.ts`; never forward arbitrary Drizzle arguments.

Expected result: the plan names the intended host/database, reports no unexplained rejects or mismatches, and the write result matches the reviewed plan. Stop on target drift, missing confirmation, partial failure, unexpected counts, or a frozen-write refusal. Do not bypass a refusal.

## Credentials and freeze

The native source reads `DATA_ADMIN_KEY` and the scoped `DATA_ADMIN_TOKEN_*` names declared in `server/lib/adminIntentTokens.ts`. That module owns the intent vocabulary. Each scoped token name preserves its intent suffix; no legacy-name fallback aliases exist.

Use the operation's scoped token when defined. The existing general-key fallback, where permitted by the intent policy, reads only `DATA_ADMIN_KEY`. Never copy credential values into docs, argv, logs, or committed files. Source edits do not change local secret files, provider environments, token values, or revocations.

Release must atomically pair the approved native artifacts and matching scoped configuration across application, cron, CI, and ordinary operator processes. Inventory each actual environment, approve its exact rename set and destination, retain a previous compatible artifact/configuration pair for rollback, and keep public and Effect Index credential isolation intact.

`DATA_WRITES_FROZEN=1` is authoritative across editor routes, sessionless auth writes, service writes, and operator clients. A frozen result is expected safety behavior. Only an owner decision reopens writes.

The Postgres runtime needs `REPLICATION_MEDIA_BASE_URL` for correct replication reads. Read-only public and Effect Index processes must not receive `DATA_ADMIN_KEY` merely to satisfy runtime startup. `lib/postgres/runtime/deploymentEnv.ts` owns this split. A signup receiver additionally requires `MAILING_LIST_IP_HASH_SECRET` and the shared limiter table from migration `0015_shared_signup_rate_limits`; missing storage or hashing configuration fails closed, not to a process-local allowance. An Effect Index relay and its receiver share `MAILING_LIST_RELAY_SECRET` so the receiver limits each relayed reader by a signed client address; without it the receiver limits the relay's own address.

## Schema migrations

`bun run postgres:migrate` is the only production schema path. Its implementation must require an explicit `--target` or `TARGET_POSTGRES_URL`, preserve `--expected-deployment` as the remote-host confirmation, use the fixed repository Drizzle config, and reject arbitrary forwarded arguments. Without `--write` it only prints the plan (`--dry-run` names that mode explicitly) and never starts Drizzle. Applying migrations takes `DATA_BACKEND=postgres`, an open freeze, and `--write --confirm-write=postgres-migrate --expected-deployment=<host/database>`; the plan prints the exact deployment value.

Preconditions: inspect generated migrations and `lib/postgres/migrations/meta/_journal.json`, run the migration's plan mode against the exact target, review pending migrations, and obtain production authorization. Expected result: only the reviewed pending migrations apply, followed by a clean schema verification. Recovery is the migration-specific forward repair or the owner-approved database recovery plan, never an ad hoc down migration.

Application receipts (migration readback, receiver-role privilege proof) are
retained outside this repository. A receipt proves only the environment it was
taken from, never another environment. Retain
additive schema on application rollback; never drop shared limiter state as an
improvised rollback. The pooled receiver role needs public-schema usage plus
SELECT, INSERT, UPDATE, and DELETE on `subscribeRateLimitBuckets`,
`mailingListSubscribers`, and `documentIds`.

## Nightly molecule reads

`.github/workflows/molecule-pack-nightly.yml` owns the source branch, schedule,
read-only secret/variable bindings and exact generated-pack Git write targets.
Do not infer live activation from this document or from configuration alone.
The database run must remain read-only with `DATA_WRITES_FROZEN=1`, while pack
publication is a separate Git mutation behind the repository deployment guard.

Before initial activation or any configuration or source-revision change, verify both GitHub values and prove that the dedicated reader authenticates without write or admin privileges. Configuration alone does not publish the Postgres-capable producer and its dependencies: review the exact source revision present on the workflow branch before authorizing a run. Workflow publication and dispatch require owner approval because the job can commit and push public pack outputs. Expected result is a read-only database run with the freeze engaged. Recovery is to disable the schedule and inspect its report; it has no database-write rollback.

## Remote build deploy token

The remote build workflow (see [security CI](security-ci.md#remote-build-workflow))
authenticates to Vercel with one token per GitHub environment. Provisioning it
is a human step:

- Create the token in Vercel with the narrowest scope the account offers (the
  team that owns the three projects, nothing wider). Vercel tokens cannot be
  restricted to "deploy but never alias", so the token is production-capable.
  The workflow's lack of an alias or promote step is what keeps it from
  promoting.
- Store it only as `VERCEL_TOKEN` in the GitHub environment for that surface,
  never in `.env.local`, argv, logs, or this file.
- Record here the token's scope, the environment it lives in, and the date it
  was created, without the value. Rotate it with the same record.

| Environment | Surface | Token scope | Created | Notes |
| ----------- | ------- | ----------- | ------- | ----- |
| `remote-build-public` | public | team `josies-projects`, no expiry | 2026-09-23 | token `github-remote-build-public`; `VERCEL_PROJECT_ID` is `dosewiki-public` |
| `remote-build-editor` | editor | team `josies-projects`, no expiry | 2026-09-23 | token `github-remote-build-editor`; `VERCEL_PROJECT_ID` is `dosewiki-admin` |
| `remote-build-effectindex` | effectindex | team `josies-projects`, no expiry | 2026-09-23 | token `github-remote-build-effectindex`; `VERCEL_PROJECT_ID` is `effectindex` |

Each `VERCEL_TOKEN` is created in the Vercel dashboard (the API refuses to mint
tokens from a CLI login session) and scoped to the team, not one project. The
CLI reads the user and team before any project call. A project-scoped token is
refused both, so `vercel pull` and `vercel deploy` fail with "Could not
retrieve Project Settings". The token has no expiry by owner decision, so
rotation is manual: revoke it under Account Settings, Tokens, create a
replacement with the same name and scope, and set it with
`gh secret set VERCEL_TOKEN --env <environment>`.

### Environment contents

`.github/workflows/remote-build.yml` reads exactly these values from the
selected environment. Only its `deploy` job selects the environment, and that
job runs no code from the requested ref; the secrets reach only its upload
step, as environment variables
([security CI](security-ci.md#remote-build-workflow)):

| Name | Kind | Purpose |
| ---- | ---- | ------- |
| `VERCEL_TOKEN` | secret | Deploy token described above. It can create production deployments. |
| `VERCEL_ORG_ID` | secret | The Vercel team id |
| `VERCEL_PROJECT_ID` | secret | The project id for this surface only |
| `RELEASE_BUILD_ENABLED` | variable | Must be `true`. The same explicit gate the policy workflow uses. |

It reads no database URL, because Vercel builds the upload with the project's
own environment. `POSTGRES_POOLED_READONLY_URL` (secret) and
`REPLICATION_MEDIA_BASE_URL` (variable) belong to the `release-build` job in
`.github/workflows/vercel-policy-checks.yml`. That job builds on the runner
and resolves them from its selected environment or the repository. No
environment either workflow selects may hold `DATA_ADMIN_KEY`, any
`DATA_ADMIN_TOKEN_*`, or a Postgres URL with write grants.

### Environment protection

Read on 2026-10-20 with `gh api repos/josikinzz/dosewiki/environments`:
`remote-build-public`, `remote-build-editor`, and `remote-build-effectindex`
have no protection rules (no required reviewer, no wait timer) and no
deployment branch policy. The repository is public, and GitHub offers required
reviewers on public repositories on every plan. The earlier "private
repository" reason for having none no longer applies. Adding a reviewer is an
owner decision.

Until then, anyone with write access can dispatch a build of any ref into any
of these environments, including a `target: production` upload. That upload
holds no domain. Promotion stays the manual release ceremony in
[deployment](deployment.md#build-and-release-sequence). Re-read the live state
before you rely on it.

## Application rollback

Application rollback restores a previous compatible Postgres artifact and configuration while retaining current data. There is no alternate-backend rollback command in this checkout; PlanetScale Postgres is the only runtime. Any exceptional database recovery requires fresh owner authorization and all target, freeze, role and confirmation gates.

## Ownership and recovery pointers

- Executable commands: `package.json`
- Script catalog: [scripts README](../../scripts/README.md)
- Backend and target selection: `scripts/lib/data-client.ts`
- Remote Postgres guard: `scripts/postgres/targetGuard.ts` (the one explicit target resolver and loopback list: `--target` or `TARGET_POSTGRES_URL` only, a blank value is refused)
- Env-file loading: two layers can fill unset variables, `TARGET_POSTGRES_URL` included. Bun loads `.env*` unless the `package.json` entry passes `--no-env-file`. Then `createProductionWriteCommand` and `createDataOpsRunContext` read `.env.local` unless the script passes `loadsEnvLocal: false`. Only five writer entries turn off both: `postgres:migrate`, `postgres:import`, `postgres:rebuild-derived`, `translate:glossary:import-drafts`, and `translate:publication-index`. For any other writer, read its package entry and script before you assume it ignores env files
- Write confirmation boundary: `scripts/lib/production-write-command.mjs`; `authorizeProductionWrite` runs the freeze, the confirmation and deployment match, then the remote-host guard, in that order, and returns the target a script builds its pool from. A matching `--expected-deployment` confirms the remote host; `POSTGRES_IMPORT_CONFIRM`, when set, must name the same host. Every writer built on this boundary calls it with `--write` right after printing its command, before any upload, file write, or mutation, and `executeProductionWrite` calls it before its mutation. Other listed writers authorize through the storage, data-ops, batch, or local-rehearsal guards below instead. `scripts/lib/production-write-command-surface.test.mjs` fails a writer that calls none of the accepted guards
- Storage write boundary: `scripts/lib/storage-write-authorization.mjs`; `authorizeStorageWrite` runs the freeze, then requires `--write` and exact `--confirm-write`, `--confirm-plan`, `--confirm-target`, and `--confirm-bucket` values. Every storage uploader calls it before its first upload and rechecks the freeze at each upload sink. The surface test fails an uploader that does not call it. Storage writes never take a Postgres target.
- Data-ops write boundary: `scripts/lib/data-ops-run-context.mjs`; `assertDataOpsWriteAllowed` runs the freeze, the dry-run and write-mode checks, the operation confirmation and deployment match, then the remote-host guard, and `createBatchTargetClient` in `scripts/batch/lib/batch-targets.mjs` calls it before it builds a client. Every data-ops writer runs it in write mode before its first database read, network call, or file write.
- Operator-write inventory: `scripts/lib/production-writer-inventory.mjs` (`writers`, plus `exemptions` for scripts the detector flags that do not write production, each with its reason)
- Read target guard: `guardReadTarget` in `scripts/postgres/targetGuard.ts` (explicit target, freezes writes for the process)
- Global freeze: `lib/runtime/dataWriteFreeze.ts`
- Deployment topology: [deployment](deployment.md)
