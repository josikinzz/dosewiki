# Social cards

## Public DoseWiki square cards

The public metadata resolver in `lib/og/atlas/image.ts` looks up the edition and unprefixed route in `src/data/atlasSocialCardManifest.generated.json`. The verified R2 entries take precedence. They are snapshots. Refresh them through the same publisher and verification steps below using the atlas manifest as the install target and a fresh local-path manifest as input. Do not edit a promoted digest or overwrite an immutable object.

The other pages use `/api/social/v8/<locale>/<route>.jpg`. The renderer uses the public record readers, the site sprite and the approved background layers. It caches JPEGs on the CDN for a day. The reader index copy in `lib/og/atlas/readerPages.json` is a snapshot of headings, descriptions, paragraphs and homepage navigation from the corresponding public `/read/<locale>` pages. Refresh it with the page text when those pages change. Keep search terms out of image URLs. Only known example searches have custom images. Unsupported views use their collection card. Effect Index retains its existing branding.

Run `bun run test -- lib/og/atlas/atlas.test.ts` and check both metadata tags and the returned JPEGs on the staged deployment, including Arabic, Persian, Japanese and a record outside the manifest. To update the MDL receptor paths, edit `scripts/build/receptorLettering.ts` and run `bun scripts/build/generateIconData.ts --refresh-receptors`.

### Artwork credits

Chelsea Morgan's *After images* is used in the replication and viewer cards. The photograph has been cropped, shaded and overlaid with text. Those adaptations are shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). [Original work and attribution](https://dose.wiki/replications/after-images-chelsea-morgan).

The contributors' profile images, report quotations, icons and other site material retain their original rights and credits. [DoseWiki licensing and reuse](https://dose.wiki/docs/license).



