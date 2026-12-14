# Locale mirrors (zh.dose.wiki and ru.dose.wiki)

Machine-translated mirrors of dose.wiki for readers who share the
language. A translated page is open to search engines once it is served in the
mirror's language, reviewed by a person or not (see [Search indexing and agent access](#search-indexing-and-agent-access)). One subdomain per locale. The route registry includes Simplified
Chinese and Russian. A new mirror needs its catalog, compact publication index,
production build, and verified domain binding before it can serve readers.

The translator review UI and release checks are documented in the
[translation workbench runbook](../workflows/translation-workbench.md).

## Public reader paths

A registry entry with a null `publicHost` and a `/read/<code>` prefix uses the
shared `src/app/read/[language]` routes on dose.wiki. The URL holds the reader's
choice, including for shared links and reloads. The language picker lists
the reader paths alongside English and the two host mirrors. Each language
loads its own interface catalog. Articles use the existing Postgres translation
overlay, English fallback and review notices. The library needs its compact
publication index for each code. The generated interface catalogs retain their
actual verification status.

Reader paths are public with `noindex, follow`. They do not add mirror hosts,
search alternates, scheduled translation jobs or API v1 locales. Adding a
hosted mirror still follows [Adding a language](#adding-a-language). For a
reader release, test language switching, glossary links, localized search,
an article with its English source link, and report pagination. Check RTL
and compact phone layouts. Verify each new homepage and glossary against the
deployed revision after the normal public warm.

## What it is and is not

- **Not a parallel database.** There is no Chinese copy of any record. The
  store is an overlay: `translationSegments(locale, hash, source, target,
  model, prompt_version, segment_version, glossary_terms)` keyed by a content
  hash of each English leaf. A page
  render segments the live English record exactly as the batch pipeline does,
  looks up the hashes, and splices the stored targets over a clone. A hash the
  store lacks renders in English. Identical English anywhere in the corpus is
  one row.
- **Machine fields are never text.** `isTranslatableValue` in
  `scripts/translation/segment-manifest.mjs` skips URLs, bare measurements,
  values without two letters in a row, and whole values that are an
  identifier: a hex digest of 32 or more characters or a UUID, optionally
  after a `prefix:` or `prefix/` (such as `reddit-sha256:<digest>`). A corpus
  may also name `includedGroups`, the only top-level fields it translates;
  replications translate `title` and nothing else, so a new column on the
  replication record never reaches the model. Before this, the single
  replication read carried `source_catalog_id`, so the worker sent 6,148
  catalog identifiers per language to the model (some, such as `video-0326`,
  are not hex) and a replication page counted one more paragraph than its
  links. Those stored rows are orphans now: no page renders them and nothing
  links them.
- **English is the only baseline.** Article prose is translated from English; contextual UI wording and glossary terms can be edited directly in the review workbench. An English
  edit changes the hash of the edited leaf; only that leaf goes back to the
  model. Untouched leaves keep their stored translation.
- **One engine and prompt contract.** `scripts/translation/locales.mjs` owns
  locale models, prompts and register rules; callers use `scripts/translation/engine.mjs`.
  Each row carries a segment stamp that binds it to the model, the system
  prompt and the approved glossary rows its own English uses; see
  [Segment stamps and scoped invalidation](#segment-stamps-and-scoped-invalidation).
- **Canonical terms.** The glossary lives in Postgres
  (`translationGlossary`, migration `0008`; `lib/translation/glossary.ts`):
  one row per locale and term with `target`, `kind`, `status` (`draft` |
  `approved`), `source` (`model` | `human`), and who reviewed it. Only
  approved rows reach a prompt or the digest. It is reviewed in
  `/dev/glossary` by admins or Translators assigned that language: save a draft, then explicitly approve the saved revision. Draft corrections retain the effective approved rendering. Editor and Translator are independent
  checkboxes; both are persisted as `editor_translator`, with `glossaryLocales`
  carrying the approved language codes. Editor alone grants no translated
  glossary access. Missing legacy scope grants no language until an admin
  assigns one. The same grants travel through invites and each Auth.js refresh;
  failed membership reads and bans clear both roles and scope. List, edit,
  approval, CSV import, and CSV export enforce the language on the server.
  In the column-based Postgres runtime, migration `0016` adds nullable JSON
  language arrays to memberships and invites; apply it before releasing these
  readers. No role or permission backfill is performed.
  Only approved terms reach translation prompts; remaining drafts block starting
  the locale. Review machine drafts in the editor and preserve reviewer identity.
  `lib/translation/glossary.ts` owns glossary loading, and the locale prompt owns
  Latin-script exceptions. An exported glossary is a diff artifact, not runtime truth.
- **One term matcher.** `mentionsTerm` / `termFinder` in
  `scripts/translation/term-match.mjs` decide whether English text mentions a
  glossary term: whole word, case insensitive, plus plurals and the -ing, -ed,
  and -ion forms of each word ("phenidates" mentions Phenidate, "replicating"
  mentions Replication, "lightheaded" does not mention Light). Synonyms are not
  inflections. Four rules keep it to the prose:
  - Text inside `[cite:...]` and `[citation-needed]` markers, markup tags and
    their attributes (`[int-link to="..."]`), link targets, `{{...}}`
    placeholders, HTML tags, URLs, DOIs, email addresses, inline code and
    paths never mentions a term.
  - Letter case comes from the row's **Letter case** setting (`match_case`,
    migration `0035`): `exact`, `any`, or `auto` (the default). Automatic
    matches a term of at most six letters, all capitals and no digits (IV, IM,
    SEI, NBOH) only in capitals, plus a plural "s"; every other term matches in
    any case. So "im Sport" and "im not sure" do not mention IM.
  - An exact-case term that is also a Roman numeral (IV) counts only next to a
    route of administration: after a dose ("80 mg IV"), "an", "via", "taken",
    "intravenous" and similar, after a percentage ("100% (IV)"), next to
    another route abbreviation, before "injection", "drug users",
    "administration", "fluids" and similar, before a dose or a time ("IV: 10
    mg"), at the start of a sentence or after a colon when a word or number
    follows ("IV ketamine", "Onset: IV 30 seconds"), in a table cell or
    bracket with a dose unit nearby, or when the text is the term alone.
    "Schedule IV", "List IV", "Group IV-P", "Schedule (IV)" and "DSM-IV" do
    not mention IV.
  - A `reagent-name` term (Hofmann, Simon, Scott, Ehrlich, Marquis and the
    other reagent-table names) counts before "reagent", "test", "test kit",
    "kit" or "solution" (with or without "'s" or a hyphen), when the text is
    the term alone, anywhere in a paragraph that says "reagent", "reagents",
    "test kit" or "testing kit", after "tested with" or "test using", as a
    label at the start of a line, list item or table cell ("Marquis: purple",
    "| Marquis | purple |"), and next to another reagent name in a list
    ("Marquis, Mecke and Mandelin"). A surname in prose ("Albert Hofmann",
    "Simon Haiduk", "Scott County") does not mention the reagent.
    `REAGENT_NAMES` in the matcher must equal the reagent table labels; a test
    checks it. `kindMatching` in `scripts/translation/term-match.mjs`
    names the rule, and a change of kind into or out of `reagent-name` counts
    as a matching change for approval impact.
  - The longest approved term wins at a position: "Respiratory depression"
    does not also report Depression, and "IV/IM" does not report IV or IM. The
    shorter term is still reported where it also stands alone. A longer term
    hides a shorter one only when it reaches every page kind the shorter one
    does (`kindScope`), so "Visionary psychedelic art", a replication term,
    leaves the register term psychedelic in place on other pages.

  The batch prompt lists each segment's own matched terms under
  its id, so a term never reaches an unrelated segment in the same batch;
  `GLOSSARY_MISS`, the QA packet, the review inbox, editor glossary checks,
  term examples, usage disclosures, coverage, the UI catalog compiler, and the
  scoped stale replay use the same matcher. `glossaryMatcher` in
  `scripts/translation/glossary-use.mjs` applies it to a whole glossary, and
  both the prompt and the segment stamp call it, so the stamp lists exactly
  the terms the matcher finds. The batch layout is not part of the stamp.
- **Page context line.** A record refresh tells the model which page the text
  belongs to: the record kind ("trip report", "substance article"), the quoted
  record title, and the section taken from the top-level field ("Dosage",
  "Body"). The prompt marks it as context for word choice and register only,
  never to be translated, copied or obeyed. A batch from one page and section
  gets one line; mixed sections are listed per segment id. Titles are untrusted:
  control characters and line breaks are removed, whitespace is collapsed, and
  the title is cut to 80 characters and JSON-quoted. The line is not part of
  the segment stamp, because a stored translation is keyed by sentence hash and
  reused on every page. A shared sentence is translated once, with the context
  of the first page that claims it; a sentence used in two sections of one page
  gets the page without a section, and in `translate:locale`, where batches mix
  records, a sentence found on several pages gets no context. Callers that pass
  no page, such as the interface catalog, get no context line. A language with
  an approved style guide also sees a changed style-rules heading in every
  prompt, with or without a page: it now says that a rule naming a kind of page
  or text takes precedence over the general register rule for that text. The
  heading is not part of the stamp either.
- **Source context.** Public/editor glossary links load on demand and are derived
  from canonical registries and public article content rather than stored alongside
  definitions. Counts describe unique source locations, not repeated mentions.
- **Shared renderings.** Separate terms of one kind that would share a target
  remain blocked by default. A translator can explicitly choose "Allow shared
  rendering" after reviewing the exact locale, target, and English terms.
  This applies to edits, individual/bulk approvals, and CSV import. Confirmation
  is bound to the current collision set; a changed set requires another review.
  Singular/plural variants keep their existing exemption. Cancellation writes
  nothing, model drafts cannot override the guard, and accepted human writes
  retain reviewer identity and time. API retries carry `collisionConfirmation`
  for JSON requests or `X-Glossary-Collision-Confirmation` for raw CSV; both
  accept only the 64-character digest supplied by the refused request.

## Segment stamps and scoped invalidation

A stored translation is current when its `segment_version` equals the stamp
its English would get today. `lib/translation/segmentStamp.ts` computes the
stamp from four things only: the stamp revision (`SEGMENT_STAMP_REVISION`,
raised by hand when the prompt template changes), the model, the locale and
its system prompt, and the approved glossary rows the shared matcher finds in
that English. Each matched row contributes a digest of its term, rendering,
kind, accepted variants, label only setting, usage note and gloss. The
matched rows and their digests are stored next to the translation in
`glossary_terms` (migration `0030`, GIN indexed), so "which segments use this
term" is one indexed query. `translationRecordSegments` maps every public
record to the segment hashes it renders, so "which pages use them" is a second
indexed query. Every record refresh rewrites its own map; a record that is no
longer public clears it. A refresh skips the rewrite when a newer job for the
same record was requested after it read the record, so an older read never
replaces the links a newer publication wrote.

The stamp leaves out the style guide and its examples, the page context line,
the batch layout, retry notes and the gloss length cap. They are still sent
with every request, but changing them marks nothing stale.

- **Approving a glossary change is cheap and scoped.** Approval computes which
  stored segments list the term with a different digest (or, for a new term or
  a changed label only setting, which segments now match it), then queues only
  the records that render those segments, in one bulk run. The worker sends
  only the segments whose stamp changed to the model; the rest of each page
  keeps its stored translation. A removed or demoted term affects the segments
  that listed it. Saving a gloss in Definitions queues the same scoped run for
  every language that has the term approved; saving an unchanged gloss queues
  the pages whose segments for that term are still stale, so a failed queue
  can be retried. The workstation scripts `translate:glossary:approve-drafts`
  and `translate:glosses` queue through the same functions after their write
  commits and print the exact `live-mirror.ts enqueue --term` command if
  queueing fails.
- **Pages come from the record map only after a complete backfill.** The stamp
  backfill records each language it has fully linked in
  `translationSegmentBackfills`. With that marker, approvals, previews and
  **Retranslate** read pages from `translationRecordSegments`. Without it they
  rescan the public records for every affected paragraph (a paragraph shared by a linked and an unlinked page is found on both), so they never
  queue fewer pages than the paragraphs need, and a term leaves the pending
  list only once its pages were queued. Records published after the marker are
  linked by the worker as before.
- **Saving or approving a style guide does nothing by itself.** No stamped
  translation becomes stale and nothing is queued. Text translated afterwards
  uses the new guide. To carry the guide into existing text, force a re-apply
  for the pages that need it (below).
- **Rows written before migration `0030`** have no `segment_version`. They
  count as current while their `prompt_version` equals the language digest
  (`promptVersionFor`: model, system prompt, the whole approved glossary,
  glosses and style-guide revision), exactly as before. Any glossary, gloss or
  style-guide approval changes that digest and would make every such row stale
  for good, because the backfill only stamps rows that are still current. The
  backfill gives every unstamped row that is not current the explicit stale
  marker (`prompt_version = 'stale'`), so a digest that later returns to an
  older value (a term approved and then reverted) cannot make such a row read
  current again.
- **Approvals wait for the backfill.** While a language still has an unstamped
  row that is current under its language digest, glossary approval, gloss
  saves (for every language, since glosses are shared) and style-guide approval
  are refused with a 409 and "Translation storage upgrade in progress, try
  again shortly", in the workbench and in the workstation scripts. Admins also
  see which languages still need the backfill; translators see the plain
  message. The check is one `EXISTS` on the partial index
  `translationSegments_unstamped`. Once a language has a completion marker, the
  check counts only unstamped rows on the language digest the marker recorded,
  so after a complete backfill the refusal can come back only through rows that
  old-format code wrote. It has no switch: it ends when the backfill has
  stamped those rows.
- **Human approvals are never overwritten and never sent to the model.**
  Approved paragraphs live in `translationReviewEntries` and are applied over
  the machine row at render time. Retranslation and re-apply write only the
  machine row in `translationSegments`, and the worker leaves out every
  paragraph whose approved wording readers see; see
  [Human-approved text and page locks](#human-approved-text-and-page-locks).

`readSegmentCurrency` (`lib/translation/segmentCurrency.ts`) counts current
and stale rows for `live-mirror.ts status`, `stale`, and the Glossary tab's
status line and progress poll. It keeps each language's stamp rows and the
matched terms per hash in memory. Each count is one aggregate statement: it
returns the row count, a checksum of every row's stamp computed in SQL, and
only the rows written in the last two minutes; when the checksum agrees after
merging those rows the cached rows are used, otherwise all rows are read again
(after a re-apply or a backfill). The tab reuses a count for five seconds and
waits at most 1.5 seconds for a new one, answering with the last count or
"Counting ..." when it is late. A cold count of 45,000 rows takes about 1.5
seconds; a poll costs one aggregate statement, comparable to the single count
query it replaced.

### Plain enqueue and forced re-apply

A plain enqueue (`live-mirror.ts enqueue`, a publication, an approval, or
**Run the main translation again**) retranslates only the segments of a
record that are missing or stale. A record whose segments are all current
costs no model call. A forced re-apply (**Re-apply** in the Runs drawer, or
`live-mirror.ts enqueue --reapply`) first marks every stored machine segment
in its scope stale (`prompt_version = 'stale'`, `segment_version` cleared),
then queues the scope's records in one bulk run, so every segment goes back to
the model with today's glossary and style guide. The scope is one record, one
kind, or everything. Human-approved paragraphs are not marked and are never
sent to the model. Locked pages are left out unless the admin ticks **Include
locked pages** (`--include-locked` on the command line); even then only the
machine paragraphs under a locked page are refreshed. Stored machine
translations are shared by sentence across pages, so a re-apply that leaves
locked pages out also leaves unmarked every sentence a locked page shows in
machine translation, even where an unlocked page in scope uses it too
(`heldForLocked` in the plan and outcome). The rule: a locked page's
reader-visible text changes only when a person acts (an approval, an English
edit, a glossary or style-guide approval, or a re-apply that includes locked
pages). Locking approves every paragraph as shown, so a locked page shows no
machine text at lock time; a paragraph that later shows machine text on a
locked page (new or changed English) is an Inbox item until someone approves
it. Re-apply is admin only
and runs under the same write freeze as every other write. From the workstation
it has its own write phrase, `--confirm-write=live-mirror-reapply`;
`live-mirror-enqueue` does not authorize it. A bulk worker does not share a
finished translation with a job requested later in the same run, so a re-apply
during a run is not answered from that run's earlier result.

### Retrying failed pages

`live-mirror.ts enqueue --retry-failed --locale=<code>` requeues every page of
one language whose job exhausted its five attempts, in either lane, or finished
with rejected segments. `--locale` is required; the command never falls back to
zh-Hans. Pages whose bulk job failed go into one new bulk run, so the Runs card
follows it and "Retry failed pages" works on it. A page whose only failure is
its incremental job is requeued in the incremental lane, and its completed bulk
job is left alone. On a page that goes into the bulk run, an exhausted
incremental job is reset but not due for an hour, so it finds the bulk run's
work done and costs no model call, and a rejected incremental job is handed to
the bulk run: its rejected status is cleared, so the next `--retry-failed` does
not pick the page up again once the bulk run completes cleanly. Only missing or
stale segments go to the model; stored, human-approved and locked text is
untouched, and locked pages are left out. The dry run, the default, prints the
failed jobs by lane and state, how each lane is handled, the segment count and
the cost estimate from `scripts/translation/model-pricing.mjs`. A write takes
`DATA_BACKEND=postgres --write --confirm-write=live-mirror-retry-failed
--expected-deployment=<host/database>`; `live-mirror-enqueue` does not
authorize it. Use it after a change that fixes why pages failed; otherwise the
same pages fail again.

Within a record, accepted segments are written as soon as their answer is
validated, not when the whole request batch is done. A segment that fails a
blocking check is retried on its own, through the same request pool as every
other request, so the retries of different segments run side by side and never
hold back the accepted segments of their batch. A worker run passes its run
deadline to the engine: a retry starts only when the expected length of one
retry still fits before the deadline. The check runs again when the request
pool admits the retry, just before the request is sent, so a retry that waited
in the pool past its budget is never sent. The first estimate is the batch's
latency divided by its segment count; after that it is the segment's own last
retry. A segment that runs out of time this way is deferred, not rejected:
nothing is stored for it and no rejection row is written. The worker then fails
the job instead of completing it. If the run stored at least one segment of the
record, whether this job wrote it or a bulk wave shared with another job did,
the job counts as progressed: its attempt is given back and the next run sends
only the still missing segments at once. If it stored nothing, the attempt is
spent and the usual retry delay applies. So a record ends within its number of
missing segments plus five runs: each progressed run stores at least one more
segment, and at most five runs in a row can make no progress before the job is
exhausted. A segment that uses all twelve attempts inside the deadline is still
rejected, and the record completes with terminal rejection detail. A record
whose run is cut off anyway keeps every segment already written, gives back its
attempt, and the next claim sends only what is still missing.

### Stamp backfill

`bun run translate:segment-stamps` stamps the rows written before migration
`0030` without calling the model. It reads the locale's rows in hash order,
`--batch` rows per page (default 500, at most 2000), and stamps only rows
that have no stamp and whose `prompt_version` equals today's language digest.
An unstamped row on any other digest gets `prompt_version = 'stale'`; its text
is not touched and it stays stale. A stamped row whose `prompt_version` is `stale` (an old
worker's forced retranslation, which did not know the stamp column) loses its
stamp so it reads stale again. Each batch is one short `UPDATE` that rechecks
its conditions, so a row the worker rewrites meanwhile is left alone. Then it
links every public record in `translationRecordSegments` (`--skip-records`
skips this, and then no marker is written), and records the language in
`translationSegmentBackfills`. It reads the existing links of each kind in
bulk and leaves records whose links are already correct untouched, so a rerun
writes almost nothing. The records that need new links are written many per
transaction with multi-row statements (`--link-batch` records per
transaction, default 200), on two pool connections. Each transaction takes
the per-record advisory locks the worker takes and skips a record for which a
newer job was queued after the run read it. Those records are read again at
the end of the same run and written under a fresh read time. Only if a record
is still superseded after that retry is no marker written: the run names the
languages, says to rerun after the queued refreshes finish, and exits with
status 2. `--locale=all` runs every
language that has stored translations in one command under one `planDigest`
(stamps per language, then the shared record links once, then a marker for
each language); `--after` resumes a single `--locale`, and a rerun of either
form only picks up what changed. `--pause-ms` spaces the batches and
`--after=<hash>` resumes. It needs migration `0030`; the release order runs it
after the editor deploy. The dry run, the default, prints
the counts, whether a complete run is already recorded, whether approvals are
refused, and a `planDigest` that binds the target, locale, language digest,
stamp base and glossary digests; a glossary or style-guide approval after the
dry run makes the write refuse. A write adds `DATA_BACKEND=postgres --write
--confirm-write=backfill-segment-stamps --expected-deployment=<host/database>
--confirm-plan=<planDigest>` under the ceremony in
[data-credentials.md](data-credentials.md). Run it for every language that has
stored translations (on 29 November 2026: `zh-Hans` with 45,087 rows, of which
772 are unstamped on three older digests and 107 already carry the stale
marker, and `ru` with 40,894), most simply with `--locale=all`.

### Date repair

`bun run translate:repair-dates` repairs stored machine paragraphs whose date
is scrambled or impossible, without calling the model. It reads every
paragraph shown on a public page in zh-Hans and ru (`--locale` picks one), runs
the same date check as the validator, and repairs a paragraph only when exactly
one English date explains each scrambled date, every date in it repairs, and the
repair adds no other blocking defect. A paragraph that a person approved on any
page, or that appears on a locked page, is never touched. Everything else is
counted as left for retranslation; use Retranslate on the "Meaning may have
changed" date finding in Waiting for those, or `--retranslate` below. Only `target` changes: model,
`prompt_version`, `segment_version` and `glossary_terms` stay, so no paragraph
turns stale. Each batch of 200 is one transaction that rechecks the old text,
records before and after in `translationSegmentHistory`, refreshes the
localized publication indexes and queues a cache refresh for every page that
shows the paragraph. The dry run, the default, prints counts per language,
samples and a `planDigest` over every planned text. A write takes
`DATA_BACKEND=postgres --write --confirm-write=repair-scrambled-dates
--expected-deployment=<host/database> --confirm-plan=<planDigest>`, and is
refused if any planned paragraph changed since the dry run.

`--retranslate` selects exactly the paragraphs the repair leaves for
retranslation (no single explaining English date, only partly repairable, or a
repair that would add another defect), never one a person approved or one on a
locked page. It marks those stored machine paragraphs stale through the same
function as **Re-apply** and queues the pages that show them in one bulk run
per language. The worker sends those paragraphs with each recognised date as a
`{{DWDATE...}}` token, and in the same jobs it also sends every other paragraph
on those pages that is already missing or out of date (approved paragraphs and
locked pages excepted). The dry run counts that real demand the way the
enqueue estimate does (`countSegmentsToSend` over the queued pages, with the
date paragraphs added as due) and prints, per language, the scrambled-date
paragraphs, the other paragraphs already due on those pages and the total
sent, then a cost estimate over the total from the shared price table, the
provider balance and a `planDigest` over every date paragraph's hash and
current text, the pages and the exact set of paragraphs that will be sent. The
write is refused when any of these changed since the dry run, and on a low or
unreadable balance unless `--allow-low-balance` is given. On 2026-11-29 the
production dry run found 184 date paragraphs (ru 30 on 29 pages, zh-Hans 154
on 106 pages) and 491 other paragraphs already due on those pages (ru 478,
zh-Hans 13), so 675 are sent, about $0.13 at recorded-default token counts. A
write takes `DATA_BACKEND=postgres --write
--confirm-write=retranslate-scrambled-dates
--expected-deployment=<host/database> --confirm-plan=<planDigest>` and
`OPENROUTER_API_KEY` for the balance.

`bun run translate:date-token-trial --target <url> --allow-remote [--locale
zh-Hans|ru] [--limit 5]` only reads. For the first paragraphs left for
retranslation it prints the English, the stored text, the segment as the model
receives it, and with `OPENROUTER_API_KEY` set the model's raw output, the
rendered result and the validator verdict (one attempt, no retries, nothing
stored). Dates written day-month-year with hyphens (`16-Sep-2023`) are a
recognised source date, so they reach the model as one token and the repair
can fix them.

### Rollout order

Segment stamps ship with migrations `0031` to `0034` as one release; follow
[Release rollout for migrations 0030 to 0034](#release-rollout-for-migrations-0030-to-0034).
In short: migrate, grant, preflight, drain the old workers and deploy the
editor, then run the backfill. The new editor's guard refuses approvals while
unstamped current rows exist, so deploying it before the backfill is safe and
no row turns stale; the old editor has no guard, so the backfill no longer
runs before the deploy.

## Human-approved text and page locks

Once a person has reviewed a page it stays put, costs nothing to keep, and
still raises a hand when its source or its terminology changes.

- **The model never sees approved paragraphs.** `refreshRecordTranslations`
  reads the record's approvals and lock before it plans work. A paragraph whose
  approved wording readers see (overlay decision `apply` or `apply-recheck`) is
  left out, including under forced re-apply. A hash is
  skipped only when every occurrence of it on the page is covered this way; the
  same English on another page keeps its own machine translation. Each worker
  run records `skipped_approved` in `translationWorkerRuns` (migration `0031`),
  and `live-mirror.ts status` prints it for the latest run of each mode. The
  workstation `live-mirror.ts stale` and `backfill` commands apply the same
  rule by hash: they send only English that some unlocked public page renders
  without approved wording, and print how many they held back.
- **Page locks.** `translationPageReviews(locale, kind, slug)` holds the lock,
  its revision, and who locked it and when; `translationPageReviewHistory`
  keeps every lock and unlock with actor, time and reason. **Approve and lock
  page** in the paragraph reader approves every paragraph exactly as readers
  see it now (machine wording where nothing was approved) and locks the page in
  one transaction. It refuses with a conflict when the page, any paragraph's
  revision, or the record changed since the reviewer loaded it, and refuses
  when a paragraph has no translation yet. A paragraph whose English changed
  after approval is approved as readers see it, which is the machine
  translation of the new English. Translators of that language and admins can lock and unlock;
  `POST /api/dev/translation-page` enforces the translator floor and the
  language scope like every other review write.
- **A locked page is excluded from automatic retranslation.** Bulk enqueues
  (glossary approval, gloss saves, **Retranslate**, the main run, re-apply)
  leave locked pages out in the same `INSERT` and report how many were left
  out. A publication still queues a locked page, so new English gets a first
  machine translation, but on a locked page the worker translates only English
  with no stored row, or rows a forced re-apply marked. A row that is merely
  stale under a newer glossary stays as it is.
- **Approvals remember their glossary rows.** An approval stores the approved
  glossary rows its English uses, with each row's digest and rendering, in
  `approved.terms`. Approvals made before this change fall back to the machine
  row's `glossary_terms`, which has no earlier rendering.
- **Flag, do not rewrite.** The Waiting inbox lists, for every kind of page,
  approved paragraphs whose English changed (`narrative-source-changed`),
  whose neighbouring English changed (`narrative-recheck`), or whose glossary
  rows changed, newly match, or were removed (`narrative-glossary-changed`,
  with the term and its old and new rendering). On a locked page, every
  paragraph without an approval readers see is listed too
  (`narrative-locked-new`, "New or changed paragraph on a locked page"), so new
  English on a locked page always raises a hand. Items on locked pages say so.
  The Inbox reads every page's approvals, records and stored rows in a fixed
  number of queries per locale, whatever the number of approved pages.
- **What readers see when approved English changes.** Approved wording is shown
  to readers only when the English it was approved for is identical to the
  paragraph's English now (after the segment manifest's normalisation). This
  holds for every kind of page and every section; there is no exception that
  keeps old wording. When the English changed, the approval goes `stale`:
  readers see the machine translation of the new English (or the English
  itself until one exists), the paragraph counts as unreviewed in "N of M
  paragraphs reviewed", the page stops counting as human-reviewed, and the
  worker translates the new English like any unreviewed paragraph. The Inbox
  item shows a word diff of the old and new English next to the earlier
  approved wording, and **Accept** approves that earlier wording for the new
  English in one action, for a change that does not affect the meaning.
- **Approvals follow their English when paragraphs move.** Paragraph identity
  is positional (field path and span index), so inserting or deleting a
  paragraph shifts every later one. When an approval's English no longer
  matches the paragraph at its recorded position, it moves to a paragraph in
  the same field of the same page whose English is identical, if exactly as
  many such paragraphs are unclaimed as there are moved approvals with that
  English; identical paragraphs pair in order of position. No approval ever
  attaches to two paragraphs, and no paragraph ever shows approved text for
  other English. A moved approval applies as approved; the existing neighbour
  rule marks it, and the rest of its field, for re-check
  (`narrative-recheck`), because the field changed. When a moved approval
  leaves its old position, a paragraph that lands there writes its own review
  record under a second identity (`narrativeSlotIdentity`, which adds the
  English hash), so approving it never overwrites the moved approval. The
  reader, the Inbox, the worker, re-apply, coverage, the progress view, the
  public overlay and notice, the API translation status, the open-data exports,
  all use
  `resolvePageNarratives` in `lib/translation/narrativeIdentity.ts`, so they
  cannot disagree about whether a paragraph or page is reviewed. List and index
  surfaces that show a title without the rest of its page (the report and
  replication browse indexes, the gallery effect filter, search labels, effect
  names in artist views, and the editorial article index) resolve the title
  through the same function with `approvedTitles` in
  `lib/translation/approvedTitles.ts`: one read of the language's approved
  title entries for that kind, held in the public data cache under the kind's
  public tag, so an approval refreshes the lists with the page. The public
  read stays one query: every approval of the page, matched by identity or by
  the page key at the start of its context, for up to 1000 candidate
  paragraphs, otherwise one read of the language's approvals. Because the
  page's whole set of approvals is always read, an approval follows its
  paragraph even when the position it was approved at no longer exists, such
  as the old last paragraph of a field after a deletion above it. The page-key
  match has no index, so the query reads every approval of the language once
  per render (measured in the in-process test database at about 6 ms for
  20,000 approvals and 18 ms for 60,000; mirror pages render through ISR, not
  per request).
- **One predicate.** `isFullyReviewed` in `lib/translation/pageReview.ts`
  answers whether every paragraph of a page has an `apply` approval; the
  public notice and the API status (`human_reviewed`) use it. Search indexing
  does not (see [Search indexing and agent access](#search-indexing-and-agent-access)). Locking is not part of it: a locked page
  with any unreviewed, changed (`stale`) or re-check paragraph is not fully
  reviewed.
- **The notice on every page.** Substance, effect, trip report, editorial
  article and replication pages on the mirrors show the machine-translation
  notice, "N of M paragraphs reviewed by a person", or the human-reviewed line.
  The state comes from the overlay query the page already runs and is cached
  with the page; no query was added to the render path. Contributor profiles
  are reviewable but show no notice, because the bio is a small part of the
  page.
- **Coverage counts locked pages** per kind (`locked` in `byKind` and
  `summary`). The coverage cache key includes the lock revision, so a lock shows
  at the next read.

Rollout: apply migration `0031` (two tables, one index, one column with a
default, under a five-second lock timeout) before deploying the editor. An
editor deployed first fails the new reads and writes instead of guessing. The
public build reads no new table.

### How current the review inbox is

`readReviewInbox` (`lib/translation/reviewInbox.ts`, served by
`GET /api/dev/translation-inbox`) answers from a per-locale snapshot held in
server memory. Every read runs one fingerprint query over the tables the inbox
reads: review entries, glossary, glosses, page reviews, check findings,
finished mechanical runs, segments, rejections, record links, and publication
generations for the record kinds the inbox shows. Approval changes and reader
suggestions are read on every request and are never cached.

- **Changed fingerprint:** the snapshot is rebuilt before the response. Its
  non-QA part comes from the shared editor cache when an earlier read or the
  warm cron already built it for this fingerprint, and is built from the
  database otherwise. A translator who approves, confirms, edits, restores,
  records an exception or locks a page changes the fingerprint, so their next
  read always reflects the action.
- **Unchanged fingerprint:** the snapshot is served whatever its age. Once this
  instance has held its non-QA part for 600 seconds, the next read rebuilds that
  part after the response (Next `after()`), so a translator coming back after
  idle time never waits for a rebuild. The fingerprint covers every database
  input, so this rebuild is only a safety net in case one is ever missed.
- **New deployment:** interface label items take their English text and
  compiled rendering from the deployed code, not the database. Shared entries
  are keyed by deployment, so a new deployment never reuses an older one's
  snapshot. The warm cron below fills them.

#### The warm cron

`/api/cron/translation-inbox-warm` (`lib/translation/reviewInboxWarm.ts`) runs
every minute on the editor deployment only, authorized by `CRON_SECRET` through
`cronRoute`. For each mirror locale (`LIVE_LOCALE_CODES`: `zh-Hans` and `ru`),
one after the other, it runs the fingerprint query and computes the QA findings
key. When both match what this instance filled on its last tick, it does
nothing else for that locale. Otherwise it makes sure the shared cache holds the
snapshot's non-QA part for the fingerprint and a QA findings scan for the
current segments, builds the instance's own snapshot, and resolves text and
links for the first page so the shared article segments are warm.

- **Cost of a tick with nothing changed:** one fingerprint query per locale. The
  findings key also needs the public article slug list, which comes from the
  shared slug cache and reaches the database only when that entry revalidates
  (every 300 seconds, shared by both locales). Each tick also writes one small
  pointer entry per locale to the shared cache (below). On a fresh cron
  instance, the first tick reads the shared entries instead of rebuilding them
  and runs up to three more queries per locale for the first page's text and
  links.
- **Pool and overlap:** locales run one at a time on the instance's
  two-connection pool, never in parallel. A tick that is still running in the
  instance makes the next one return `busy`. A tick starts no new locale after
  40 seconds; a skipped locale goes first on the next tick, as does a locale
  whose segments or check findings this process just wrote. Across instances,
  a tick holds the `inbox-warm` worker lease (`acquireTranslationWorkerLease`,
  130 seconds, released when the tick ends), so a duplicate cron delivery or a
  tick that runs past the next minute makes the other one return `busy`
  instead of running a second full scan against the pool. The lease row is the
  only thing the cron writes. During a write freeze the lease cannot be taken,
  so the tick runs with the in-process guard alone.
- **Write freeze:** apart from its lease the cron reads and fills caches only,
  so it keeps running while `DATA_WRITES_FROZEN=1`, like the inbox read itself.
- **Cache growth:** shared entries are keyed by deployment and never expire by
  age. Each tick stores a small pointer per locale, and each tick after a
  segment change stores a scan of 0.2 to 0.4 MB, so a day of continuous bulk
  work can add several hundred megabytes of entries that only that deployment
  reads.
- **Failure:** a failed locale is logged, reported in the response with HTTP
  500, and retried in full on the next tick. Nothing is cached from a failed
  build (`unstable_cache` stores a value only when its callback returns), so a
  translator's read falls back to building the snapshot as before.

#### QA findings

The QA findings (`segment-rejected`, `glossary-disagreement`, `leftover-latin`)
come from a scan of every linked segment (`getInboxFindings` in
`lib/translation/reviewInboxFindings.ts`). Their key is the approved glossary,
rejections, record links, paragraph review entries and the public article slug
list; the same fingerprint query returns that revision, so the key costs no
extra query. Stored machine text is not in the key, because translation workers
write it in bursts.

Each scan is stored in the shared editor cache under its key and the segment
hash it was made for (`dev-translation-inbox-findings-v4`). These entries never
expire on a timer, because a key and segment hash always describe the same
scan. The warm cron also stores, for each locale and minute, a small pointer to
the latest scan it stored (`dev-translation-inbox-findings-latest-v1`). A read
looks these up without computing them: a lookup that finds nothing stores
nothing.

A read whose findings were made for older segments looks for a stored scan,
at most once every 10 seconds per instance: first one for the current segments,
then the newest pointer from the last five minutes, if it has the same key. It
uses whichever it finds when that is the current scan or newer than the one it
holds. With no scan in memory and nothing stored for its key, it scans before
answering, as a cold read did before.

The windows this leaves:

- **Machine text a worker writes:** a finding whose stored text changed since
  the scan is dropped when its page is shown, because filling in the item text
  rechecks the stored text revision (for rejected segments: the rejection's
  last try and that no text is stored). Until a newer scan is used, counts and
  the total still include such findings, and findings for newly written text
  are missing. The next cron tick rescans; there is no age gate on the cron
  side. Worst case, a write that lands just after a tick read the fingerprint
  shows in the counts after the next tick (up to 60 seconds plus the scan, a
  few seconds near the database) plus up to 10 seconds of lookup spacing on
  the reading instance. While a worker keeps writing, the inbox shows the scan
  from the latest finished tick.
- **Fallback when the cron is behind:** an instance rescans by itself only when
  the newest scan it can find is at least 120 seconds old and the segments have
  changed since. That 120-second gate keeps every translator instance from
  rescanning on each worker burst. It stores its scan in the shared cache too.
  With no segment change, an instance rescans once it has held the findings for
  an hour, as a safety net.
- **Public article slugs** (the names `leftover-latin` ignores): part of the
  key, read through the shared slug cache (300-second revalidate, 60-second
  memo). Publishing or unpublishing an article changes the fingerprint. The
  slug cache can lag by up to 360 seconds; the cron recomputes the key every
  tick, so a changed list is scanned on the first tick after the slug cache
  has it.
- **Glosses** are not in the key because the findings do not depend on them:
  the scan uses only the glossary's term matching, and glosses feed only the
  segment stamp digests.
- **Glossary approvals, confirmations, edits and restores** change the key. The
  route starts the new scan after it answers (`warmInboxFindings`) and stores
  it in the shared cache, so the next inbox read usually finds it ready and
  otherwise waits for that scan. Re-apply only marks segments, which are not in
  the key, so it starts no scan.
- **Writes in the same process:** `writeTranslations`,
  `writeTranslationRejections`, `clearTranslationRejections` and the
  consistency check runs mark their locales (`lib/translation/inboxStaleness.ts`).
  A marked locale goes first on the next tick in that process and skips the
  tick's "unchanged" shortcut. The fingerprint already sees these writes, so
  across instances the next tick finds them anyway.

#### The first minute after a release

Vercel runs the cron once a minute, so the first tick on a new deployment starts
within about 60 seconds of promotion. It fills `zh-Hans` and then `ru`; each
takes about as long as one cold inbox read. A translator who opens the inbox
for a language before its fill finishes waits for a cold build, as before
(14 to 21 seconds measured from a workstation on 2026-11-30, less near the
database), and the cron and that read may build the same entries at the same
time. After the fill, a first read on any instance is the warm path: the
fingerprint, the shared snapshot, and text and links for the first page (1.2
to 1.7 seconds from a workstation, five queries). Later pages that no one has
opened yet still resolve their text and links on first view.

#### Link resolution and timing

Link resolution reads each article's segments once per content version (an md5
of its `substanceIndex` row, the only row the public article projection reads),
in memory and in the shared editor cache
(`dev-translation-inbox-article-segments-v1`). A version change reads the
article again before the response; a matching version held in memory for more
than 300 seconds is served and read again after the response.

Background refreshes share the instance's database pool with requests, so a
read that arrives while one runs can wait for a connection.

The route's `Server-Timing` header reports `suggestions`, `inbox` (from the
start of the request), `fingerprint`, `snapshot` (with `desc` `memory`,
`recomposed` after a findings update, or `built`) and `settle`
(text and link resolution for the page).

## Consistency checks

A style-guide or glossary change rarely means every stored translation is
wrong. A consistency check finds the paragraphs that break the approved rules
and lists them for a person. It never changes text readers see, and it costs
nothing unless someone starts the priced model check.

- **Mechanical checks live in the style guide.** The style guide document
  carries an optional `checks` list next to its prose `rules` and `examples`
  (`lib/translation/styleChecks.ts`). Each check has an id, a kind, a short
  description, an optional link to the prose rule it enforces, an optional
  list of kinds of page, and an on/off switch. Translators edit the list in
  the Style guide view, and it goes through the same Save, Approve and history
  as the rest of the guide. The checks are not sent to the translation model
  and are not part of the guide revision or the segment stamp, so editing them
  changes no prompt. While a guide has no `checks` list, zh-Hans uses the
  suggested checks below; saving the guide stores them as shown.
- **What the suggested zh-Hans checks look for** (rule numbers refer to the
  approved guide): half-width `, ; : ? ! .` and straight quotes in Chinese text
  (24); half-width brackets in Chinese text, leaving legal citations such as
  `812(a)` and chemical locants such as `1-(…)` alone (24); no single
  half-width space between a number and a Latin unit, as in `5mg` (24); a
  space before `%` (24); number ranges with a hyphen instead of the en dash,
  leaving dates, article numbers and descending pairs alone (24); numbers in
  the English missing from the translation, or numbers the English does not
  have, allowing for months, number words and centuries (24); dates written
  `年 月 日` with an impossible month or day, such as `28 年 2026 月`, or
  whose year, month and day differ from the English date (24);
  abbreviations whose capitalisation differs from the English (24); “滥用”
  where the English does not say abuse or misuse (21); a few English sentence
  patterns (6); and an emergency instruction without “立即就医” or an
  emergency word (23). Spacing between Chinese and Latin letters or digits is
  available but off, because the guide's rule does not ask for it. Translators
  can add wording to avoid or expect, with `…` as a short wildcard and an
  English condition. Rules that need judgement stay with the model check.
- **Glossary rendering** is checked continuously by Waiting's existing
  "Disagrees with the glossary" finding, which reruns whenever the approved
  glossary changes. The check run does not duplicate it.
- **Check runs.** `translationCheckRuns` (migration `0032`) holds each run:
  locale, kind (`mechanical` or `model`), scope (one page, one kind of page,
  or the whole language), trigger, the rule snapshot and its digest, a cursor,
  and progress counts. Every approval of the style guide through the
  workbench queues a mechanical run of the whole language and replaces any
  queued one. Translators of the language and admins also start runs on
  demand (`POST /api/dev/translation-checks`). The editor cron
  `/api/cron/translation-checks` runs every minute. It takes the
  `consistency-checks` worker lease, works through 1,000 stored paragraphs per
  batch on one connection, saves the cursor after each batch, and stops at
  its time budget. The next invocation resumes from the cursor. Cancel stops a
  run at its next batch, and findings already written stay. The route and the
  cron fail closed under the write freeze.
- **What is checked.** A run checks what readers see: the approved wording
  where a person's approval applies, else the stored machine row. Machine
  rows are checked once per English hash, with the pages that show them;
  approved wording is checked per paragraph. A run writes only to
  `translationCheckFindings`; it never writes `translationSegments`,
  `translationReviewEntries`, page locks or jobs.
- **Findings and dismissals.** A finding's key is a digest of the rule id, the
  rule digest (kind, logic revision, wording, English condition and kinds of
  page), the paragraph (the machine hash or the approval id) and a digest of
  the English and a digest of the checked wording. A rerun that finds the
  same key leaves a dismissal alone, so it stays until the rule, the English
  or the wording changes; this holds for approved wording too, whose
  paragraph identity does not change with its English. A finding marked
  applied returns to open when a later run still finds the same wording after
  the retranslation settled (no job still waiting for its pages): the
  retranslation returned the same text, failed or was cancelled. It then
  carries the mark "Retranslation did not fix this" and offers no second
  Retranslate, so the reviewer edits it by hand. Only a full run removes
  findings: open findings that no longer apply, and findings of rules that
  are gone. A run for one page or one kind of page only adds or updates
  findings, and records every page that shows a shared paragraph, not just
  the pages in its scope. Waiting shows only findings of the rules currently
  approved.
- **Safety first.** Each finding stores the section of the page it came from.
  Findings in dosage, duration, interaction, harm potential and legality
  sections sort first within their check, and Waiting puts a check with such
  findings ahead of others of its reason. The checks that can change meaning,
  numbers kept, dates and required safety wording, form their own Waiting
  reason, "Meaning may have changed", ranked first.
- **No flood.** Waiting shows one entry per check with its count (machine and
  approved), a sample of three, and the time of the last full run. Opening it
  lists the paragraphs 50 at a time, each rechecked against the current
  wording. Waiting reads the groups in one indexed query.
- **Acting on findings.** On unlocked machine wording, **Retranslate** marks
  the row like a forced re-apply and queues the pages that show it in a bulk
  run, so the current guide and glossary are used. Before anything is queued
  the reviewer sees the paragraph and page count and an estimated cost, and
  the write needs that count's digest; a changed selection is refused (409).
  Bulk apply takes a selection or every machine finding of one check, at most
  2,000 paragraphs. Approved wording, wording that readers see on a locked
  page, wording that changed since the check, and findings a retranslation
  did not fix are suggestions: the reviewer edits and approves in the reader,
  or dismisses. Apply leaves out every page where a person's approval covers
  the paragraph, locked or not. A retranslated row is checked again by the
  next run.
- **Model check.** The fluency check runs over a chosen scope on every kind of
  page. Before it starts, the view shows the paragraph and page count, the
  number of requests and an estimated cost; starting needs that estimate's
  digest and fails if the scope changed. Starting freezes the page list, so
  the run cannot grow. Each page has its own deadline; a page that times out
  is skipped and counted. The run stops cleanly, keeping its reason and the
  usage so far, when the provider answers 402 (insufficient credits) or 429
  (rate limited), or when counted requests or counted token cost pass 1.25
  times the approved estimate. A check started again for the same scope
  resumes after the last page the stopped, failed or cancelled run finished,
  and its estimate counts only the pages left. One model run per language at
  a time. Approved paragraphs are not sent. Suggestions arrive in Waiting as
  drafts, as before. Nothing starts it automatically. The estimate uses the
  one price table, `scripts/translation/model-pricing.mjs`, through
  `estimateModelCost` in `lib/translation/checkEstimate.ts`.

- **Dates are checked before they are stored.** The shared date check
  (`scripts/translation/dates.mjs`) runs inside `validateSegment`, next to the
  number comparison, for zh-Hans and ru. A translated date with an impossible
  month or day, or whose year, month and day differ from the English date it
  was built from, is the blocking defect `DATE_MISMATCH`. Before validating,
  the engine repairs a scrambled date when the English date is unambiguous
  (exactly one English date accounts for the scrambled numbers); otherwise it
  retries with a note naming the scrambled date, and after the retry limit
  the previous text stays and the paragraph is reported as rejected. Human
  approvals and fluency suggestions are refused on the same defect. The
  check is not part of the system prompt or any stamp, so no stored
  translation turns stale. The UI catalog's resume checkpoint key includes
  the validator files, so a partly built UI catalog checkpoint is rebuilt.
- **Dates reach the model as one unit.** Before every request the engine
  (`protectModelTokens` in `scripts/translation/engine.mjs`) masks each digit
  run as an opaque `{{DWPROTECT…}}` token, so numbers, doses and units cannot
  change. That masking was the cause of the scrambled dates: for "22 février
  1990" the model saw two identical-looking tokens around a month name,
  dropped the month and wrote `22年1990月`. For zh-Hans and ru, a date the
  date check recognises with a month name (day, month and year; month and
  year in zh-Hans; day and month, except where the month word is also an
  English word such as May) is now replaced first by one `{{DWDATE…}}` token.
  The model only places it; on the way back the engine writes the date from
  the English in the target format: `2022年9月8日` in zh-Hans (with spaces,
  `2022 年 9 月 8 日`, when the paragraph spaces digits from Chinese) and
  `8 сентября 2022 года` in ru, without a second `года` when the model wrote
  one. A token placed straight after a Latin-script word gets the source
  spelling back only when the source month word is not English (a statute
  title kept in French) or the same word stands before the date in the
  source (`post-July 1, 2025`); after `FDA` or `MDMA` the date is written in
  the target language. A stray unit the model writes next to the token is
  absorbed: one `年`, `月`, `日` or `号` straight after it, a repeated year or
  lone `年` before it, a day or year digit run before it, and in ru a second
  year word (`года года`, `году`). Whatever is not absorbed is rejected by the
  date check, which blocks a rendered date with a stray unit beside it and,
  when a paragraph has two or more date units, any date that does not appear
  exactly as often as in the source. Two dates swapped with each other are
  not detectable. Day ranges (`1 to 14 March 2025`, `5–7 June 2021`,
  `March 1–14, 2025`) and month words that mean different months in
  different languages (`listopad`, `Nisan`) keep the digit masking, and the
  date repair never touches a date with an ambiguous month word. Russian month-and-year
  dates and numeric dates keep the digit masking, because their form depends
  on the sentence. Other languages keep the digit masking until they get a
  renderer in `scripts/translation/dates.mjs`. The token note is part of the
  user message, not the system prompt, so no stamp changes. The validator and
  repair above still run on the result.

Rollout: apply migration `0032` (two tables and three indexes under a
five-second lock timeout) before deploying the editor, then have the table
owner grant the editor runtime role `SELECT, INSERT, UPDATE` on
`translationCheckRuns` and `SELECT, INSERT, UPDATE, DELETE` on
`translationCheckFindings`; new tables get no runtime grant by default, and
the public read-only role gets none. Stage the new cron with the editor's
writer crons. An editor deployed first fails check reads and
writes, and Waiting with them, instead of guessing. The public build reads no
new table.

## Search indexing and agent access

Agents get every translation, labelled. Search engines get every translated
page that is actually served in the mirror's language; human review plays no
part in indexing. Pages still served wholly or mostly in English stay out, so
a mirror never publishes English duplicates under its own host.

**Agents.** Every host serves `/llms.txt` in its own language
(`lib/next/llmsTxt.ts`), listing all mirrors and the host-swap URL mapping. The
public API defaults to English on every host; `?locale=` on
`/api/v1/substances/{slug}`, `/api/v1/replications/{slug}` and `/api/v1/search`
returns the translated record with a `translation` status object, and every
record lists `available_languages`. The approved glossary is
`/api/v1/glossary` and `/open-data/Glossary.json`; translated datasets are
`/open-data/{locale}/{Dataset}.json`. See [the API contract](../api.md#languages).
None of these filter on indexing.

**The glossary for agents.** The `/glossary` HTML page carries every term,
but it is several hundred kilobytes of markup and includes drafts and missing
renderings. Agents read:

- `/glossary.md?locale={code}`: the approved glossary for one language as a
  Markdown table (English term, kind, rendering, also accepted, English
  aliases, review state), about 50 KB for a full language. On a mirror host
  `/glossary.md` is that mirror's language; `locale=en` lists the English
  definitions; no locale lists every glossary language.
- `/api/v1/glossary?locale={code}` with `term=` (exact English term or alias),
  `q=` (substring), `kind=` (comma-separated) and `limit=`/`offset=`; the
  Markdown form takes the same parameters. One term is
  `/api/v1/glossary?locale=zh-Hans&term=tolerance`.

Every glossary page names both with `<link rel="alternate">` and a visible
link, `llms.txt` lists them, and `robots.txt` blocks none of them. They use the
content API rate limit (120 requests a minute per address) and no user-agent
check, so `curl` and crawler user agents get the same 200 as a browser. Only
approved rows are public.

**Coding agents in a checkout** read the approved glossary and the pending
drafts for one language with a read-only command. It prints JSON to stdout,
or writes `--out <file>`. It never writes and sets `DATA_WRITES_FROZEN=1`
itself. Like every remote read it needs an explicit target (`--target` or
`TARGET_POSTGRES_URL`) and, for a remote host, `--allow-remote` with
`POSTGRES_IMPORT_CONFIRM` set to that host, as in
[data credentials](data-credentials.md). A read-only connection string is
enough:

```sh
bun run translate:glossary:snapshot -- --allow-remote --locale zh-Hans
bun run translate:glossary:snapshot -- --allow-remote --locale ru --term tolerance
bun run translate:glossary:snapshot -- --allow-remote --locale zh-Hans --status draft --out tmp/zh-drafts.json
```

For approved rows only, no credentials are needed: use
`/glossary.md?locale=<code>` or `/api/v1/glossary`.

Each term lists `approved` (the live rendering, variants, usage note, source,
label-only and match-case flags, `human_review` or `legacy_unverified`) and
`draft` (a machine draft or a saved correction waiting for approval), or
`null` for either. Reviewer identities are not printed. The older
`translate:glossary -- --export` writes `data/i18n/glossary/<code>.json` for
diffing and leaves out saved corrections to approved rows.

**The rule.** A substance article, effect, editorial (library) article, trip
report or replication page on a mirror is indexable when all of these hold:

- the page is public: it is in the public route plan
  (`getPublicRoutePlan`), and for every kind except substances it is also in
  the English sitemap (unpublished editorial articles are not);
- the record has at least one translatable paragraph
  (`translationRecordSegments` rows for its job slug);
- at least 90% of those paragraphs have a stored translation in the language
  (`translationSegments` row for the locale and hash), whatever its review
  state;
- the title has a stored translation, where the title is translatable.
  Substance titles are never translated (the `title` group is excluded from
  the corpus), so the rule applies to effect names and to report, editorial
  article and replication titles.

A paragraph whose segment is missing or rejected is shown in English and
counts against the page. A human approval with no stored machine row (rare:
the paragraph was approved after its English changed) also counts as missing,
so the rule errs toward `noindex`. Human review state, locks and re-check
flags are not read. Contributor profiles stay `noindex, follow`; interface
pages follow their own rule below.

**The interface rule.** An interface page on a mirror (a page whose text is the
interface catalog plus record titles) is indexable when both hold:

- the path has a localized version: it is in
  `LOCALIZED_ROUTE_FAMILIES` (`lib/next/localeHostPolicy.ts`) as an index path,
  or as a category, effect category, chemical class, replication artist or
  psychoactive summary page, and it is not one of the two exclusions below;
- the locale's interface catalog is served: at least 99% of the catalog keys
  in the source inventory (`src/i18n/uiWorkbenchInventory.generated.json`)
  have a translation in `content/i18n/messages/<locale>.json` or the locale's
  seeds. Approval state and whether the build was online or offline are not
  read.

`/search` stays `noindex` because the English search page is `noindex` and
disallowed in `robots.txt`. `/changes` stays `noindex` because its body is the
English edit log. Listing pages count as translated when the catalog rule
holds, since their items are record titles. Query-string variants (filters,
views, pagination) carry the same canonical as the English page does: the bare
path.

The catalog numbers are computed at build time, not per request.
`src/i18n/catalogCoverage.generated.json` holds `{ total, translated }` per
locale; `scripts/translation/ui-catalog-coverage.ts` (`bun run
translate:ui:coverage --write`) writes it, every catalog build that writes
regenerates it, and `verify:checkout` fails if it disagrees with the committed
catalogs. `isInterfaceServedInLocale` in `lib/translation/uiCatalogCoverage.ts`
is the threshold; `lib/next/interfacePageIndexing.ts` reads the file once at
module load. On 2026-11-29 zh-Hans had 2,645 of 2,645 keys and ru 2,638 of
2,645 (seven glossary-only labels missing), so both pass; the eleven catalog
locales without a mirror have 68.

`buildPublicPageMetadata` applies the rule to every page that passes no
robots, canonical or hreflang of its own: on a mirror (the request locale set
by `setRequestLocale`) it returns `index, follow`, the mirror canonical and the
hreflang set; on English it adds the same hreflang set. The mirror home pages
and the English home page call `interfacePageIndexing` and
`interfacePageAlternates` directly, because they build their own metadata.
Every mirror interface page must call `setRequestLocale` in
`generateMetadata`, or it is treated as English.

`isServedInLocale` in `lib/translation/pageIndexing.ts` is the rule, and
`COVERAGE_SQL` in the same file is its one query: an aggregate over
`translationRecordSegments` joined to `translationSegments` for a list of job
slugs and title hashes and every public locale at once. The title is checked on
its own and left out of the 90% share, except on a page whose title is its only
row (every replication on 2026-11-29), where the title is the whole page.

No cached entry in this module calls another cached read. Next skips the cache
lookup for an `unstable_cache` call made inside another one's callback
(`isNestedUnstableCache` in
`node_modules/next/dist/server/web/spec-extension/unstable-cache.js`), so a route
plan read nested in an indexing entry went to the database for the whole
replication corpus (about 110 sequential pages), effects, reports and
contributors on every miss. Callers resolve the record, route plan and titles
first and pass plain job slugs and title hashes in; only the aggregate is
cached. There are two entries:

- **The page entry**, `servedLocalesForPage(kind, slug)`, read by a mirror
  record page and by its English page for robots, canonical and hreflang
  (through `lib/next/translatedPageIndexing.ts`). It takes the English title
  from the per-slug public record the page has already loaded
  (`getPublicEffectBySlug` and its siblings, shared within the render by React
  `cache`) and applies the route plan's membership rules for that one record: an
  editorial article must be published and not a blog post, a replication must
  have media and be publishable. The cached part is the one-page aggregate,
  keyed by kind, slug and title hash, with a 900-second revalidate and the tags
  a stored translation for that page already expires (`pageCoverageTags`: the
  per-locale substance or replication translation tags, the effect's own tag,
  or the report or editorial article list tag, plus `data-public`). A hit is one
  cache lookup; a miss is one primary-key aggregate for one page.
- **The shared set**, `getIndexableTranslatedPages()` and
  `getMirrorSitemapIndexablePages(locale)`, read only by the English and mirror
  sitemaps. Each sitemap request calls `getPublicRouteSource()`
  (`lib/next/publicRoutePlan.ts`) once and passes the result down: the route
  plan and the effect, report, editorial article and replication lists it was
  built from, which give the titles. React `cache` does not deduplicate inside a
  route handler, so a second call would read the replication corpus again. The
  cached entry holds the
  aggregate for those job slugs and title hashes: one `0`/`1` string per locale
  (about 15 KB for two locales), far under the public cache's 1.8 MB item limit.
  Its key is the job slugs and title hashes, so a membership or title change
  reads a new entry. It revalidates hourly and carries `data-public`, the
  effect, report, editorial article and replication list tags, and
  `data-public:translated-page-index`, which a substance translation
  publication (`article-translation`) also expires. Every translation landing
  therefore rebuilds it on the next sitemap request, rather than a short timer
  rebuilding it whether or not anything changed.

**What each page gets.**

| Page | Robots | Canonical | hreflang |
| --- | --- | --- | --- |
| English page | indexable | itself | itself, each mirror where the rule holds, `x-default` to English |
| Translated page where the rule holds | indexable | itself | the same set |
| Translated page still mostly English | `noindex, follow` | the English page | none |
| English interface page with a localized version | indexable (as before) | itself | itself, each mirror whose catalog passes, `x-default` to English |
| Mirror interface page (home, indexes and their group views, category, effect category, chemical class and psychoactive summary pages, replication gallery, tabs, viewer and artist pages, About, docs, glossary) where the catalog passes | indexable | itself (the viewer, like English, points at the gallery) | the same set |
| The same pages where the catalog fails, search, changes, contributor profiles | `noindex, follow` | the English page | none |
| A mirror-host path with no localized route, which renders the English page (for example `/blog`, `/api/v1`) | `noindex, follow` through an `X-Robots-Tag` header set in `src/middleware.ts` | the English page | none |

The mirror default lives in one place: `src/app/zh/layout.tsx` and
`src/app/ru/layout.tsx` export `MIRROR_PAGE_DEFAULT_METADATA`
(`lib/next/translatedPageIndexing.ts`), which is `noindex, follow`. A mirror
page sets no robots of its own. Next replaces `robots` whole when a page
returns the key, so `buildPublicPageMetadata` returns it only for English
`noIndex` pages (`noindex, nofollow`) and for an indexable translated page
(`index, follow`, set by `translatedPageIndexing`). Shared English helpers that
mirror pages reuse must not set `noIndex` for a mirror. A new mirror locale
needs the same layout. Editor hosts and the editor and auth paths stay
disallowed by `robots.txt` and `X-Robots-Tag` as before.

**Sitemaps and robots.** A mirror host's `/sitemap.xml` lists its indexable
pages that the English sitemap also lists (low-priority substances, chemical
class, group view, docs and viewer pages are indexable but, as in English, not
listed), each with its hreflang set, and its `/robots.txt` points to that
sitemap. The English sitemap adds the same hreflang set to each English URL
that has an indexable translation or interface page. On 2026-11-29 (local
`next dev` against production, read-only) the zh-Hans sitemap held 9,535 URLs
(7,365 record pages and 2,170 interface pages, 2,115 of them replication
artist pages) in 6.1 MB, ru 9,439, and English 9,755, of which 9,535 carry
alternates. That is far below the 50,000 URL and 50 MB limits, so each is one
file; split it with `generateSitemaps` if a mirror ever passes 40,000 URLs.

**When pages change.** A cached read's tags attach to every page that renders
it. ISR pages read only the page entry, whose tags name one record, so a
completed translation expires that record's mirror pages and its English page
and no other page. The translation worker publishes its target, which expires
those tags (and the mirror paths, plus the English path for effects, reports,
editorial articles and replications); each page regenerates with its new
robots, canonical and hreflang on its next request. The English substance page
has no path in the `article-translation` publication and is expired through the
translation tags it now carries. Without a publication (a direct database
repair, say) the page entry refreshes within 15 minutes and the pages when
their hourly ISR revalidate (`revalidate = 3600`) next regenerates them, so the
worst case is about 75 minutes. The sitemaps render per request, because they
read the request host, and follow the shared set: fresh on the first request
after a translation publication, otherwise within the hour.

**Failures.** If the indexing read fails, no page render throws and nothing
becomes indexable by accident: a mirror page logs the error once and renders
its full content as `noindex, follow` with the English canonical and no
hreflang; an English page logs once and renders without hreflang alternates;
the English sitemap is served without alternates. A mirror sitemap fails the
request (500) instead of serving an empty or partial list as if it were
correct, and crawlers retry it.

**How a page becomes indexable.** The translation worker stores its
paragraphs. Nothing else is needed: no review, deploy, flag or script. If an
English edit leaves more than a tenth of a page's paragraphs (or its title)
without a stored translation, the page drops back to `noindex, follow` once the
entry refreshes and the page regenerates, and returns when the retranslation
lands. Interface pages change state only with a deploy, because the catalog
ships with the build: a catalog build that drops a locale below 99% makes its
interface pages `noindex` in that release, and one that brings it back makes
them indexable again.

**Search console registration (owner only).** Search engines learn about a
mirror only when it is registered. For each mirror host:

1. Google Search Console: add `https://zh.dose.wiki/` (and `ru`) as a URL-prefix
   property or the `dose.wiki` domain property, then submit
   `https://<mirror>/sitemap.xml`.
2. Bing Webmaster Tools: add the site (it can import from Google Search Console)
   and submit the same sitemap.
3. For Chinese, Baidu Search Resource Platform (ziyuan.baidu.com): add
   `https://zh.dose.wiki/`, verify by DNS or file, and submit the sitemap.
   Baidu only lists pages it can fetch from mainland China.

This needs the owner's search engine accounts and DNS access.

## Community proofreading

More native speakers can help without each of them publishing to readers.
Machine translation gives first coverage; proofreaders suggest, and a
translator of the language decides.

- **Who proofreads.** A proofreader is any member whose `memberships` row
  lists the language in `proofreadLocales` (migration `0033`). It is stored and
  re-read like a Translator's `glossaryLocales`, and any managed role can hold
  it. A member invited only to proofread gets the `proofreader` role (untick
  Contributor), which passes only the `proofreader` floor: the proofreading
  tool and their own credit setting, and none of the contributor routes
  (profile, playlists, trip reports, index layouts). An admin grants it from
  People (Permissions, Proofreading languages) or at invite time, where the
  invite carries the language. A language the member already translates is
  dropped from the grant. The approve, page lock and unlock, glossary, style
  guide and run routes refuse every proofreader.
- **Suggesting.** In `/dev/proofreading`, Suggest, a proofreader opens any page
  of any kind in their language, sees each paragraph's English and the wording
  readers see now, and proposes a replacement with an optional note.
  `POST /api/dev/translation-suggestions` (`action: "create"`) stores it in
  `translationSuggestions` with the English, the wording readers saw and its
  review revision at that moment. It never touches `translationReviewEntries`
  or `translationSegments`, so nothing changes for readers.
- **Limits.** A suggestion may be at most twice the English plus 80
  characters. HTML, images and bracket tags the English does not have are
  stripped before saving, and the stripped pieces are listed to the
  translator. The text must pass the same blocking checks as machine output
  (`validateSegment`): numbers, dates, citation markers, link targets, markup,
  placeholders and script. A refusal names the failing check; for a date it
  quotes the date that is not real or does not match the English. A suggestion that changes a number or unit relative
  to what readers see is flagged; in a dosage, interaction or legality
  paragraph it is refused without a note. Each proofreader may make 60
  suggestions per 24 hours, hold 300 pending, and hold one pending suggestion
  per paragraph.
- **The queue.** Translators of the language and admins see To review in
  `/dev/proofreading`: pending suggestions grouped by page, each with the
  English, the wording readers see now, the proposal as a word-level diff
  against it (character-level for Chinese), the proofreader's credit name or
  "a proofreader" (never a username or email), the note and the flags. The
  queue reads twenty pages per request and loads the translation context once
  for all of them. They accept as is, edit then accept, or decline with a
  reason of 3 to 300 characters.
- **Accepting is a translator's approval.** Accept saves the wording as a
  draft and approves it in one transaction, through `planNarrativeReview`, the
  same path and checks as the translator's own approval, including the glossary
  check with its Fine here exceptions. The wording being accepted, the
  proposal or the translator's edit of it, is checked again first, so a
  suggestion made before a check existed, or an edit that breaks a date or
  number, is refused with `SUGGESTION_FAILS_CHECKS` and nothing changes. If the
  paragraph's English or the
  wording readers see changed since the suggestion was made, the server answers
  `SUGGESTION_STALE` with the new state, and the translator must tick that they
  checked it; the confirmation binds to that exact state. Accepting publishes
  the page like any approval.
- **The proofreader's view.** My suggestions lists each suggestion with its
  outcome, the decline reason, and the approved wording when the translator
  edited it. A pending suggestion can be withdrawn by its proposer only.
- **Equal standing among translators.** When an approval replaces wording that
  another person approved (a paragraph save and approve, Approve and lock page,
  or accepting a suggestion), the earlier wording stays in the paragraph's
  history and `translationApprovalChanges` records both wordings. The earlier
  approver sees it in Waiting as "Another translator changed your wording" and
  closes it with Seen. Nothing is reverted, and neither approval needs the
  other's consent. When the two wordings differ in a glossary rendering, the
  item names the glossary row and its accepted variants, and the translator who
  changed it sees the item too, so both settle it on the glossary row.
- **Opt-in credit.** Credit is off by default. Each member may set a public
  display name in Proofreading, Credit (`/api/dev/translation-credit`); it is
  the only thing published, and turning it off deletes it. It lives in
  `translationCreditNames`, keyed by membership id (no email or username),
  with a unique normalised `name_key`, and lists the languages the member
  approved paragraphs in or had suggestions accepted for. A name is public for
  a language only once it is in that list. Names are refused when they suggest
  staff (dose, wiki, admin, team, translator, editor and their Chinese and
  Russian equivalents), look like a domain or link, match a contributor
  profile's name, key or alias, or differ from a name in use only by case,
  spacing or lookalike characters. Each approval records the approver's
  membership id in `translationReviewEntries.approved_by`.
- **Where names render.** A fully human-reviewed page names the opted-in
  approvers of the paragraphs readers see after the human-reviewed line
  (`article.reviewedBy`). The names never ride on the approved-overlay query:
  `lib/translation/reviewerCredits.ts` reads them in a separate per-language
  `publicDataCache` entry (`translationReviewEntries.approved_by` joined to
  `translationCreditNames`), and only fully reviewed pages read it. The mirror
  About pages list opted-in contributors of that language
  (`translationCredits.community`) from a second cached read. If either read
  fails because the table, a column or the SELECT grant is missing, the page
  renders without names and the server logs it once; any other failure
  surfaces as an error. Both entries carry the
  `data-public:translation-credits` tag. Saving or clearing a credit name,
  a ban, and a role change that removes every language publish the
  `translation-credits` target, which expires only that tag, so reviewed pages
  and About pages show the change on their next render. A new approval by an
  opted-in translator reaches the name list within the 15-minute cache window.
- **Removing a name.** A ban, or a role change that leaves the member no
  translation and no proofreading language, deletes their credit name. An
  admin can clear any member's name from the member's page in People
  (Translation credit, Clear name). Deleting a membership cascades to its
  name.
- **Promotion.** In People, a member with proofreading history shows a
  Proofreading record per language: accepted, edited then accepted, declined
  and waiting. Make translator adds the Translator role for that language,
  after the usual confirmation.

Rollout: migration `0033` adds three tables, five indexes, a nullable
`proofreadLocales` column on `memberships` and `inviteCodes`, the nullable
`approved_by` column on `translationReviewEntries`, and backfills
`approved_by` from each current approval's latest approve history row. It ships
with `0030` through `0032` and `0034`; follow
[Release rollout for migrations 0030 to 0034](#release-rollout-for-migrations-0030-to-0034).
An editor deployed before the migration fails approvals, because they write
`approved_by`. A public build deployed before the grant renders pages without
reviewer names and logs once.

## Release rollout for migrations 0030 to 0034

Segment stamps (`0030`), page reviews (`0031`), consistency checks (`0032`),
community proofreading (`0033`) and worker spend (`0034`) ship as one release.
A rehearsal on a copy of production data validated this order. Every step
that writes to production needs its own human approval and the ceremony in
[data-credentials.md](data-credentials.md); a passing dry run or preflight is
not that approval. The queries below are read-only. Angle-bracket names stand
for the real database, branch and roles, which this document does not name.

1. **Backup.** Take a branch backup before any DDL:
   `pscale backup create <database> <branch> --name pre-0030-0034`.
   Verify: `pscale backup list <database> <branch> --format json` shows the
   backup with `state` `success`.
2. **Apply `0030` to `0034` in one run** with the temporary migration role
   (`bun run postgres:migrate`, plan first, then `--write
   --confirm-write=postgres-migrate`). Their journal `when` values increase
   strictly, and `drizzle-kit migrate` skips any migration older than the last
   one applied, so never apply them one release at a time out of order.
   Verify: the plan rerun lists nothing pending, and

   ```sql
   SELECT count(*) FROM drizzle.__drizzle_migrations;
   SELECT to_regclass('public."translationRecordSegments"') IS NOT NULL AS stamps,
          to_regclass('public."translationPageReviews"') IS NOT NULL AS reviews,
          to_regclass('public."translationCheckRuns"') IS NOT NULL AS checks,
          to_regclass('public."translationSuggestions"') IS NOT NULL AS proofreading,
          EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_name = 'translationWorkerRuns' AND column_name = 'usage_by_run') AS spend;
   ```

   returns five more migrations than before and `true` in every column.
3. **Grant privileges in the same session**, while the temporary role still
   owns the new tables. Grant exact lists, never `ALL`:

   ```sql
   GRANT INSERT, UPDATE, DELETE ON
     "translationRecordSegments", "translationSegmentBackfills",
     "translationPageReviews", "translationPageReviewHistory",
     "translationCheckFindings", "translationSuggestions",
     "translationApprovalChanges", "translationCreditNames"
     TO "<editor runtime role>";
   GRANT INSERT, UPDATE ON "translationCheckRuns" TO "<editor runtime role>";
   GRANT USAGE ON SEQUENCE "translationSuggestions_id_seq",
     "translationApprovalChanges_id_seq" TO "<editor runtime role>";
   ```

   The public runtime role and the read-only role the release build uses
   (`POSTGRES_POOLED_READONLY_URL`) need `SELECT` on `translationCreditNames`
   when they do not already read every table; they get no write grant.
   Verify:

   ```sql
   SELECT grantee, table_name, string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privileges
   FROM information_schema.role_table_grants
   WHERE table_name IN ('translationRecordSegments', 'translationSegmentBackfills',
     'translationPageReviews', 'translationPageReviewHistory', 'translationCheckFindings',
     'translationCheckRuns', 'translationSuggestions', 'translationApprovalChanges',
     'translationCreditNames')
   GROUP BY grantee, table_name ORDER BY grantee, table_name;
   SELECT has_sequence_privilege('<editor runtime role>', 'public."translationSuggestions_id_seq"', 'USAGE'),
          has_sequence_privilege('<editor runtime role>', 'public."translationApprovalChanges_id_seq"', 'USAGE');
   ```

   lists exactly the privileges above for the editor runtime role and `true`
   twice. Without the sequence grant a suggestion or an approval change fails
   to insert.
4. **Localization preflight** for both surfaces, each with that surface's
   runtime credential: `bun run deploy:localization-preflight --surface
   editor` and `--surface public`. Verify: the last line of each is
   `"check":"language-runtime-preflight","ok":true` with no `failures`. The
   editor check also fails on an unexpected privilege, which is how a grant of
   `ALL` shows up.
5. **Delete the temporary migration role** with the table owner as successor
   (`pscale role delete <database> <branch> <temporary role> --successor
   <table owner>`), then rerun the editor preflight from step 4, because
   ownership moved. Verify:

   ```sql
   SELECT count(*) FROM pg_roles WHERE rolname = '<temporary role>';
   SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND tableowner <> '<table owner>';
   ```

   both return `0`, and the editor preflight again ends `"ok":true`.
6. **Drain the old workers, then deploy the editor, before the backfill.**
   Let any translation run finish, then release the editor build. The new editor is safe before the backfill: its
   approval guard refuses glossary, gloss and style-guide approvals as a
   storage upgrade while unstamped current rows exist, so unstamped rows stay
   protected. The old editor has no guard, which is why it must not run past
   the migration longer than needed. Verify the drain with

   ```sql
   SELECT count(*) FROM "translationWorkerLeases"
   WHERE "expires_at" > (extract(epoch FROM now()) * 1000)::bigint;
   ```

   returning `0` (no worker holds a live lease; `live-mirror.ts status` shows
   the same), and
   the deploy with the deployment's own evidence (its deployment id and the
   commit it serves), never with a local build.
7. **Backfill**, `bun run translate:segment-stamps -- --locale=all --target
   ...`: the dry run first, review it, then the write with
   `--confirm-plan=<planDigest>` and the ceremony. If it exits with status 2 (a
   record changed under the run and stayed superseded after the in-run retry),
   rerun it the same way. Verify:

   ```sql
   SELECT "locale", "language_version", "records", "completed_at" FROM "translationSegmentBackfills" ORDER BY "locale";
   ```

   has one row per language with stored translations, and a further dry run
   prints `Guard ... no unstamped current rows remain; approvals are open` for
   each language and reports almost nothing to write.
8. **Approvals resume by themselves.** Nothing to switch: the guard is
   computed from the stored rows. Verify: a translator's glossary approval no
   longer answers "Translation storage upgrade in progress".
9. **Deploy the public and Effect Index builds** at any time after step 4.
   They read no table the editor writes for the first time here, apart from
   the credit names, which degrade to no names until the grant exists.
   Verify with each deployment's own evidence.
10. **Interface catalog build.** Run the report mode,
    `translate:ui --locale=<code> --live-copy --report`, then the online build
    and its review, as in step 5 of
    [Adding a language](#adding-a-language). It calls the model and needs its
    own approval.

Rolling the editor back is safe only until the first glossary or style-guide
approval under the new code. That approval changes the language digest, and
the old editor judges every row by that digest alone, so after it every
stored row would read stale to the old editor and its workers would
retranslate the whole language. After that point, fix forward.

Out of order:
- Deploying the editor before step 2 makes the new reads and writes fail
  loudly; approvals fail because they write `approved_by`.
- Skipping step 3 or deploying before it makes suggestions, approval changes,
  page locks, check runs and record links fail to write; the preflight in
  step 4 names each missing privilege.
- Running the backfill before the editor deploy also works, but any approval
  in the old editor until the deploy changes the language digest, and rows old
  workers write after it read stale (cost, not wrong text). Rerun the
  backfill after the deploy in that case.
- A public build deployed before the `translationCreditNames` grant renders
  pages without reviewer names and logs once.

## Deferred GT inputs

The `gt-next` package dependency is intentionally deferred (the `gt` package
and `gt.config.json` are already gone). The current locale mirrors do not import
it or use GT at runtime, and `knip.config.js` ignores it for that reason. Keep it
until its intended integration or retirement and source/provenance requirements
are resolved. Its presence does not mean GT serves production.

## Shape

| Piece | Where |
| --- | --- |
| Host to locale, route prefix, localized paths | `lib/next/localeHostPolicy.ts` (`zh.dose.wiki` to `zh-Hans`, `/zh`) |
| Request routing | `src/middleware.ts`: mirror-host paths in the public corpus rewrite to `/zh/...` (the query string survives, so `/search?q=` keeps its query); paths outside it rewrite to `/zh/unroutable/missing` with a 404 status; `/zh/...` on any other host is a real 404. The root `not-found.tsx` must never read request APIs (that turned every static mirror route dynamic and crashed it) |
| Pages and record kinds | Inspect `src/app/zh/`, `lib/translation/liveTranslation.ts` and `scripts/translation/corpora.mjs` for the selected route/kind. Preserve identity fields; translate only the declared text projection. |
| Reads | `lib/translation/localizedRecords.ts` (cached `getLocalizedPublic*`), consumed by `lib/next/routeLoaders.*`; contributor localization projects each profile to `{slug, bio}` so names, roles, links, and identity fields stay canonical. The substance page's related-report rail localizes in `src/app/_components/public-routes/SubstanceTripReportsSection.tsx`. Effect names printed beside replications (showcase chips and captions, the permalink's "Represents" line, the `/api/replications/showcase?locale=` long tail) go through `getLocalizedEffectNames`, which reads the effect record's own `name` segment so the chip always matches the localized article. |
| Store | `lib/postgres/schema.runtime.ts` owns segments, jobs, rejections and reviewed glossary tables; inspect migrations before releasing a schema-dependent reader. |
| Triggers and worker | Publication delivery and `src/app/api/cron/translation-refresh/route.ts` own durable jobs; inspect their current implementations and `vercel.json` rather than assuming a cached schedule or retry count. |
| UI chrome | `src/i18n/` (`t`, `msg`, `useT`) resolving `content/i18n/messages/zh-Hans.json`, built by `scripts/translation/ui-catalog.ts` from every `t()`/`msg()` literal plus copy blocks, About sections, index labels, changelog field labels, and the glossary. Missing key renders English |
| Article notice | `src/features/article/components/MachineTranslationNotice.tsx` (props `locale`, `englishUrl`) renders the contextual message `article.machineTranslationNotice` from that locale's catalog. Until a compile carries the key, the server renders the locale's entry in `src/i18n/uiMessageSeeds.ts`; a locale with neither renders the English definition, never another translation. Translated copy must keep the `[label]({{englishUrl}})` link or the notice falls back to English. The optional `review` prop (page review state from `lib/translation/pageReview.ts`, computed by `localizeRecord` and carried by `loadSubstanceRoute`) swaps in `article.humanReviewedNotice` when every paragraph has a current approval, or appends `article.paragraphsReviewed` when some do |
| Global chrome | `src/i18n/client.tsx` derives the locale from the matched `/zh` route tree during SSR and from `zh.dose.wiki` in the browser. The host fallback keeps the sticky header and footer Chinese even if a client transition temporarily exposes an English route tree before middleware rewrites the next document request |
| Page titles and descriptions | `lib/next/publicSite.ts` `buildPublicPageMetadata` translates the page name through the request locale (`src/i18n/requestLocale.ts`), so every mirror `generateMetadata` calls `setRequestLocale` before it loads anything. Template text in titles, descriptions, image alt text and JSON-LD (`src/utils/seo/structuredData.ts` takes a `translate` argument) goes through `t`/`msg` with `{{placeholders}}`, never string concatenation. English descriptions keep the old rule: under 50 characters they get the "Explore related ..." sentence, over 180 they are cut at a space. Other locales count each CJK character as two, pad only with that sentence's translation (no translation, no padding), join with `。` and no space in Chinese, and cut Chinese at a sentence end, or at a clause mark followed by `…` |

A segment that fails a blocking check in `scripts/translation/validate.mjs` is not
stored: English remains visible and the rejection stays explicit. That validator
owns numeric, citation-marker, markup, script, placeholder and punctuation rules. Rejection is
not successful translation coverage; use the current worker's bounded retry contract.
Two output checks target Chinese copy:

- `REPEATED_PUNCTUATION` **blocks**. It fires on two or more adjacent full-width
  marks from `，。、；：！？` (such as `，，`) unless the source carries the same
  repetition (`?!` rendered `？！`). The unit retries with a note and, if it
  still fails, keeps its English. Existing stored or catalog text is not
  rewritten: an online `ui-catalog.ts` compile stops on a catalog entry that
  fails it (the current 2-benzylpiperidine entry does) until a retranslation
  replaces it.
- `LEFTOVER_LATIN` is a **non-blocking** review finding for zh-Hans. It lists
  English words of four or more letters left in output that has Chinese in it
  (`details.leftoverLatin`). It skips protected syntax (citation markers,
  placeholders, link targets, URLs, email addresses, file paths, code spans,
  HTML tags, identifiers with a digit or an inner dot), parenthetical glosses
  (prompt rule 11), approved glossary renderings kept in Latin (matched with
  the shared term matcher, so `Phenidate -> Phenidate` covers "phenidates"),
  names the locale rules keep in Latin (`isLatinName` in `locales.mjs`:
  acronyms, inner capitals, and capitalized words the source also
  capitalizes), and caller-supplied `latinNames` such as substance slugs.
  `findLeftoverLatin` and `findRepeatedPunctuation` are exported for
  review surfaces that scan stored targets.

The QA packet (`repeatedPunctuation`, `nonBlockingNotes.leftoverLatin`), the
coverage report (per record kind and page, over stored targets), and
`glossary-audit.mjs` (PUNCTUATION and ENGLISH sections) count both codes.
A provider failure is not a rejection. An authorization, credit or unknown-model
refusal, or a retryable failure that outlasts the engine's transport retries,
throws `TranslationTransportError` (defect code `TRANSPORT_FAILURE`) out of
`translateBatchWithRetries()`. The job fails and retries under its backoff, no
rejection row is written, and the worker log carries the code and status.

### Durable refresh and rollout

`lib/translation/segmentStore.ts` owns enqueue and lease completion. `requested_at`
is a monotonic bigint generation, not just a wall-clock timestamp: re-enqueue uses
`GREATEST(now, previous + 1)`. A claim binds generation, `claimed_at` and attempt;
completion and failure compare all three under a row lock and reject stale workers.

A failed job sets `next_attempt_at` (migration `0023`) and is not claimed again
before it: the delay starts at 150 seconds, doubles per failure up to one hour,
and gains up to 20% jitter, so the five attempts span more than 30 minutes and a
short provider outage cannot exhaust a record. A run budget abort after the
record stored segments gives back its attempt and stays due. Re-enqueueing a
record clears the delay. Once a bulk run settles, an admin can press "Retry
failed pages" on the Glossary tab's progress card: the run's exhausted jobs get
fresh attempts in the same run, and nothing else in the queue changes.

Before signed publication dispatch, the publication-delivery cron atomically
enqueues locale work and records a receipt for that publication generation.
Replay preserves that receipt instead of resetting newer work; enqueue failure
leaves delivery pending. Cache-only refresh does not enqueue new translation work.
See [the publication boundary](../architecture/runtime-and-data.md#editor-save-article-flow).

The five-minute translation-refresh cron remains the one-record incremental lane
for editorial freshness. Operator-started main translations and glossary
retranslations receive a stable `run_id` and `mode=bulk`; the separate
translation-bulk cron can process up to 100 of those records every minute,
claiming them eight at a time. Each run first checks whether any job is due
(`hasClaimableTranslationJobs`); an empty or fully exhausted queue costs one
read instead of 100 claim updates. Each lane
holds its own database lease, so invocations of one lane never overlap and
editorial refreshes keep running while a bulk campaign holds a bulk lease. The
incremental mode has one lane (`glm-5.3-flash:incremental`). The bulk mode has
two (`glm-5.3-flash:bulk`, `glm-5.3-flash:bulk:2`): a cron invocation takes the
first free one, so two bulk runs can work side by side, each in its own
invocation. The 100-request GLM 5.3 Flash
ceiling is split by `TRANSLATION_REQUEST_QUOTA` in
`lib/translation/requestPool.ts`: 90 for bulk, 8 for incremental (the refresh
cron's own concurrency), and 2 for the admin-started fluency review, including
retries. The bulk share is divided evenly between the bulk lanes (45 each), so
the cap holds across the lanes and processes. A run loads the glossary, the
glosses, and the style guide once per locale and the contributor profiles
once, then reuses them for every job requested before that load. A job
requested later, or within five seconds before it, makes the run load them
again, so a job enqueued after a glossary approval or a profile edit never
runs on what was loaded before it. Workers from before
the split used one shared lease key; drain them before rollout so old and new
leases never run side by side.
Both workers propagate
cancellation through `lib/translation/liveTranslation.ts` and
`scripts/translation/engine.mjs` to the provider request.

Each bulk run shares one wave (`lib/translation/translationWave.ts`) and one
segment writer. Its jobs queue accepted segments, and the writer commits them
one transaction at a time, coalescing whatever queued meanwhile, so a wave
holds one pool connection and the global publication-index lock at most once
at a time. A segment hash that two jobs in the wave need, for the same locale
and segment stamp, is requested once; the other job waits for that result. A
job requested after a glossary approval computes a new stamp for the segments
that use the term, so it requests those segments itself rather than waiting on
a translation made under the older glossary. The incremental lane still writes each record's segments
itself.

Every worker invocation writes one `translationWorkerRuns` row (migration
`0022`): mode, whether it held the lease, claimed, completed, failed and
exhausted counts, token usage, duration and the first error. A run that lost
the lease records `lease_held = false` instead of looking idle. Each mode prunes
its own rows older than 14 days. `readLatestTranslationWorkerRuns()` returns the
newest row per mode; the read-only SQL is
`SELECT DISTINCT ON ("mode") * FROM "translationWorkerRuns" ORDER BY "mode", "started_at" DESC`.
Both bulk lanes record `mode = 'bulk'`, so this shows one of two concurrent bulk
runs. To see both, list recent rows:
`SELECT * FROM "translationWorkerRuns" WHERE "mode" = 'bulk' ORDER BY "started_at" DESC LIMIT 6`.
`cache_pending` counts completed records whose public delivery was handed to the
publication outbox. Job failures log `[translation-worker] job:failed` and a
failed local cache expiry logs `[translation-worker] cache:local-failed`, each
with locale, slug, mode and message.
Provider failures are `OpenRouterChatError` instances carrying `status` and
`retryable`.

Migration `0034` adds `segments_sent` (segments the run sent to the model,
after wave sharing) and `usage_by_run` (tokens, requests and segments per bulk
`run_id`), so spend can be read per run and per segment. Rows written before it
have neither.

A provider answer of HTTP 402 (insufficient credits, a spent key limit or
budget, or a full in-flight budget) stops the run: it claims nothing more,
releases every job it holds with its attempt given back and its error and
backoff left as they were, logs `[translation-worker] job:released`, and records
"Stopped: the model provider reports insufficient credits" as the run's first
error, replacing any earlier one. The next cron run tries again, so adding
credits resumes the queue with no attempt lost. The operator command
`live-mirror.ts run` does the same: on a 402 it releases the job it was on and
every other job it had claimed, and stops. Each write-mode `run` that processed
a job or stopped on credits records a `translationWorkerRuns` row with
`mode = 'operator'` and `lease_held = false`, so its tokens count in the spend
figures and its credit stop shows on the Runs card.

One test, `isInsufficientCredits` in `lib/translation/providerBalance.ts`,
decides "this error is insufficient credits" for the translation worker, the
operator run loop and the consistency model check. It looks for HTTP 402 in
`status` or `providerStatus` on the error and its causes. The Runs card and
`status` show the most recent credit stop that still applies, from any of the
three. A worker or operator stop applies while its lane has jobs due and has
not completed a job since; an operator stop is cleared by a later incremental
worker completion and the other way round. A model check stop applies until a
later check run finishes, or a new run of the same language and check starts.

A segment counts toward `segments_sent` once its request returns, so a run cut
short by a timeout, an abort or a 402 does not count segments that never got an
answer. Tokens of every request, answered or not, are counted, so tokens per
segment errs high.

Within a record, accepted segments are written as soon as their answer is
validated, not when the whole request batch is done. A segment that fails a
blocking check is retried on its own, through the same request pool as every
other request, so the retries of different segments run side by side and never
hold back the accepted segments of their batch. A worker run passes its run
deadline to the engine: a retry starts only when the previous attempt for that
segment would still fit before the deadline. Otherwise the segment is deferred:
nothing is stored for it, no rejection row is written, and the job fails so a
later run retries it (see [Retrying failed pages](#retrying-failed-pages) for
how attempts are counted). Only a segment that uses all twelve attempts is
rejected. A record whose run is cut off anyway keeps every segment already
written, gives back its attempt, and the next claim sends only what is still
missing.

Accepted segments complete their record job without waiting for public
delivery. The completion transaction enqueues the record's public surfaces into
the publication outbox (`lib/next/publicationOutbox.ts`), the same queue
editorial writes use, and `/api/cron/publication-delivery` dispatches them under
the outbox's one attempt cap, lease, backoff and dead letter. The row already
carries its `translation-queue` receipt, so delivery never asks for the
translation it came from; it lands on a pending editorial row without one only
when that commit's locale work is still owed. Public delivery never consumes a
model attempt. The worker itself only expires the editor deployment's caches.
The `translationCacheJobs` table (migrations `0019`, `0024`) is retired: nothing
reads or writes it. Before rollout, drain it with the old worker or note its
remaining rows; after rollout they are inert, and a record they named reaches
the Public Hosts on its next completion or editorial write. A segment that remains
rejected after the engine's bounded retries stays English and is recorded, while
the record completes with terminal rejection detail instead of becoming an
unclaimable pending job. The Glossary tab polls the newest enqueue generation
and separates active, completed, completed-with-rejections and legacy exhausted
counts.

Migrations `0017` through `0019` add run identity and terminal status, lane-safe
job keys, the shared worker lease, and the since-retired translation-cache jobs. Apply all
three in order before releasing either worker or the progress reader. Drain old
requests, cron workers and operator binaries
before rollout: an old worker can complete unconditionally and defeat the new
lease check. Preserve job/outbox history; repair of already-missed work requires
its own bounded approved plan.

## Finding what is still English

Two read-only lenses in `scripts/translation/mirror-coverage.ts` write JSON
reports and exit 1 when coverage is missing. Neither lens authorizes a write.

```bash
# Store lens. Use an explicit isolated or separately authorized read target.
DATA_BACKEND=postgres DATA_WRITES_FROZEN=1 bun --preload ./scripts/postgres/preload-server-only.ts scripts/translation/mirror-coverage.ts store --target "$TARGET_POSTGRES_URL"
DATA_BACKEND=postgres DATA_WRITES_FROZEN=1 bun --preload ./scripts/postgres/preload-server-only.ts scripts/translation/mirror-coverage.ts store --target "$TARGET_POSTGRES_URL" --kind report --verbose
# Render lens against the mirror host.
bun scripts/translation/mirror-coverage.ts render --paths /,/substances,/reports,/replications,/2c-b --verbose
bun scripts/translation/mirror-coverage.ts render --base http://localhost:3100 --paths /reports
```

The store lens finds segments that were never translated or were rejected
(with defect codes). The render lens finds what the store cannot see: chrome
that bypasses `t()`, pages with no mirror route, record fields the corpus
excludes, translations stored but not incorporated by some loader, and stale
ISR pages. A Latin line that is itself a catalog key with a differing
translation is reported as `[catalog]`: the translation exists and a component
rendered the key raw, which is a code bug however short the line (this is how
the raw class labels on effect-page substance panels were caught). Other
lines of one to three words with no sentence punctuation are reported
separately as name-like; they are mostly substance, artist, and sponsor names
and are expected. Run the render lens after every deploy and the store lens
after every bulk write.

Labels that arrive as data (index category and class names, section titles,
stored roles, reagent descriptions) are translated inside the shared component
that renders them, never by the caller: `CategoryGrid` translates group and
section names for every page that mounts it. A caller-side `t()` map covers
one route and leaves the next one English.

## Client message packs

Server components translate through the full catalogs in
`src/i18n/serverMessages.ts`. Client components never import a full catalog.
They read compact packs from `src/i18n/packs/<locale>.<pack>.generated.json`:

- `core`, loaded by `ChineseMessagesProvider` or `RussianMessagesProvider` on
  every mirror page. It holds the keys of the document chrome (header, footer,
  search, appearance, error and not-found pages), the shared vocabulary
  (glossary terms, classification and chemical class labels, field labels,
  `UI_MESSAGE_DEFINITIONS`), and live copy text that matches no local copy block.
- One pack per route family (`routeMessagePack` in
  `src/i18n/routeMessagePacks.ts` maps the mirror path to `home`, `article`,
  `effects`, `indexes`, `replications`, `reports`, `glossary`, `docs` or
  `site`). `LocaleRouteMessages` in each mirror layout loads it as its own
  chunk, merges it over `core`, and is preloaded during server rendering.

`scripts/translation/ui-client-packs.ts` (`bun run translate:ui:packs --write`)
walks the imports from each mirror page and layout. A pack takes every string
literal in modules reached through a client boundary, every literal in server
modules except direct `t()` arguments, the copy blocks those modules name, and
the data families their consumers reach. Every catalog build that writes
regenerates the packs; `verify:checkout` fails if they are stale, and
`scripts/translation/ui-client-packs.test.ts` checks that no client module
imports a full catalog and that every client `t()`/`msg()` literal on a mirror
route is in `core` or that route's pack. A string that reaches a client `t()`
only through runtime data must belong to a family the generator assigns.

## Compact publication indexes

The Chinese articles index reads `localizedPublicationIndexes`, joined to
canonical publication identity, order and visibility. It does not fetch narrative
bodies. The projection uses the same stored hash overlay and VCode reconciliation
as article details, including English fallback for missing translations.

Migrations `0012` and `0013` add the projection, producer state and invalidation
triggers. Publication writes and `writeTranslations` rebuild affected metadata
inside their transaction: a publication write rebuilds only that publication's
rows, and a segment write rebuilds only the rows whose dependency hashes include
a written segment. Only the backfill command rebuilds the whole dirty backlog.
Missing or dirty metadata is an explicit readiness error, not permission to hide
an article or load full bodies in an index read.

`bun run translate:publication-index -- --dry-run` prepares the bounded
`zh-Hans` non-blog backfill with the explicit target and remote guards from the
credentials runbook. Applying it additionally requires the reviewed plan digest,
admin identity, scoped token, private recovery journal and separately approved
operator-write classification. The command is not production-allowlisted merely
because its guards exist.

Before enabling the compact reader, replace and drain old publication and
translation producers, then complete a final backfill/readiness check. Direct
SQL/import writes leave dirty metadata and require the approved backfill.
Rollback must restore old public readers before restoring old producers.

### Localized publication-index cutover

Migrations `0012_localized_publication_indexes` and
`0013_localized_publication_index_triggers` introduce a producer/read-model
dependency. Review their generated SQL and the
`translate:publication-index` dry-run before any production mutation.

1. Rehearse migrations, projection parity and concurrent publication locally.
2. Apply only the approved additive migrations through `postgres:migrate`.
   Confirm runtime ownership/privileges and the exact backfill classification.
3. Replace the editor publication/translation producers before switching public
   readers. Drain old requests and cron workers, and keep old operator binaries
   stopped through cutover.
4. Complete the reviewed backfill and confirm every published article has clean
   metadata. Do not infer readiness from a previously cached index document.
5. Build and inspect the production-target public artifacts, including the
   Chinese index and the real Worker-rendition withdrawal canary, before aliasing.

If rollback is required, restore public reader aliases before old producer
aliases. Under the same writer barrier, disable only this feature's four
invalidation/locking triggers before old producers resume; otherwise they can
strand dirty metadata or recreate the old lock-order inversion. Retain the
projection tables and recovery journal. Trigger deactivation is a separately
reviewed, non-destructive rollback action, not a general safety bypass.

The 2026-09-14 withdrawal-cache rollback retained migrations 0012 and 0013
and the nine metadata rows while temporarily disabling the four feature
triggers. `WITHDRAWAL-REPAIR-1` subsequently applied generated migration
`0014_restore_localized_publication_index_triggers` and refreshed all nine rows
under the frozen editor barrier. Its producer is
`scripts/postgres/localizedPublicationIndexTriggers.ts` with `--restore`.
Future restoration episodes require a new generated, versioned migration;
never rewrite applied SQL or rerun 0013. The same four-trigger disable remains
the non-destructive rollback, with tables, migration history, and recovery
records retained. Media release gates are documented in
[replication media delivery](replication-media-delivery.md).

## Operator script

`scripts/translation/live-mirror.ts` uses the deployed flat
`translationSegments` hash overlay and the Postgres write ceremony in
[data-credentials.md](data-credentials.md). Read-only inspection still
requires an explicit target:

```bash
DATA_BACKEND=postgres DATA_WRITES_FROZEN=1 bun --preload ./scripts/postgres/preload-server-only.ts scripts/translation/live-mirror.ts status --target "$TARGET_POSTGRES_URL"
```

`status` also prints spend: tokens, requests, segments sent and an estimated
cost for the newest run of each lane, the last 24 hours across languages, and
the five most recent bulk `run_id`s. Costs use the list prices in
`scripts/translation/model-pricing.mjs`, the one price table for every
translation command. The provider invoice is authoritative; cached prompt
tokens bill lower, so the estimate is an upper bound. The Runs progress card in
the Glossary tab shows the same figures for its run to admins. Both it and
`status` show the most recent credit stop from the worker, the operator run
loop or a model check, for as long as it applies (see the worker runs section
above), however old it is, including a stop in which every claimed job was
released.

`enqueue --all` (with or without `--bulk`) and `enqueue --reapply` first count
the segments the worker would send to the model. Paragraphs a human approved
are not counted, because the worker never sends them. A bulk run skips locked
pages, so they are not counted. A per-kind `enqueue --all` queues locked pages,
but on them the worker sends only missing or re-apply-marked paragraphs, so
only those count. Once the language's backfill marker
(`translationSegmentBackfills`) exists, the count is one aggregate query over
the page-to-segment links (`translationRecordSegments`) and the stored
segments. A segment counts as stale when the cached per-segment stamp
currency report says so, the same report the progress card uses. Only pages
with no links yet, such as a page published since the last run, are read,
and above 300 such pages the count falls back to reading every public record.
The re-apply estimate in the workbench ("Every page" and one kind of page)
takes its pages from the record census once the marker exists: every public
page with translatable text, the same pages the re-apply itself plans. A public
page without any segment has no links and no units, so it is skipped. A page
with links that match its census digest is counted from the links. A page with
translatable text but no links, such as one published since the last run, and a
page whose links no longer match its text are read from the public source, and
the read replaces that page's links in the count. Above 300 such pages the
estimate takes every public record, as before. Without a marker it reads every
public record, as before. A re-apply counts its
plan exactly: every machine paragraph in scope, without locked pages and the
paragraphs they show unless `--include-locked` is given. The count
multiplies them by tokens per segment measured over the last 7 days of worker
runs (or by the default recorded from the 2026-11-28 full rerun when fewer than
200 segments were measured), and prints the estimate, the cost of retranslating
every segment, and the provider balance. The balance is the lowest of the
account credits (`GET /api/v1/credits`), the key's credit limit and its
effective budget (`GET /api/v1/key`), read with `OPENROUTER_API_KEY`; the key is
never printed. Both endpoints answer an ordinary inference key; no management
key is needed (checked on 2026-11-29 with an ordinary key of the account, which
returned all three figures). A write refuses to queue when the balance is below
the estimate or cannot be read, unless `--allow-low-balance` is given. The
workbench's Start main translation and Re-apply actions show the same estimate
and balance before they queue (`GET` on `enqueue-all` and on `reapply`), and
their `POST` refuses with `TRANSLATION_BALANCE_LOW` unless the admin ticks the
override (`allowLowBalance: true`). The
override is for an exception, such as a balance topped up seconds ago; with the
normal key the balance reads, so a routine run never needs it. A dry run reports
what it would refuse.

The workbench's "Start main translation" (admins only) runs the same check on
the server with the deployment's own `OPENROUTER_API_KEY` before it queues. It
shows the segment count, the estimate and the balance in the confirmation, and
when the balance is below the estimate or unreadable it queues only if the
admin ticks the override; the server repeats the check on the queue request and
refuses with `TRANSLATION_BALANCE_LOW` otherwise. Counting the segments reads
every public record, so the estimate takes a while; the corpus count is reused
for ten minutes within one server instance. Neither the key nor the balance
reaches a non-admin.

Add `--allow-remote` only for a separately authorized non-local target.
Every command reports only by default, and `status` never writes. A write
by `import`, `backfill`, `enqueue`, `run`, or `stale` repeats the reviewed
report under `DATA_BACKEND=postgres` with `--write`,
`--confirm-write=live-mirror-<command>` (for example
`--confirm-write=live-mirror-enqueue`; `enqueue --reapply` takes
`--confirm-write=live-mirror-reapply`), and
`--expected-deployment=<host/database>`. The script refuses before connecting
when any of these is missing or wrong, or while `DATA_WRITES_FROZEN` is set.
`--write` alone is not authorization: the owner approves each production
write as described in the credentials runbook.

`enqueue --all --bulk` queues the same main run as the workbench's "Run the
main translation again": every public record of every kind, in bulk mode
under one run ID, for the editor's bulk worker, which also signals the public
caches. Like the workbench it refuses while the language has no approved
glossary or still has draft terms. `--confirm-drafts=<n>`, naming the exact
number of waiting drafts, runs it with the approved wording only.

`bun run translate:glosses` seeds `translationGlossaryTerms` from
`data/i18n/glossary/glosses/*.json`. It reports the pending glosses by
default. A write adds `--write --confirm-write=load-glosses
--expected-deployment=<host/database>` under the same ceremony, and `--force`
also overwrites glosses that already exist.

`status` prints the language digest, current and stale counts, how many rows
carry a segment stamp, how many are current only under the language digest
and wait for the stamp backfill, whether approvals are refused for that
reason, and whether pages come from the record map.

`stale` replays every stale row directly, without queueing records. Its dry
run prints the stale, held and sent counts and a cost estimate from the shared
price source before anything is sent.

A change to the term matcher itself (such as the prose-only, letter-case and
longest-term rules) changes the terms matched for some stored paragraphs. Their
stamps then differ, so exactly those paragraphs become stale; nothing is queued
or sent by the deploy. Pages republished later retranslate their own stale
paragraphs as usual. To refresh the rest at once, run `stale` (dry run first)
for each language; it sends only stale rows, never missing ones.

Migration `0035` (the `match_case` column) must be applied before an editor
that reads the column is deployed. This order is mandatory: the glossary read
names the column, so an editor deployed first fails every glossary read, and
translation jobs claimed in that window use up their attempts and end as
failed instead of waiting.
`stale --term` first forces the rows that mention the term stale (`Matched
rows  29 mentioning "Entactogen"` on 2026-09-12), then replays them with the
other stale rows.

`enqueue --term=<term>` queues, in one bulk run, only the records whose stale
segments mention the term. The `/dev/glossary` workbench's **Retranslate** (in
the admin Runs drawer in Articles) does the same for the pending terms. Neither
marks anything stale: a segment is stale when its stamp says so. Until the
stamp backfill has recorded the language both fall back to rescanning the
public records.

`enqueue --reapply` forces a re-apply: `--slug=<slug> --kind=<kind>` for one
record, `--all --kind=<kind>` for one kind, `--all --bulk` for every kind. It
marks every machine segment in scope stale and queues the records in one bulk
run; human-approved text is untouched. Without `--write` it prints the record
and segment counts. Each action records a request, not completion. Source
coverage and queue state are reported separately.

The semantic source-unit, concept-registry, artifact-generation, checkpoint,
and semantic-store migration/import commands are deferred. Production has no
compatible semantic schema or reviewed-data importer, so these are not
operator commands in this release.

The legacy `translate:glossary` command's production drafting branch is closed.
`scripts/translation/build-glossary.mjs` does not expose the central target,
confirmation and write controls. Do not invent unsupported flags or treat
`DATA_BACKEND=postgres` as authorization. Reopening requires reviewed source,
guard and production-allowlist ownership. Its count/export modes are read-only
descriptions, not automatically authorized remote reads: verify their client and
target behavior first. Local model artifacts may be prepared for the separate
guarded importer below; approved editor review remains a distinct role-gated path.

### Importing generated glossary drafts

`translate:glossary:import-drafts` imports explicitly selected local model artifacts
into the editor review queue. Inspect the locale registry and artifact set for
supported locales. It does not activate public mirrors, approve terms, or enqueue translation jobs. Every
existing row, including an existing draft, is preserved.

```bash
DATA_BACKEND=postgres DATA_WRITES_FROZEN=1 \
  bun run translate:glossary:import-drafts -- \
  --locales <approved-comma-separated-locales> \
  --dry-run --allow-remote
```

Select locales from the source registry and the exact approved artifact plan.
Set `TARGET_POSTGRES_URL` explicitly and `POSTGRES_IMPORT_CONFIRM` to its host
as described in the credentials runbook. The plan reports file hashes,
existing-row and missing-key digests, counts, and `planDigest`. After owner
approval, the write invocation replaces `--dry-run` with `--write` and adds
`--confirm-write=import-glossary-drafts`, `--expected-deployment=<host/database>`,
`--confirm-plan=<planDigest>`, `--actor-email=<registered-admin>`, and
`--recovery-out=<new-file.jsonl>`. It requires the scoped
`DATA_ADMIN_TOKEN_EDITOR_ARTICLE_WRITE` credential and an open write gate;
there is no legacy-token fallback. Do not reopen a production freeze without
separate authorization.

The importer validates all inputs before a single insert-only transaction.
Rows retain `status=draft`, `source=model`, and empty review metadata. A
changed plan or concurrent insert aborts the transaction. The private recovery
journal records exact inserted postimages; separately approved rollback must
match those postimages so subsequent human reviews are never removed. Verify
stored rows against the journal and rerun the dry-run after importing.
Deploy the expanded locale registry to the editor before opening newly
supported languages there; the JSON files alone are not runtime data.

For a new kind, corpus change or validator fix, inspect `live-mirror.ts` for the
appropriate bounded backfill versus per-record enqueue path. Operator/import
writes may bypass application enqueueing; their separately approved plan must
include locale coverage reconciliation. Do not infer completion from old counts
or durations.

After a UI string change, inspect `scripts/translation/ui-catalog.ts` and its
package command. Review generated catalog changes through the producer-owned
workflow; remote reads and provider/model calls retain their own authorization.
Run the build with `--report` first: it lists every string the build would send
to the model and why (a glossary rename recorded in
`src/i18n/catalogProvenance/<locale>.json`, a changed declared source, or a
missing entry) and makes no model call. A glossary row that merely appears in a
string is advisory and never re-queues it. A model output that drops a
placeholder, ICU argument, link, number or date marker, or leaves a link label in
English, keeps the previous text and is reported. The rules are in the
[translation workbench runbook](../workflows/translation-workbench.md#waiting-for-glossary-refresh).

## Deployment requirements

- `dosewiki-admin` carries `OPENROUTER_API_KEY`, `CRON_SECRET`, and
  `DATA_BACKEND=postgres`. Put a spend cap on the key. The public and Effect
  Index projects never carry the key.
- Vercel invokes crons on the deployment URL, not a custom domain. The admin
  project's Deployment Protection is therefore `preview` only (production
  deployment URLs open; the app's own session gate still applies), and
  `src/middleware.ts` lets the service cron GETs through the host gate. With
  protection on `all_except_custom_domains` every cron on the project silently
  never ran (2026-01 to 2026-09-11).
- Production builds must run with `DATA_BACKEND=postgres`, or the prerendered
  mirror pages ship with English titles; a local `bun run build` needs it
  too before a mirror smoke.
- The mirror calls the shared `getStaticSubstanceParams` loader in
  `lib/next/staticParams.ts` with its locale, and `lib/next/prerenderPolicy.ts`
  answers with an empty tier list: no mirror substance article is prerendered.
  Each renders on its first request with the translation overlay and is held
  by the hourly ISR cache, so the required post-deploy warm in
  [deployment](deployment.md#build-and-release-sequence) is what puts the
  mirror in front of a reader warm. Route files under `src/app/zh/` own other
  static/dynamic choices. During an authorized build, verify the actual output
  with `bun run build:census` rather than copying a page count. Mirror pages
  use a locale constant, never request APIs that make static paths dynamic.
- When warming after an authorized release, inspect the `mirror:warm` package
  command for current bounds, path filters and target options. Verify canonical
  responses and run both coverage lenses; elapsed time and a historical warm
  duration do not establish rendered coverage.
- `zh.dose.wiki` is a domain on the public project (DNS CNAME like `www`) and
  is listed in `lib/next/publicHostPolicy.ts`.

## Known gaps

- The mirror chrome is only as current as the committed catalog; a Copy Studio
  or About edit reaches the mirror in English until the catalog is rebuilt and
  deployed.
- Clip titles and descriptions translate; the credit line, artist name, and
  rights fields stay as written (attribution). Citation titles, reagent colour
  chains, open-data samples, and the JSON preview on About are English by design.
- The pipeline's supported locales are owned by `scripts/translation/locales.mjs`;
  public activation is owned separately by `lib/next/localeHostPolicy.ts`. Inspect
  operator and coverage implementations for locale restrictions before expansion.
- Russian uses the same stored overlays and English fallback as Chinese.
  `live-mirror.ts`, `mirror-coverage.ts`, `ui-catalog.ts`, and
  `backfill-publication-index.ts` accept `--locale`; their default remains
  `zh-Hans`. Domain readiness is separate from completed translation jobs.
- The editorial article index (`localizedPublicationIndexes`) builds titles and
  short descriptions from machine rows, so an approved title shows on the
  article page but not yet in the article list.
- The page-key match in the public approval read scans the language's
  approvals on each render. An expression index on the page key, in a later
  numbered migration, would make it an index lookup once approvals number in
  the tens of thousands.
- Coverage stale counts on a locked page describe the hidden machine rows
  under approved paragraphs, but a new or changed paragraph on a locked page
  shows readers its machine translation, so a stale count there is visible.
- A suggestion covers one paragraph. Proofreaders cannot yet suggest glossary
  terms, interface text or translator's notes, and the queue has no
  per-page bulk accept.
- Accepted suggestions of a member who later turns credit on count toward the
  About listing, but the page reviewer line names approvers only, not
  proofreaders.
- A style-guide approval made from the workstation
  (`translate:style-guide:apply`) does not queue a consistency check; start
  one from the Style guide view.
- Dismissed and applied findings are kept. Nothing prunes them yet.
- A retranslation queued from a finding uses the same model, so a systematic
  error can come back. Scrambled dates are now repaired or rejected before
  they are stored; for other errors the finding returns marked "Retranslation
  did not fix this".

## Adding a language

Work through these in order. Each step names where it is checked, so a second
mirror follows the same path as the first. Nothing here authorizes a production
write; every write step keeps its own ceremony in
[data credentials](data-credentials.md).

1. **Registry and routes.** Add the language to
   `content/i18n/localeRegistry.json` (host, path prefix, HTML language,
   formatting locale, coverage policy) and to `LOCALES` in
   `scripts/translation/locales.mjs` with its script gate, length band and
   register notes. The host list (`LIVE_LOCALES` in
   `lib/next/localeHostPolicy.ts`, `PUBLIC_HOSTS`) derives from the registry.
   Add `ROOT_ROUTE_SEGMENTS` in `lib/next/publicRouteAvailability.ts`, mirror
   every route under `src/app/zh/**` under the new prefix, and name the locale
   in `lib/next/prerenderPolicy.ts` (typecheck fails until you do; the answer
   is on demand, so the mirror adds no pages to the build). Add the language to
   `UI_LOCALES` and `CATALOGS` in `src/i18n/messages.ts` and the host to the
   post-deploy warm command in the deployment runbook. Release the registry to
   the editor as well, so publications enqueue the language's jobs and expire
   its cache paths.
2. **Translator account and role.** An admin invites a native speaker with the
   Translator checkbox and the new language in its glossary languages, as in
   [the workbench runbook](../workflows/translation-workbench.md). Translator
   scope is per language; Editor alone grants no translation access. Plan for
   two translators who review each other's glossary choices blind with equal
   weight, as zh-Hans did.
3. **Glossary seed.** Prepare model drafts as local artifacts and import them
   with `translate:glossary:import-drafts` (see
   [importing generated glossary drafts](#importing-generated-glossary-drafts)).
   The translators review every term in `/dev/glossary` until no drafts remain;
   the main run refuses to start while drafts exist. Mark ordinary interface
   words (Other, Sources, Media) label-only where the translator agrees, so the
   interface catalog does not treat their mentions in prose as disagreements.
4. **Style guide.** The translators write the language's style guide in the
   workbench and approve it. Every request carries the approved guide; a later
   change does not rewrite stored text by itself.
5. **Interface catalog.** First run the report mode,
   `translate:ui --locale=<code> --live-copy --report`, against an authorized
   read target. It calls no model and writes nothing, and lists every string
   the build would re-queue and why. Expect zero or near zero re-queued (the
   missing strings it lists are new, not re-queues); a large count means
   something is wrong with the catalog provenance, so stop and find out why
   before building. Then build `content/i18n/messages/<locale>.json` with the
   online `translate:ui --locale=<code> --live-copy --write`, read every
   changed string before committing (see
   [the interface catalog review rule](../workflows/translation-workbench.md#waiting-for-glossary-refresh)),
   and have the translators approve the short labels in the UI labels list.
   Add the locale to `CLIENT_MESSAGE_LOCALES` in
   `src/i18n/routeMessagePacks.ts`, give it a core provider and route pack
   loaders in `src/i18n/LocaleRouteMessages.tsx`, mount `LocaleRouteMessages`
   in its mirror layout, and run `translate:ui:packs --write`.
6. **First bulk run, with a cost estimate.** Before queuing, run the dry run of
   `live-mirror.ts enqueue --all --bulk --locale=<code>` and read its segment
   count. For scale: the full zh-Hans rerun on 2026-11-28 sent 38,061 segments
   for about 31M prompt and 5.4M completion tokens, about 7.3 USD at list price
   (`scripts/translation/model-pricing.mjs`). Check the provider balance covers
   at least twice the estimate, then queue the run (or "Start main translation"
   in the Runs drawer) and follow it on the Runs card. Afterwards run both
   coverage lenses and the guarded publication-index backfill with
   `--locale <code>`; confirm `readLocalizedPublicationIndex` succeeds.
7. **Review targets.** Proofreading starts from the **Progress** section of the
   Articles view, which counts reviewed, fully machine-translated, partly
   translated and flagged pages and
   paragraphs per kind and lists what to review next (high-priority substances
   first, starting with dosage and interactions, then effects). Set the first
   target as every effect page and every high-priority substance fully
   reviewed, then normal-priority substances.
8. **Indexing policy.** A translated record page is indexable once at least
   90% of its paragraphs and its title are translated, reviewed or not, and
   the interface pages once the locale's catalog is at least 99% translated;
   see [Search indexing and agent access](#search-indexing-and-agent-access).
   The new mirror's sitemap, hreflang pairs and robots follow automatically
   from its first bulk run and its first catalog build. Its route files must
   call `setRequestLocale` in every `generateMetadata`.
9. **Domain and search consoles.** Add the domain to the public Vercel project,
   verify it serves the mirror, then register the host with the search consoles
   that matter for the language: Google Search Console and Bing Webmaster Tools
   for every language, plus Baidu Webmaster Tools for Chinese and Yandex
   Webmaster for Russian. Submit the mirror's `/sitemap.xml`.

### Russian: state on 2026-11-28

Observed from the checkout and read-only production queries:

- **Routes and host.** `ru` is in the locale registry with host `ru.dose.wiki`
  and prefix `/ru`. `src/app/ru/` has the same 32 page routes as `src/app/zh/`,
  and `lib/next/prerenderPolicy.ts` renders them on demand. The host answers
  with `lang="ru"` pages marked `noindex, follow`, like the Chinese mirror.
- **Interface catalog.** `content/i18n/messages/ru.json` has 2,594 entries
  (zh-Hans has 2,645). Its record in `src/i18n/catalogPublication.json` is an
  offline build (`offline-unverified`), so it has not been checked against
  current approvals or built with `--live-copy`.
- **Glossary.** 693 approved terms and no drafts (zh-Hans: 697).
- **Style guide.** None approved for `ru`.
- **Translators.** One account carries `ru` in its glossary languages; no
  Russian narrative reviews exist, so no Russian page is human-reviewed.
- **Content.** 40,894 Russian segments are stored, all on the current Russian
  prompt version, last written 2026-10-28. The main run left 114 jobs open and
  364 completed with rejected segments, which still show English. The compact
  publication index has 9 clean rows, as for zh-Hans.
- **Not done.** Steps 2 (a second translator), 4, 5 (online catalog build and
  review), 7, and 9 above. Step 8 needs no separate action: the indexing rule
  covers Russian from the release that ships it.

### Russian: failed pages on 2026-11-29

Read-only production data: 114 `ru` jobs had exhausted their attempts (106 from
the September bulk run, 8 incremental), 364 more had finished with rejected
segments, and `translationRejections` held 1,705 `ru` rows and none for
zh-Hans. Almost every rejection was a legality citation (a statute name, its
section and its `[cite:...]` markers), and 1,686 of the 1,705 carried
`UNTRANSLATED`.

- **The untranslated check could not be satisfied.** For languages without the
  Chinese script gate it compared Latin words of the source with the
  translation, counting the citation markers and statute names that the prompt
  requires to stay in Latin script. Replaying the 1,705 sources with their
  stored zh-Hans translations as a stand-in for a faithful translation (Han runs
  replaced by Cyrillic), the old check rejected all of them and the current
  check rejects none. The check now follows the locale's `script` in
  `scripts/translation/locales.mjs`. For Cyrillic, Arabic, Devanagari, Japanese
  and Korean, a source with translatable English prose must come back with at
  least one word in that script that the source does not already contain. For
  Latin-script languages, a copy identical to the source is rejected, and so is a
  longer source whose prose words are more than 90% carried over. Translatable
  prose means an English function word plus a lowercase prose word, a short
  predicate such as "Listed in" or "Similar to", or, outside citation context
  (a `[cite:...]` marker, a section sign, or a word such as Act, Schedule,
  Convention or List), any plain word of four or more letters. Copied syntax
  (citation markers, link targets, placeholders, URLs, markup) never counts. So a
  source that is only a statute title, a citation, a drug name or a number stays
  passable in Latin script. Of the 375 stored `ru` sources over 40 characters
  that the first version of this check let through when copied unchanged, 31
  still pass: 29 statute, convention or registry titles that the prompt keeps in
  Latin script, and 2 artwork titles. 32 stored `ru` translations would fail it
  if they were produced again, all titles of artworks, videos or songs kept in
  English; zh-Hans translates the same titles.
- **Why the pages timed out.** Each rejected segment was retried up to eleven
  times, one segment after another, inside its batch, and nothing in the batch
  was stored until all retries ended. Legality-heavy pages (on average 154
  segments, 29 missing) kept exceeding the 200 second run budget with nothing
  stored, so each run spent an attempt. Chinese passed the same segments on the
  first try. The engine now stores segments as they pass and stops retrying at
  the run deadline (see [Durable refresh and rollout](#durable-refresh-and-rollout)).
- **Glossary misses.** Exact matching ignored Russian case endings: 43,243 of
  51,426 glossary checks over the stored `ru` rows missed, 21,640 with the
  inflection rule (20,697 where a check folds case). Most remaining misses are
  ordinary-word rows (High, Visual, Low, Drug, Other) that the Russian
  translators can mark label only.

After the fix is deployed, `live-mirror.ts enqueue --retry-failed --locale=ru`
(see [Retrying failed pages](#retrying-failed-pages)) queues the 360 affected
pages; on 2026-11-29 its dry run counted 3,941 segments to send, about 0.77 USD
at list price.

The interface catalog (2,640 entries, the same key set as its source inventory)
had one mechanical defect: the "Browse all replications" link used ICU plural
syntax, which `formatMessage` does not support, so every language showed the raw
pattern. It now uses `{{count}}`, with seeds for zh-Hans and ru.

The catalog build of 2026-11-30 translated the Russian link labels that had
been left in English (names, addresses and licence titles stay in Latin) and
reworded every Russian string that put a count variable directly before a noun
into a count-neutral form ("Работ: {{count}}", "Статьи о веществах
({{count}})", "(всего {{count}})"), because `formatMessage` has no plural
forms. Keep that form for new Russian strings. One count stays outside the
catalog's reach: `GlossaryUsageDisclosure.tsx` prints a number before the
"matching source locations" label, so its Russian noun agrees only with some
counts until the component puts the number after a label.
