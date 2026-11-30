# Locale mirrors (zh.dose.wiki and ru.dose.wiki)

Machine-translated mirrors of dose.wiki for readers who share the
language, kept out of search engines page by page until a person has reviewed
the page (see [Search indexing and agent access](#search-indexing-and-agent-access)). One subdomain per locale. The route registry includes Simplified
Chinese and Russian. A new mirror needs its catalog, compact publication index,
production build, and verified domain binding before it can serve readers.

The translator review UI and release checks are documented in the
[translation workbench runbook](../workflows/translation-workbench.md).

## What it is and is not

- **Not a parallel database.** There is no Chinese copy of any record. The
  store is an overlay: `translationSegments(locale, hash, source, target,
  model, prompt_version, segment_version, glossary_terms)` keyed by a content
  hash of each English leaf. A page
  render segments the live English record exactly as the batch pipeline does,
  looks up the hashes, and splices the stored targets over a clone. A hash the
  store lacks renders in English. Identical English anywhere in the corpus is
  one row.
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
retry still fits before the deadline. The first estimate is the batch's latency
divided by its segment count; after that it is the segment's own last retry. A
segment that runs out of time this way is deferred, not rejected: nothing is
stored for it and no rejection row is written. The worker then fails the job
instead of completing it. If the run stored at least one segment of the record,
the job counts as progressed: its attempt is given back and the next run sends
only the still missing segments at once. If it stored nothing, the attempt is
spent and the usual retry delay applies. So a record ends within its number of
missing segments plus five runs: each progressed run stores at least one more
segment, and at most five runs in a row can make no progress before the job is
exhausted. A segment that uses all twelve attempts inside the deadline is still
rejected, and the record completes with terminal rejection detail. A record
whose run is cut off anyway keeps every segment already written, gives back its
attempt, and the next claim sends only what is still missing.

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
pattern. It now uses `{{count}}`, with seeds for zh-Hans and ru. A native
speaker still needs to read 24 link labels left in English inside Russian
sentences where zh-Hans translates them (for example "How substance articles
are made", "ego death", "licensing terms") and sentences that put a count next
to a noun ("{{reviewed}} из {{total}} абзацев"), because `formatMessage` has no
plural forms.