The Replications index uses Chelsea Morgan’s [After images](https://dose.wiki/replications/after-images-chelsea-morgan) under the same terms as the viewer. The five effect guides use the following existing works, cropped and shaded for the cards.

- [In the Tree](https://dose.wiki/psychoactive/psychedelic/visual) by Eddie Calz
- [The K-Hole](https://dose.wiki/replications/the-k-hole-josikins) by Josikins
- [700mg of DPH](https://dose.wiki/psychoactive/deliriant) by Stas Constantine
- [Breakthrough](https://dose.wiki/replications/breakthrough-larry-carlson) by Larry Carlson
- [Ayahuasca vision](https://dose.wiki/replications/ayahuasca-vision-paulo-jales) by Paulo Jales

The original artists retain their rights. Site permissions do not establish a separate redistribution license for these mockups. The two psychedelic guide illustrations for cognition and miscellaneous effects are editorial selections from the replication collection. The molecule outlines come from the rounded Josie Icons set. Receptor lettering comes from Mindstate Design Labs.


## Earlier manifest families

Social cards are the Open Graph and Twitter images for substance, page, and entity routes. Builds never render or upload them. Each family has a tracked manifest that maps a route to an immutable R2 URL, and the phases below replace it. Run them in order, one family at a time.

Reading Postgres to generate cards is a routine read. Writing to R2 (canary, full apply) and installing a manifest need human approval, as [data credentials](data-credentials.md) describes.

| Family | Generator | Manifest, publisher input and install target | Rendered images | Source |
| --- | --- | --- | --- | --- |
| Substance | `scripts/build/generateSubstanceSocialCards.ts` | `src/data/substanceSocialCardManifest.generated.json` | `public/images/social/substances/` | Postgres |
| Page | `scripts/build/generatePageSocialCards.ts` | `src/data/pageSocialCardManifest.generated.json` | `public/images/social/pages/` | Working tree and `https://dose.wiki/api/replications/gallery` |
| Entity | `scripts/build/generateEntitySocialCards.ts` | `src/data/entitySocialCardManifest.generated.json` | `public/images/social/entities/` | Postgres and card media over HTTPS |

Each generator writes JPEGs under `public/images/social/` (ignored by Git) and overwrites its manifest with local `/images/social/...` paths. That local-path manifest is the publisher's input. It is not deployable until the install phase writes a candidate over it. With `NEXT_PUBLIC_SITE_FLAVOR=effectindex` every generator exits without rendering.

`bun run generate:social-cards -- <args>` runs all three generators in table order and passes every argument to each. The page generator ignores `--expected-deployment` and `--allow-remote`, and the other two ignore `--only`. The family sections below run one generator at a time.

## Remote Postgres read

The substance and entity generators build their client with `createDataClient` in `scripts/lib/data-client.ts`. Before any query it needs:

- `DATA_BACKEND=postgres`.
- An explicit target in `TARGET_POSTGRES_URL` or `--target=<url>`. Without either, the client falls back to `POSTGRES_POOLED_URL`, then `POSTGRES_DIRECT_URL`.
- `--allow-remote` and `POSTGRES_IMPORT_CONFIRM` set to the bare target hostname (no port or database) when the host is not `localhost`, `127.0.0.1`, or `::1`. The shared guard's refusal says "write" even though these generators only read; no write approval is involved.
- `REPLICATION_MEDIA_BASE_URL` set to an `https://` media origin.
- `--expected-deployment=<host>/<database>` naming the selected target, in `=` form. The generator checks it against the target it connected to.

Set the target explicitly. Bun loads `.env.local` from the working directory for every variable you did not set, so a fallback URL there selects the source without notice, and `--expected-deployment` becomes the only check. Prefer `TARGET_POSTGRES_URL` to `--target`, because it keeps credential values out of argv.

The generators issue only queries. Set `DATA_WRITES_FROZEN=1` for the read, and the client refuses any mutation or action.

Load credentials without printing them, then set the read target. The host, database, and media origin below are reserved examples:

```bash
export DATA_BACKEND=postgres
export TARGET_POSTGRES_URL=<read URL for db.example.test/dosewiki>
export POSTGRES_IMPORT_CONFIRM=db.example.test
export REPLICATION_MEDIA_BASE_URL=https://media.example.test
export DATA_WRITES_FROZEN=1
```

With these values the fingerprint is `db.example.test/dosewiki`. A local rehearsal against `postgres://localhost:5432/dosewiki` needs neither `--allow-remote` nor `POSTGRES_IMPORT_CONFIRM`, and its fingerprint is `localhost/dosewiki`.

## R2 access

R2 phases read `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, `CLOUDFLARE_R2_S3_ENDPOINT`, and `CLOUDFLARE_R2_BUCKET`, and the publisher loads `.env.local` from the working directory. `--rclone-remote=<remote>:<bucket>/<path>` with `--bucket-label=<label>` uses rclone instead. Install needs the same configuration, because it checks the confirmations against it.

`--confirm-target` is the host of `CLOUDFLARE_R2_S3_ENDPOINT`, or the `--rclone-remote` value. `--confirm-bucket` is `CLOUDFLARE_R2_BUCKET`, or the `--bucket-label` value. The commands below write them as `<endpoint host>` and `<bucket>`.

The publisher's gates are `--write`, the four `--confirm-*` flags, the ledgers, and the human approval. The shared storage authorizer (`authorizeStorageWrite` in `scripts/lib/storage-write-authorization.mjs`) checks the write freeze, `--write`, and all four confirmations before any write or install.

The publisher plans URLs on `--delivery-base`, else `SOCIAL_CARD_CDN_BASE`, which it can read from `.env.local`, else its built-in default. The verifier reads only `--delivery-base`. When a plan used a non-default base, pass the same `--delivery-base` to every verifier run for that plan.

## How each phase behaves

1. **Plan.** Without `--preflight-r2`, `--write`, or `--install-candidate` the publisher makes no network request, R2 write, or manifest change. It hashes every local card, carries entries already on the delivery base as published, prints `Plan <digest>`, and writes the candidate manifest with R2 URLs and `promotion.planDigest`. The input and target manifests default to the entity manifest, and the ledgers default to `runs/social-card-r2-promotion/`, so every command below names them. Adding `--preflight-r2` makes a credentialed read that classifies each object as reusable or absent and writes nothing.
2. **Canary.** Repeat the plan arguments, add one or more `--canary-selector` values, and add `--write` with the four confirmations. Only the selected objects are uploaded or confirmed as already present, and no manifest changes. Any confirmation that does not match the current plan and target refuses the run.
3. **Full apply.** Repeat the canary command without any selector and add `--resume`. It refuses unless the same ledger records a completed canary for this exact plan digest. A selector left in the command runs another canary instead.
4. **Verify objects.** The verifier fetches every unique object in the candidate from the delivery base and checks its digest, length, content type, cache policy, inline disposition, and byte-range support.
5. **Install.** Repeat the plan arguments and the confirmations, and add `--install-candidate` with the target, rollback, and verification-ledger paths. It refuses without a completed full apply for this plan in the publisher ledger, complete object verification for this plan in the verification ledger, and a candidate carrying the same plan digest. It also refuses if the rollback file exists, so give each refresh a fresh run directory. It copies the current target to the rollback file, then writes the candidate over the target.

Objects go to digest-named keys under `media/sha256/`. An existing key with different bytes stops the run with `IMMUTABLE COLLISION`.

Because the generator wrote local paths into the target manifest, the rollback file holds that local-path manifest. The previous R2 manifest is the committed version in Git.

## Canary selectors

The publisher turns each manifest leaf into a card. The card's category is the first key under `cards`, and its slug is the remaining keys joined by `/`. A selector `<category>:<slug>` must match one card exactly. A selector that is a digest key, `media/sha256/<2 hex>/<64 hex>.jpg`, selects that object directly. A `--canary=<file>` JSON array takes the same strings, or `{"category": "...", "slug": "..."}` objects.

The substance and page manifests are flat, so each card's category is its key and its slug is empty. The entity manifest nests slugs under `effects`, `replications`, `reports`, and `contributors`.

| Family | Selects one card | Refused as `Unknown canary selector` |
| --- | --- | --- |
| Substance | `ketamine:` | `substances:ketamine` |
| Page | `home:`, or `substances:` for the Substances index card | `pages:home` |
| Entity | `effects:<slug>`, or that card's digest key | `effects:` |

The digest key for a card is the part of its candidate manifest URL after the delivery base.

Pick a canary card whose entry in the input manifest is a local `/images/social/...` path. An entry that already holds an R2 URL is carried as published and has no object to upload, so its selector selects nothing and the canary still completes. Check that the canary prints `Canary complete: 1 objects` or more before you run the full apply.

## Substance cards

Manifest `src/data/substanceSocialCardManifest.generated.json`. Run directory `runs/social-card-r2-promotion/substance/` (ignored by Git).

Generate, with the remote Postgres read variables set:

```bash
bun scripts/build/generateSubstanceSocialCards.ts --allow-remote \
  --expected-deployment=db.example.test/dosewiki
```

Plan. Record the printed plan digest. Add `--preflight-r2` for the optional R2 read.

```bash
bun run publish:social-cards -- \
  --input-manifest=src/data/substanceSocialCardManifest.generated.json \
  --assets-root=public/images/social \
  --candidate-manifest=runs/social-card-r2-promotion/substance/candidate.json \
  --ledger=runs/social-card-r2-promotion/substance/publisher.jsonl
```

Canary:

```bash
bun run publish:social-cards -- \
  --input-manifest=src/data/substanceSocialCardManifest.generated.json \
  --assets-root=public/images/social \
  --candidate-manifest=runs/social-card-r2-promotion/substance/candidate.json \
  --ledger=runs/social-card-r2-promotion/substance/publisher.jsonl \
  --canary-selector=ketamine: \
  --write --confirm-write=publish-social-cards --confirm-plan=<plan digest> \
  --confirm-target=<endpoint host> --confirm-bucket=<bucket>
```

Full apply:

```bash
bun run publish:social-cards -- \
  --input-manifest=src/data/substanceSocialCardManifest.generated.json \
  --assets-root=public/images/social \
  --candidate-manifest=runs/social-card-r2-promotion/substance/candidate.json \
  --ledger=runs/social-card-r2-promotion/substance/publisher.jsonl \
  --resume \
  --write --confirm-write=publish-social-cards --confirm-plan=<plan digest> \
  --confirm-target=<endpoint host> --confirm-bucket=<bucket>
```

Verify objects:

```bash
bun run verify:social-cards -- \
  --manifest=runs/social-card-r2-promotion/substance/candidate.json \
  --ledger=runs/social-card-r2-promotion/substance/verification.jsonl \
  --objects-only
```

Install:

```bash
bun run publish:social-cards -- \
  --input-manifest=src/data/substanceSocialCardManifest.generated.json \
  --assets-root=public/images/social \
  --candidate-manifest=runs/social-card-r2-promotion/substance/candidate.json \
  --ledger=runs/social-card-r2-promotion/substance/publisher.jsonl \
  --install-candidate \
  --target-manifest=src/data/substanceSocialCardManifest.generated.json \
  --rollback-manifest=runs/social-card-r2-promotion/substance/rollback.json \
  --verification-ledger=runs/social-card-r2-promotion/substance/verification.jsonl \
  --write --confirm-write=publish-social-cards --confirm-plan=<plan digest> \
  --confirm-target=<endpoint host> --confirm-bucket=<bucket>
```

## Page cards

Manifest `src/data/pageSocialCardManifest.generated.json`. Run directory `runs/social-card-r2-promotion/page/`.

Generate. The page generator reads no Postgres. It reads the working tree, and fetches live counts from `https://dose.wiki/api/replications/gallery` when it renders the `replications` card. `--only=<key>` renders one card and keeps the other manifest entries. The keys are `home`, `substances`, `effects`, `replications`, `chemical-classes`, `about`, `china`, and `languages`.

```bash
bun scripts/build/generatePageSocialCards.ts --only=home
```

Plan:

```bash
bun run publish:social-cards -- \
  --input-manifest=src/data/pageSocialCardManifest.generated.json \
  --assets-root=public/images/social \
  --candidate-manifest=runs/social-card-r2-promotion/page/candidate.json \
  --ledger=runs/social-card-r2-promotion/page/publisher.jsonl
```

Canary:

```bash
bun run publish:social-cards -- \
  --input-manifest=src/data/pageSocialCardManifest.generated.json \
  --assets-root=public/images/social \
  --candidate-manifest=runs/social-card-r2-promotion/page/candidate.json \
  --ledger=runs/social-card-r2-promotion/page/publisher.jsonl \
  --canary-selector=home: \
  --write --confirm-write=publish-social-cards --confirm-plan=<plan digest> \
  --confirm-target=<endpoint host> --confirm-bucket=<bucket>
```

Full apply:

```bash
bun run publish:social-cards -- \
  --input-manifest=src/data/pageSocialCardManifest.generated.json \
  --assets-root=public/images/social \
  --candidate-manifest=runs/social-card-r2-promotion/page/candidate.json \
  --ledger=runs/social-card-r2-promotion/page/publisher.jsonl \
  --resume \
  --write --confirm-write=publish-social-cards --confirm-plan=<plan digest> \
  --confirm-target=<endpoint host> --confirm-bucket=<bucket>
```

Verify objects:

```bash
bun run verify:social-cards -- \
  --manifest=runs/social-card-r2-promotion/page/candidate.json \
  --ledger=runs/social-card-r2-promotion/page/verification.jsonl \
  --objects-only
```

Install:

```bash
bun run publish:social-cards -- \
  --input-manifest=src/data/pageSocialCardManifest.generated.json \
  --assets-root=public/images/social \
  --candidate-manifest=runs/social-card-r2-promotion/page/candidate.json \
  --ledger=runs/social-card-r2-promotion/page/publisher.jsonl \
  --install-candidate \
  --target-manifest=src/data/pageSocialCardManifest.generated.json \
  --rollback-manifest=runs/social-card-r2-promotion/page/rollback.json \
  --verification-ledger=runs/social-card-r2-promotion/page/verification.jsonl \
  --write --confirm-write=publish-social-cards --confirm-plan=<plan digest> \
  --confirm-target=<endpoint host> --confirm-bucket=<bucket>
```

## Entity cards

Manifest `src/data/entitySocialCardManifest.generated.json`. Run directory `runs/social-card-r2-promotion/entity/`.

Generate, with the remote Postgres read variables set. The generator also downloads card media over HTTPS. It renders replication cards only with `GENERATE_REPLICATION_SOCIAL_CARDS=1`, and otherwise keeps the existing replication entries whose slugs are still eligible. `ENTITY_SOCIAL_CARD_OUTPUT_ROOT` and `ENTITY_SOCIAL_CARD_MANIFEST_PATH` redirect its output. The output root holds the `entities/` level itself, so with `ENTITY_SOCIAL_CARD_OUTPUT_ROOT=<run>/social/entities` pass `--assets-root=<run>/social`, its parent, because the publisher appends the `entities/...` part of each manifest URL. Pass the redirected manifest path as `--input-manifest` and `--target-manifest` below.

```bash
bun scripts/build/generateEntitySocialCards.ts --allow-remote \
  --expected-deployment=db.example.test/dosewiki
```

Plan:

```bash
bun run publish:social-cards -- \
  --input-manifest=src/data/entitySocialCardManifest.generated.json \
  --assets-root=public/images/social \
  --candidate-manifest=runs/social-card-r2-promotion/entity/candidate.json \
  --ledger=runs/social-card-r2-promotion/entity/publisher.jsonl
```

Canary. Name a newly rendered card as `<kind>:<slug>`, or pass its digest key as `--canary-selector=media/sha256/<2 hex>/<64 hex>.jpg`.

```bash
bun run publish:social-cards -- \
  --input-manifest=src/data/entitySocialCardManifest.generated.json \
  --assets-root=public/images/social \
  --candidate-manifest=runs/social-card-r2-promotion/entity/candidate.json \
  --ledger=runs/social-card-r2-promotion/entity/publisher.jsonl \
  --canary-selector=effects:<slug> \
  --write --confirm-write=publish-social-cards --confirm-plan=<plan digest> \
  --confirm-target=<endpoint host> --confirm-bucket=<bucket>
```

Full apply:

```bash
bun run publish:social-cards -- \
  --input-manifest=src/data/entitySocialCardManifest.generated.json \
  --assets-root=public/images/social \
  --candidate-manifest=runs/social-card-r2-promotion/entity/candidate.json \
  --ledger=runs/social-card-r2-promotion/entity/publisher.jsonl \
  --resume \
  --write --confirm-write=publish-social-cards --confirm-plan=<plan digest> \
  --confirm-target=<endpoint host> --confirm-bucket=<bucket>
```

Verify objects:

```bash
bun run verify:social-cards -- \
  --manifest=runs/social-card-r2-promotion/entity/candidate.json \
  --ledger=runs/social-card-r2-promotion/entity/verification.jsonl \
  --objects-only
```

Install:

```bash
bun run publish:social-cards -- \
  --input-manifest=src/data/entitySocialCardManifest.generated.json \
  --assets-root=public/images/social \
  --candidate-manifest=runs/social-card-r2-promotion/entity/candidate.json \
  --ledger=runs/social-card-r2-promotion/entity/publisher.jsonl \
  --install-candidate \
  --target-manifest=src/data/entitySocialCardManifest.generated.json \
  --rollback-manifest=runs/social-card-r2-promotion/entity/rollback.json \
  --verification-ledger=runs/social-card-r2-promotion/entity/verification.jsonl \
  --write --confirm-write=publish-social-cards --confirm-plan=<plan digest> \
  --confirm-target=<endpoint host> --confirm-bucket=<bucket>
```

## Deploy and verify served tags

Commit the installed manifest and deploy through [deployment](deployment.md). Then run the verifier on the installed manifest without `--objects-only`. For the entity family:

```bash
bun run verify:social-cards -- \
  --manifest=src/data/entitySocialCardManifest.generated.json \
  --ledger=runs/social-card-r2-promotion/entity/verification.jsonl \
  --run-id=<deployment identities>
```

It rechecks every object. For each manifest entry whose top-level key is `replications` or `contributors`, it also checks the page's canonical URL, `og:image`, and `twitter:image` on `https://dose.wiki` and `https://effectindex.com`. `--host` replaces those hosts. The substance manifest has no such entries, so its run checks objects only. The page manifest is flat: its `replications` key is the gallery card, not a replication, so the verifier checks page objects only and no page route.

Check page tags by hand on the dose.wiki hosts. On `https://dose.wiki`, open `/` for `home` and `/<key>` for `substances`, `effects`, `replications`, `chemical-classes`, `about`, and `china` (no route uses the `languages` card yet), and confirm `og:image` and `twitter:image` name the manifest's URL for that key. Repeat for `home`, `substances`, `effects`, `replications`, `chemical-classes`, and `about` on `https://ru.dose.wiki` and `https://zh.dose.wiki`, which serve the same cards; `china` exists only on `https://dose.wiki`. Group routes under substances and effects reuse those two cards and need no separate check. Effect Index never serves page-manifest cards (`pageSocialCardUrl` returns null there) and shows its fallback image instead, which is correct.

If the verifier or a manual page check fails, restore the previously committed manifest and redeploy.
