# Translation agent runbook

Quick operational reference for coding agents running, updating, or
troubleshooting dose.wiki translations. For deep architecture details, see
[locale mirrors](../operations/locale-mirrors.md) and the
[translation workbench guide](translation-workbench.md).

## 30-second mental model

- **Single English baseline:** dose.wiki does not keep separate translated
  copies of records. Every translatable English leaf is content-hashed and
  stored in Postgres `"translationSegments"` keyed by `(locale, hash)`.
  Untouched paragraphs stay cached across edits; missing hashes safely fall back
  to English.
- **14 non-English locales** (`TRANSLATION_LOCALE_CODES` in
  `content/i18n/localeRegistry.json`):
  - **3 hosted subdomain mirrors** (`LIVE_LOCALE_CODES`: `zh-Hans`, `ru`, `fa`)
    with ISR caches and immediate `publicCachePublications` invalidation.
  - **11 dynamic reader paths** (`/read/<code>`: `ar`, `cs`, `de`, `es`, `fr`,
    `hi`, `ja`, `ko`, `nl`, `pl`, `pt`) with `noindex, follow` and a 15-minute
    data cache (`PUBLIC_DATA_CACHE_REVALIDATE_SECONDS = 900`).
- **Auto-maintenance on English edits:** Publishing an English substance,
  effect, report, library article, replication, or contributor profile enqueues
  incremental jobs for **all 14 locales** (`publication-delivery`,
  `writing-article`, `publishReplicationRecord`,
  `revalidateContributorSurfaces`). Every 5 minutes,
  `/api/cron/translation-refresh` translates only the changed paragraph hashes
  using `OPENROUTER_API_KEY` on `dosewiki-admin`.
- **Stamps:** Each segment stores a stamp binding it to the model, prompt,
  approved style guide revision, and matched approved glossary rows so the
  system knows exactly what is fresh vs. stale.

## Non-negotiable safety rules

1. **Human approval for production writes:** Every production PlanetScale
   Postgres write requires explicit human approval for that operation (see
   [data credentials](../operations/data-credentials.md)). A dry run never
   grants write permission.
2. **Never set human review status:** Only human editors approve paragraph or
   glossary review status ([ADR 0003](../adr/0003-advisory-review-flags.md)).
   Agent flags and drafts are advisory.
3. **No secrets or workstation paths in Git or logs:** Never print
   `OPENROUTER_API_KEY` or `DATABASE_URL`.

## Common tasks

### 1. Dry-run or test-translate locally (read-only)

```bash
bun run translate:locale -- --locale=es --corpus=substances --slug=lsd --dry-run
```

Reads approved Postgres glossary + style guide and builds local manifests
without writing to Postgres or calling the model when `--dry-run` is set.

### 2. Update UI strings / static message catalogs

UI strings in React code and `/docs/*` do **not** auto-translate on deploy.
When adding new English UI strings, first preview and build the locale catalog
with `translate:ui` (see
[locale mirrors](../operations/locale-mirrors.md) for full catalog options):

```bash
bun run translate:ui -- --locale=<code> --live-copy --report
bun run translate:ui -- --locale=<code> --live-copy --write
```

After editing `content/i18n/messages/*.json` directly (or after building
catalogs), regenerate digests, client packs, and coverage manifests, then verify:

```bash
bun run i18n:refresh-catalogs
bun run test:workflow -- scripts/translation/ui-client-packs.test.ts
bun run test -- src/i18n/catalogPublication.test.ts
```

### 3. Fix a validator rule or engine protection bug

Core files: `scripts/translation/validate.mjs`, `scripts/translation/engine.mjs`,
`scripts/translation/locales.mjs`, `scripts/translation/segment-manifest.mjs`.
Run the full fast translation verification suite after any edit:

```bash
bun run test:workflow -- scripts/translation/validate.test.mjs scripts/translation/engineProtection.test.mjs scripts/translation/segment-manifest.test.mjs
bun run lint:files -- <changed-files>
bunx next typegen && bunx tsc --noEmit
```

### 4. Deterministic regex sweep across stored segments (no LLM call)

Use `scripts/translation/sweep-segments.mjs` when fixing a clean mechanical
defect across existing rows. The CLI accepts a single locale per invocation
(run a separate reviewed sweep for each locale). Always dry-run first and
require human approval + `--backup-out` before writing:

```bash
bun scripts/translation/sweep-segments.mjs --locale=<code> --rules=<rules.json>
```

### 5. Monitor bulk runs and diagnose rejections (read-only Postgres)

- **Bulk runs** are started/retried from `/dev/glossary` (Admin → Articles →
  Runs) and processed every minute by `/api/cron/translation-bulk` on
  `dosewiki-admin`.
- **Schema gotchas when querying Postgres read-only:**
  - `"translationJobs"` tracks queue state per `(locale, slug, mode)` with
    `completed_at`, `terminal_status` (`'rejected'` or `NULL`), `attempts`,
    `run_id`, and `last_error`.
  - `"translationRejections"` stores unresolved rejections per `(locale, hash)`
    until a successful translation clears that hash. Include all unresolved rows
    by default (joined against active `terminal_status = 'rejected'` jobs); only
    filter by `last_tried_at` (`bigint` epoch ms, not `timestamptz`) when
    scoping an investigation to a specific run.
  - `"publicCachePublications"` is the active cache-invalidation outbox used by
    the translation worker (check `pending = true` or non-null `deadLetteredAt`
    for undelivered/failed publications rather than relying on the legacy
    `"translationCacheJobs"` table).

### 6. Deploy translation worker or public changes

See [deployment](../operations/deployment.md) for full details:

- **`dosewiki-admin`** owns all writer crons (`/api/cron/*`) and
  `OPENROUTER_API_KEY`. Stage crons with
  `node scripts/deploy/stage-vercel-crons.mjs editor` before deploying worker,
  validator, or cron changes.
- **`dosewiki-public`** owns public pages and hosted mirrors (`zh`, `ru`, `fa`).
  Redeploy it when UI catalogs, substance-name tables, or public routes change;
  worker-only validator PRs only require `dosewiki-admin`.

## Key file map

| Area | Primary files |
| --- | --- |
| Locale registry & mirrors | `content/i18n/localeRegistry.json`, `src/i18n/localeRegistry.mjs`, `lib/next/localeHostPolicy.ts` |
| Prompts & reviewed names | `scripts/translation/locales.mjs`, `content/i18n/substanceNames/*.json` |
| Engine & token protection | `scripts/translation/engine.mjs`, `scripts/translation/segment-manifest.mjs` |
| Safety validator | `scripts/translation/validate.mjs`, `scripts/translation/validate.test.mjs` |
| Background workers & crons | `lib/translation/jobWorker.ts`, `src/app/api/cron/translation-refresh/route.ts`, `src/app/api/cron/translation-bulk/route.ts` |
| Auto-enqueue on English edits | `src/app/api/cron/publication-delivery/route.ts`, `src/app/api/dev/writing-article/route.ts`, `src/app/api/dev/replications/publishReplicationRecord.ts`, `src/app/api/dev/contributor-profile/contributorRevalidation.ts` |
| UI catalogs & client packs | `scripts/translation/refresh-ui-catalogs.ts`, `scripts/translation/ui-client-packs.ts` |
| Full architecture & workbench | `docs/operations/locale-mirrors.md`, `docs/workflows/translation-workbench.md` |
