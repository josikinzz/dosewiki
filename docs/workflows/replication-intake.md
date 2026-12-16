# Reddit replication intake

This is the procedure for Reddit replication discoveries after the original
2026-08-30 campaign. That campaign's evidence lives in its private campaign
archive.

## Fixed boundaries

- PlanetScale Postgres (see [data credentials](../operations/data-credentials.md)) is the
  source of truth for metadata. R2 stores immutable media bytes under
  content-addressed keys.
- Preserve existing storage identities and direct URLs as rollback sources.
- SSD originals and archive blobs are immutable. Never rename, move, overwrite,
  transcode in place, or delete them.
- Keep the Reddit submitter, creator evidence, public profile and rights evidence
  as separate structured facts. A named poster is not automatically the
  rightsholder.
- Rights default to `unknown`. Public availability, attribution, or a working
  URL is not publication permission; never promote uncertainty to a permission,
  license, ownership, or public-domain claim. Each campaign needs its own
  approved rights and publication policy before it publishes.
- Preserve the best-known creator, rightsholder, source, and attribution; label
  unresolved ownership `unknown`. Route correction, reattribution, and removal
  requests to `contact@dose.wiki`.
- Static Reddit-scrape images whose longest edge is 400 px or smaller remain on
  the publication hold. GIFs, videos, and the original collection are outside
  that specific hold.
- Dry runs, plans, local derivatives and successful mutations do not prove
  public completion; the rendered public sites do.

Before intake, read the
[classification field guide](replication-classification-guide.html) and the
campaign's privately retained rights and publication policy. If a required
private input is unavailable, stop rather than reconstructing evidence from a
public summary.

## Pipeline

Each campaign has one ID and one input cutoff. Work from pinned, hashed
artifacts so every step can be reviewed and resumed; a changed input starts a
new freeze rather than a patch.

- **Freeze the input.** Build the schema-v2 campaign manifest from the archive,
  reviewed tags, thumbnail hold, R2 inventory and application commit. Verify
  file digests, record the Postgres target, and take a bounded pre-write
  snapshot.
- **Review media, identity and rights.** Keep one canonical row per media
  SHA-256 with its review trail. Record creator credit separately from the
  submitter (`Unknown Artist` is a valid outcome; never infer identity from
  style), use only reviewed contributor profiles and avatars, and record rights
  evidence, credit line, publication basis and the correction contact without
  claiming clearance.
- **Validate metadata.** Stable title and slug, one owning effect, every
  depicted effect checked against the live effect table, viewing mode, content
  family, provenance, dates and measured media facts. Keep `created_at` apart
  from the work's researched date.
- **Generate derivatives.** Use the SHA-keyed generator in the Media Review
  workspace. Never upscale or modify a source. Decode every image, check GIF and
  poster pairs, and probe and seek every video.
- **Upload to R2.** Upload only files in the derivative manifest, under
  `media/sha256/<first-two>/<sha256>.<ext>`, with resumable copies and never
  `sync` or delete flags. Verify presence, length, content type, headers, range
  requests and the downloaded SHA-256. Generate responsive raster renditions
  with `bun run replications:prepare-image-renditions`, following
  [replication media delivery](../operations/replication-media-delivery.md).
- **Plan, then write.** The import plan emits explicit `create`, `existing`,
  `exclude`, `hold`, `conflict` and `blocked` actions and binds its digest to
  the target fingerprint and expected counts. Keep a resumable ledger of prior
  and new values per row. The dry run must show zero collisions, missing media,
  held items or stale snapshots. Write through the guarded R2-native insert
  path with approval, as [data credentials](../operations/data-credentials.md)
  describes: a small canary covering each media type first, then bounded
  batches with compare-and-set expectations, reconciling each batch before the
  next. Stop on any drift.
- **Verify the public sites.** After the canary and each publication milestone,
  rebuild Dose Wiki and Effect Index and check record, artist and effect pages,
  the public API, sitemap, search, media playback and layouts. Served HTML must
  carry the expected R2 URLs and no held or excluded SHA.
- **Close out.** Keep the plan, ledger, snapshots, evidence, verification and
  batch reports together in the private campaign directory.

Later discoveries get a new campaign ID and cutoff from the bounded Reddit
recent-tail workflow, a recomputed thumbnail hold, and deduplication by SHA-256
against the archive and live corpus. Never append rows to a completed campaign.

## Rollback

Stop new batches first. Use the ledger and a separately reviewed exact rollback
plan for prior Postgres values or newly created metadata rows, preserving later
edits through expected-value checks. For application failure follow
[deployment recovery](../operations/deployment.md#data-publication-and-recovery); for media
incidents follow [current media delivery](../operations/replication-media-delivery.md#urgent-media-withdrawal).
Keep the required media base, delivery guard and withdrawal markers. Never
enable an unblocked fallback or assume an R2-only row has a native recovery URL.

Rollback never deletes R2 objects, legacy storage objects, archive blobs,
originals, profiles, or review evidence. Deleting stored media is a separate
project that needs explicit approval, its own inventory and a recovery window.

## Single uploads in the Replication Studio

A file dropped on `/dev/replications` is not a campaign. The Incoming tray asks
for title, artist, primary effect, rights status, source and credit, and warns
before upload when the library already holds the same SHA-256 or an image is
under 800 pixels on its short edge. Uploading inserts the row with
`publication_state: "unpublished"`, which every public read excludes. The row
publishes from the tray's Publish step, the inspector, or bulk edit, and only
once its rights status is known and its source is an HTTP(S) address; the
editorial route refuses the rest. Rights that need license or permission details
are still recorded with the rights metadata scripts.

## Verification commands

Run the tests for the files you changed, plus:

```sh
bun run postgres:check-env-isolation
bun run provenance:check
```

Save commands, versions, exit codes, exact artifact hashes,
and live verification results in the campaign directory.
