<a id="replication-media-delivery--transcode-archive-and-repoint"></a>
# Replication Media Delivery: Transcode, Archive, and Repoint

This runbook covers the current R2 media origin, urgent withdrawal, how a URL
reaches the browser, schema limits and preview renditions. The 2026-08 rescue
of 247 replication masters from the retired hosted storage is complete; its
procedure is in Git history. The stored `url` strings still name the old hosts
on 172 rows, which kept a rollback path open (see
[open decisions](#open-decisions-for-the-owner)).

## Current media origin: Cloudflare R2

The media migration completed on 2026-08-30. Since the database cutover,
metadata lives in PlanetScale Postgres and media bytes remain backed by the
existing Cloudflare R2 archive. The dual-read seam is live in code:

- Schema: five optional keys: `r2_key`, `thumbnail_r2_key`, `preview_r2_key`,
  `motion_r2_key`, `motion_poster_r2_key`
  (`server/lib/effectMediaSchemaValidators.ts`). Storage IDs, `url`, and
  `thumbnail_url` stay populated as the rollback source.
- Resolution: `resolveReplicationUrls` prefers a valid content-addressed key
  (`media/sha256/<first-two-hex>/<sha256>.<ext>`) joined to the application
  `REPLICATION_MEDIA_BASE_URL`; retained storage identities resolve through
  Postgres `storageObjects`, followed by permitted direct URLs. The media base
  is required at runtime; do not unset it as a recovery shortcut.
- Writes: `replications.updateR2Keys`, compare-and-swap per variant: every
  key travels with the storage ID it was derived from and the batch fails if
  the row was repointed since the plan.
- Tooling: `scripts/replications/backfill-r2-keys.mjs` attaches keys from a
  reviewed SHA-256 reconciliation ledger (dry-run default, canary via
  `--slugs`, existing production-write gates). The ledger is not in this
  repository. Pass its path with `--ledger <ledger.json>`. Its producer was
  retired with the hosted storage and removed from the tree, so a rerun needs
  the owner's retained copy.

When it was built, the ledger reconciled 2,804 populated replication media
fields with zero missing, ambiguous, or error results. Its R2 copy verification covers
1,194 distinct objects copied from the retired hosted storage, including
byte-range delivery. The larger unified archive remains independently verified
at 10,150 objects and 215,107,472,061 bytes. Storage identities and direct URLs
remain populated as rollback sources; deleting those objects was not part of
this migration.

`scripts/replications/repoint-renditions.mjs` now uploads to R2 and writes
`r2_key` and `thumbnail_r2_key` (`fieldThatWins()` returns `r2_key`) through
`replications.updateMediaRenditions`. That handler refuses the write when the
row's media identity changed since the reviewed plan.

Urgent URL withdrawal is separate from gallery hiding and ordinary outage
rollback. Follow [Urgent media withdrawal](#urgent-media-withdrawal) below.
Originals and rollback locators remain intact; mandatory runtime media
configuration and current canonical suppression survive application rollback.

Responsive managed raster images use `AppImage` to request the media Worker
directly with `?width=<allowed-width>`. The Worker checks the original object's
withdrawal marker before serving a private WebP rendition from
`_renditions/v1/<original-key>/<width>.webp`. The bucket remains private.
Successful responses tell browsers to keep the file for a year, because keys are
content hashes. Errors use no-store, and CDN caching stays off for everything. A missing rendition is a 404, never a redirect to an unguarded source.

The earlier Next image optimizer design failed the 2026-09-14 real Vercel canary:
its warmed cache bypassed middleware after the Worker returned 410. Managed and
legacy R2 hosts are therefore excluded from Next's optimizer. The native
application optimizes local images only; managed images use the Worker.

New avatar and Studio publication receipts now prepare and verify all responsive
renditions before allowing a database reference to be saved. Preparation streams
the verified original to a private temporary file, uses the same encoder as the
operator command, writes create-only private variants, and checks remote size,
MIME, and digest metadata. Freeze and withdrawal checks remain authoritative;
failure issues no publication receipt. Temporary files are removed on success
and failure. Release evidence for this contract is retained outside the
repository; a canary receipt proves only the deployment it was taken from.

For bulk preparation of existing managed raster keys, use
`bun run replications:prepare-image-renditions --keys <keys.json> --out <directory>`.
The input contains a `keys` array of canonical original keys. Preparation only
reads the public Worker and writes local files, verifies source digests, records
missing or withdrawn sources explicitly, and writes a pinned `plan.json`.
Unavailable originals retain their 404 or 410 status rather than receiving a
substitute image. Upload requires the explicit
`--write --confirm-write=upload-r2-image-renditions --confirm-plan=<printed-sha256>
--confirm-target=<CLOUDFLARE_R2_S3_ENDPOINT host> --confirm-bucket=replications`
flags with the same `--out`. The shared storage authorizer
(`scripts/lib/storage-write-authorization.mjs`) checks the write freeze and all
four confirmations before any request. The uploader then checks the exact
account/bucket, source markers, local hashes, create-only destinations, and
remote size/digest metadata, and rechecks the freeze before every PUT. It never
edits article content or originals. Retain the plan and upload receipts. Verify the public variant URLs
before publishing references to new images.

Animated WebP inputs retain their animation: preparation reads all frames,
and resizing preserves frame delays and loop count without upscaling. Do not
flatten an animated source to bypass a preparation failure.

Previously issued optimizer URLs require provider containment as well as this
source change. The previously installed gate on the three Vercel projects
(`dosewiki-public`, `dosewiki-admin`, and `effectindex`) was
`WITHDRAWAL-REPAIR-1 optimizer source gate`:
deny `/_next/image` requests unless the `url` query value starts with `/` or
the retired hosted-storage origin prefix. That historical provider rule allowed
local and hosted-storage sources while blocking managed R2 optimizer inputs.
Native source configuration permits local images only. Source cleanup does
not change the provider rule: reconcile it under explicit provider approval
and verify containment, without reopening any managed-media optimizer path.

Vercel's hard source-image deletion forces foreground revalidation but accepts
only eight exact source URLs per call. Ordinary invalidation can serve stale
bytes; neither enumerating known URLs nor invalidation replaces the edge gate.
Keep historical generated deployment URLs protected. Verify old exact optimizer
URLs, source-query variants, conditional requests, local-image behavior, and
direct Worker delivery after release. Editor local-image checks must preserve
the existing unauthenticated sign-in redirect rather than require HTTP 200.
No server-side mechanism can retract already downloaded or displayed bytes.
### Incident inventory and recovery locators

Inventory replication variants, contributor avatars, literal article-body media
and generated social cards, including cropped/composite objects. The dated
reconciliation ledgers, kept outside the repository, retain original evidence
locators, not a current exhaustive inventory.

For each incident, preserve a non-public manifest with asset kind, referencing
record IDs, all variant keys/URLs and serving origins, byte size, content type,
hash where available, prior reference fields, and an actually reachable
recovery locator. Record unknown values explicitly and leave that asset's
delivery/rollback check incomplete. An R2-only row may recover from the retained
R2 object or verified local archive; do not claim that unsetting
`REPLICATION_MEDIA_BASE_URL` will restore a URL that never had a native fallback.
The resolver checks syntax and configuration, not HTTP reachability. A valid
but inaccessible R2 URL is a failed delivery check, not a runtime fallback.

## Urgent media withdrawal

Ordinary gallery exclusion, duplicate suppression and removing an article
reference do not revoke an immutable media URL. Urgent removal uses the
existing delivery Worker, independently of application publication state.

### Delivery contract

`scripts/replications/r2-delivery-worker.js` checks
`BUCKET.head("_withdrawals/" + mediaKey)` for each canonical public media
request before reading the media object. Any marker, including an empty one,
returns an empty `410` with browser and CDN `no-store`. A failed marker lookup
returns empty `503` with `no-store`, never media bytes or a conditional `304`.
GET, HEAD, ranges and conditional requests all pass through this check; query
strings do not change the suppression identity. The private marker namespace
is not accepted by the public route. No public mutation endpoint exists.

Responsive raster requests use `?width=<allowed-width>` and private
`_renditions/v1/<original-key>/<width>.webp` objects, governed by the original's
marker. Requests without a width selector retain original delivery, including
existing integrity-check query strings. Rendition selectors are bounded and
canonical; missing renditions return 404 without a fallback or redirect.
Successful responses are browser-cacheable and CDN no-store, so every network
request still reaches the marker check. A withdrawal stops all new downloads at
once. A browser that already downloaded the file can keep showing its copy until
its cache drops it. Prepare and verify new renditions
before publishing image references, following this document.

Markers use the already-bound private `replications` bucket. They are not
copied into application manifests, cached in Worker memory, or read from
Postgres. This adds one R2 HEAD per valid network request; it does not add a
database read. R2's [strong consistency](https://developers.cloudflare.com/r2/reference/consistency/)
applies to direct Worker-binding reads, unlike a cached custom-domain response.
The media bytes and all originals remain unchanged.

### Provider prerequisites before claiming coverage

1. Deploy the updated existing `dosewiki-media` Worker. The checked-in social
   manifests name `https://dosewiki-media.gremblinzuwu.workers.dev`; confirm the
   actual deployed `REPLICATION_MEDIA_BASE_URL` and every alias rather than
   assuming those manifests enumerate all hosts. Retain the existing `BUCKET`
   binding to private bucket `replications`. No new KV, Durable Object,
   database, public write endpoint or permission grant is required.
2. Confirm an approved operator can write and read an exact marker
   key through the bucket dashboard or existing bucket-scoped S3 credential.
   Do not put that credential in Vercel public builds or browser code. Writing
   an actual withdrawal marker needs its own approval.
3. Inventory every managed media hostname and any CDN in front of it. Direct
   public R2 bucket domains, `r2.dev`, old Workers without this check and
   retired hosted-storage URLs bypass this control. If any such URL is in the approved
   withdrawal scope, record incomplete containment until the operator supplies
   an approved non-destructive block on that exact surface. Changing bucket
   permissions or account security settings requires separate approval.
4. Identify the zone IDs, cache-key rules and approved purge
   capability for managed cached URLs. This Worker does not use the Cache API;
   do not invent a cache to purge or claim absence of upstream caches from
   source inspection. Record a provider-confirmed no-cache disposition where
   applicable. Follow Cloudflare's [single-file purge limitations](https://developers.cloudflare.com/cache/how-to/purge-cache/purge-by-single-file/):
   query/header/custom-key variants may require a different explicitly approved
   purge scope. One successful bare-URL purge is not proof all variants cleared.

### Incident procedure

1. Preserve the exact incident manifest described above, including all five
   rendition roles, avatars, article-body references, social composites,
   aliases, native/direct fallbacks, incident identity, approval and expected
   deadline. Inspect shared hashes: a marker withdraws those bytes for every
   record using that object, not just the selected gallery item.
2. After explicit approval of the exact bucket, keys and withdrawal scope,
   upload a small incident record to `_withdrawals/<complete-media-key>` for
   each affected managed object. Read back every marker through the storage
   API. Record each acknowledged write time; partial writes are incomplete
   removal. Keep prior marker contents if already present. Never overwrite or
   delete the media object. Do not synchronize this control prefix away during
   archive maintenance.
3. Publish the canonical correction/removal through the normal editorial
   workflow and cross-project publication seam. This must cover HTML, RSC,
   metadata, APIs, exports, search, lists and embed collections on both public
   flavors. Markers enforce media delivery while that separate work completes.
   Record the canonical commit time independently from marker acknowledgment.
4. After marker acknowledgment, perform only the explicitly approved managed
   CDN purges for every affected URL/cache-key variant. Preserve provider
   receipts. A failed receiver, purge or marker write leaves the incident
   incomplete; do not extend its deadline silently. Keep installed markers
   while retrying. If another managed surface still serves content, use its
   separately approved provider-side URL block; do not claim full containment
   from the R2 `410` alone.
5. Verify fresh network GET, HEAD, range and conditional requests to every
   managed media URL and alias, including the exact previously cached URL
   without a cache-busting query. Each withdrawn asset must return `410` and
   no bytes; `503` means safe failure but not healthy verified withdrawal.
   Record request time, status, cache headers, elapsed time from canonical
   commit and marker acknowledgment, and provider request IDs where supplied.
   Probe both public publication targets separately. Invalidation acceptance
   and stale-while-revalidate eligibility are not removal evidence.
6. Keep markers across application rollback, delayed publication messages,
   regenerated manifests and R2 media reuploads. Do not roll the Worker back
   to a version without this check. Do not disable R2-first resolution while
   any withdrawn object could reappear through its unblocked native fallback.
   An application rollback must preserve the current canonical suppression.
   Restoration is a separate explicit approval: archive the incident record,
   remove only the approved marker, restore approved references and verify
   the same retained bytes and URL. No original or destination deletion is
   part of restoration.

Already downloaded bytes, browser immutable caches, an open tab's buffered
playback and third-party copies cannot be recalled. Requests that passed the
check before the marker commit may finish. The guarantee concerns subsequent
network requests through inventoried managed surfaces, after required cache
purges. Rehearse marker installation, receiver/lookup failure and restoration
on synthetic assets only with the necessary provider-write approval. This
change supplies the delivery guard and procedure; it does not claim a live
withdrawal rehearsal, purge, provider deployment or measured removal deadline.

Measure replication delivery against the approved Postgres reader; historical
audit exports generated against retired hosts do not describe current
production.

## How a video URL reaches the browser

Video URLs are produced by the canonical resolver and passed to the browser
unchanged. They do not use an image optimizer, proxy route or custom loader.
Responsive still-image delivery is described above.

| Step | Location |
| --- | --- |
| URL produced | `resolveReplicationUrls` in `server/lib/replicationUrls.ts` |
| Query entry points | `server/replications.ts`; handlers in `server/lib/replicationReads.ts` |
| Transport | `queryData` in `lib/data/serverClient.ts` |
| Adapter | `lib/data/publicData.reads.ts` |
| Cache | `lib/data/publicData.effects.ts`; the 900 s window is in `lib/data/publicData.cache.ts` and the tags in `lib/data/publicData.cacheTags.ts` |
| Route loader | `loadReplicationRoute` in `lib/next/routeLoaders.replications.ts` |
| Page | `src/app/replications/[slug]/page.tsx` (`revalidate = 3600`, `dynamicParams = true`, `generateStaticParams` returns `[]`) |
| Element | `src/features/effects/pages/ReplicationDetailPage.tsx` |

Two more `<video>` elements consume the same shape:
`src/features/effects/gallery/GalleryMediaTile.tsx` and
`src/features/effect-index/home/FeaturedReplicationsPanel.tsx`. Both are
client components fed by a server read; no client `useQuery` reads replications.

### Immersive viewer playback

The expanded Replication Viewer uses the resolved full-length `url` from its
first frame. It does not replace a playing 10-second tile preview with another
source. Tile previews remain gallery assets, not a viewer quality tier. GIFs
use `motion_url` when their companion motion poster exists.

Five persistent player slots cover the active work and the four navigation
directions. Parked videos use `preload="none"`. Only one likely next work is
prepared after the active clip has a healthy runway and measured spare bandwidth,
or its entire remaining duration is buffered. A gesture prioritizes the approached
neighbor; its decoder stops after its first frame or one second. Committing either
axis retains that player's source and playback position. Native preload hints are
advisory, not download limits: health changes stop further speculation without
clearing sources or forcibly aborting existing requests.

Startup waits for about 1.75 seconds of contiguous buffered media at the playhead,
adapting within 1.5 to 2.5 seconds from observed buffer growth and stalls. Recovery
uses a larger 3 to 4 second runway. Targets clamp to the remaining finite duration,
and already-buffered works start without an artificial delay. `canplay` alone
cannot release the gate. After five seconds, a sustained wait automatically starts
native playback, allowing browsers that suspended preload to continue fetching.
That attempt stays active until a frame arrives instead of being paused again by
initial `waiting` events. Explicit pause cancels deferred playback, and seeking
or changing works invalidates stale callbacks. Short native loops remain uninterrupted.

The poster stays above undecoded video until a presented frame is available.
Startup loading uses the canonical turning SVG mark over its own darkening scrim
and no accent glow; rebuffering keeps the last decoded frame and uses a smaller
mark. Below the mark a single `Loading` label carries an ellipsis that breathes
one, two, three, two dots, and it leans with the stage media the way the transport
iconography does. The indicator offers no action: a stalled startup releases
itself after five seconds.
The indicator waits 250 ms before appearing and fades out after presentation. Its
animations use only transform and opacity. Hidden tabs suspend playback and loading
animation; returning restores only prior playback intent. Reduced motion makes the
indicator stationary and, like data saving, disables automatic playback and neighbor
warming.

Buffering cannot make a source sustainable on a connection slower than its bitrate.
These controls do not transcode media, replace a playing source, or introduce an
adaptive-streaming quality tier.

Each pane resolves its own orientation before activation. The media stage
occupies the full viewport with header, transport and numbered thumbnails
overlaid. Tapping the artwork toggles all chrome without changing stage size,
playback or sound, and the hidden preference survives navigation. Left/right
walk works; up/down walk groups and remember the last work in each group.

Playback stays inline (`playsInline`) on iPhone. Optional fullscreen targets
the dialog container, never the native video player.

Playback icon artwork follows the video's rotation inside fixed 44px touch targets.
Labels, timestamps, seek and volume controls, and navigation arrows remain upright.
Work changes mount icons at their incoming angle; user rotation uses a short
transform transition, disabled for reduced motion.

### The resolver is the integration surface

The current resolver is R2-first and falls back safely:

```ts
url = fromR2(rep.r2_key);
if (!url && !isPlaceholderStorageId(rep.storage_id)) {
  try {
    url = await ctx.storage.getUrl(rep.storage_id);
  } catch {
    // Invalid or missing storage IDs fall through to the direct URL.
  }
}
if (!url && rep.url) url = rep.url;
```

In the resolver, a valid content-addressed R2 key
wins when `REPLICATION_MEDIA_BASE_URL` is configured, followed by the old
`storage_id` through native identity rows, then the stored `url`. Runtime
startup requires the media base.

### Consequences

- **A null URL deletes the page.** `loadReplicationRoute` returns `not-found`
  when `replication.url` is falsy, and `lib/next/publicRoutePlan.ts` omits rows
  without a resolved URL from the sitemap. Detail pages render on request, so
  a row that stops resolving 404s on its next render. The blast radius of a
  bad repoint is page removal, not a broken video.
- **Resolved URLs are cached twice**: 900 s in
  `lib/data/publicData.effects.ts`, then ISR HTML at 3600 s.
  `revalidateTag("data-public:replications")` forces a refresh. Public
  freshness needs the evidence in
  [deployment](deployment.md#build-and-release-sequence): elapsed time or an
  editor-host response is not proof.
- **CSP already permits any HTTPS media host**
  (`lib/next/cspObservationPolicy.ts`). No CSP change is needed.
- **`next/image` is not in the path.** `src/components/common/AppImage.tsx`
  treats only local paths as optimizable, so remote posters render through a
  plain `<img>`. The absent `images.remotePatterns` has never broken them.

## Current schema limits

`server/lib/effectMediaSchemaValidators.ts` defines the replication
document registered by `server/schema.ts`. It has `width`, `height`,
`duration`, `file_size`, and a `format` extension string, but no MIME type,
bitrate, codec, rendition list, or master reference. A migration that records a
transcoded rendition and its archived master needs new fields; both scripts'
manifests already carry that information.

## Preview renditions for gallery hover playback

Added 2026-08-15 for the /replications gallery redesign: video tiles play a
muted low-res preview instead of pulling the full rendition on hover.
(Originally the preview autoplayed while in view under a shared slot budget;
since 2026-08-25 playback is hover-gated on a fine pointer, and touch or
reduced-motion readers get fully static tiles.)

- **Field**: `preview_r2_key`, with the legacy `preview_storage_id` beside it
  in `server/lib/effectMediaSchemaValidators.ts`. It applies to video rows
  only. A row without either falls back to hover-playing the full `url`.
- **Resolver**: `server/lib/replicationUrls.ts` resolves `preview_r2_key`
  first, then `preview_storage_id` through `ctx.storage.getUrl`, with no
  string-field fallback. `server/lib/replicationReads.ts` threads it through
  the public reads. `src/types/replications.ts` types `preview_url`, and
  `lib/public-api/v1.ts` projects it into the public API.
- **Write path**: `api.replications.updateMediaRenditions`, the same
  identity-checked writer as the repoint script. It sets only
  `preview_r2_key` and leaves `storage_id`, `url`, and thumbnail fields
  unchanged.
- **Script**: `scripts/replications/generate-preview-renditions.mjs`. Dry-run
  is the default. Writes require
  `--write --confirm-write=generate-preview-renditions
  --expected-deployment=<host>/<database>
  --target=postgresql://<host>/<database>`. Per row it downloads the
  production rendition to scratch, encodes and uploads the preview to R2,
  writes `preview_r2_key`, flushes a ledger entry, then re-reads the row with
  `getResolvedById`. It stops unless the key persisted, `preview_url`
  resolves inside the configured R2 media namespace, and `url`/`thumbnail_url`
  are unchanged.
- **Encode spec** (the gallery tile is written against exactly this): first 10s
  max · long edge 480px, never upscaled · H.264 High, yuv420p · CRF 30, preset
  veryfast · fps capped at 30 · no audio (`-an`) · `-movflags +faststart`.

## Open decisions for the owner

1. **How long to leave the orphan deployments alive.** They are the only rollback
   for the 172 rows whose stored `url` still names them.
2. **Whether to null the legacy `url` values** in a later cleanup pass, and when.
3. **`shadow-people-figure-in-a-doorway` has the wrong thumbnail.** Its
   `thumbnail_storage_id` now points at a production copy of
   `b877b211-…`, which is the *`shadow-people-figures-by-a-wall` picture*, not
   its own. The rescue preserved existing behaviour exactly and moved it to a
   host we control; it did not invent a correction, because which thumbnail that
   row should have is a content decision. Likely fixes: clear it so the resolver
   falls through to the row's own image, or point it at the row's own object.
