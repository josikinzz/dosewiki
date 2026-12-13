# Working on dose.wiki

Handle reversible work without asking. Choose the tools and tests that fit the task. Preserve unrelated edits. Deleting data, force-pushing and changes outside this repository need approval. Use any approval already given for that action.

## Quick start

- `bun run dev` starts Next.js. Version-matched docs are in `node_modules/next/dist/docs/`.
- `bun run test -- <path>` runs an app test. `bun run test:workflow -- <path>` runs a script test. Use `bun run lint:files -- <paths>` for focused lint or `bun run verify` for all local checks.
- [Architecture](ARCHITECTURE.md) maps the code. The [docs index](docs/README.md) links to task guides. For generated files, edit the input and use the refresh command in [lineage](data/lineage.json).

## Protect readers and editors

- PlanetScale Postgres holds the live records. Production writes need human approval for each operation except [authorized citation and legality work](docs/operations/data-credentials.md#authority-and-allowlist). Preserve the [write freeze, target and confirmation checks](docs/operations/data-credentials.md), [roles](docs/architecture/auth.md) and revision checks.
- Keep editor-only code and privileged write credentials out of public and Effect Index builds. Keep secrets, private data and workstation paths out of Git. If a leak reaches Git, stop publishing and [report it privately](docs/operations/security-ci.md#secret-scanning).
- Surface failed reads as errors. Publish educational information, never medical advice. Only a human editor sets [review status](docs/adr/0003-advisory-review-flags.md). Agent flags are advisory.
