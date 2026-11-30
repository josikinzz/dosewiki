# Translation workbench

The `/dev/glossary` workbench separates terminology review, exact UI wording,
source coverage, and publication evidence. Its locale capability is independent
of the editor role. Every read and write checks the assigned locale on the server.

## Layout: Terms, Waiting, Suggestions, Interface text, Articles, Style guide

One tab strip, **Workbench view**, sits under a labeled **Language** picker
that names each language in its own script (for example "Deutsch (German)");
a Translator with one assigned language sees it as a fact rather than a
picker. Its six tabs, in order, are **Terms**, **Waiting**, **Suggestions**,
**Interface text**, **Articles**, and **Style guide** (`workbenchSections.tsx`).
They map onto four internal views: **Terms**, **Interface text**, and **Style
guide** are the Words view's lists (`terms`, `labels`, `style`), **Waiting** is
the Inbox view (`inbox` in links and code), **Suggestions** is the Suggestions
view, and **Articles** is the Pages view.
Tabs carry counts when they are known (items in Waiting and Suggestions, terms
and interface text still needing a person), and every view stays mounted once
opened, so switching never drops typed work.

The workbench opens on Terms unless a deep link (below) names another view.
Terms opens with its categories closed and all review states included.

- **Waiting** is a triage workspace: the items that need a person on the left,
  the item under review on the right with its English, the wording readers
  see, and what the check found, and a decision dock with **Accept**, **Fine
  here**, **Edit** and **Skip** (key caps on each). See
  [Waiting](#waiting). When nothing waits it says **All clear** and
  folds away what it checked.
- **Suggestions** is the queue of what readers of the public glossary suggested
  for this language. Marking one resolved changes no wording. To use a
  suggestion, open its term and edit it there.
- **Terms** starts with the language's review progress: how many terms are
  approved, unreviewed, and live but never checked, with one bar. **Continue
  reviewing** opens the first category (in site order) with work left and
  focuses its first row needing review. When every term is reviewed, the same
  place says what happens next, and an admin gets **Open Runs**. Below it,
  the categories sit in a column (search with `/`, the four review states with
  their counts, a **More** menu with **Export CSV**, **Import CSV**, and
  (admin-only) **Draft missing terms**, then one row per category with its
  progress) and the open category fills the pane beside it: its name and
  counts, its own **Approve all** and **Confirm all**, and the rows, the
  English on the left and the translation on the right. Inside an open
  category the rows are grouped by concept family (see
  [Concept families](#concept-families)). Opening a category
  closes the previous one. Search lists matching terms across categories, each
  category with its own bulk actions, and says where matches hide when the
  status filter empties it. A dock at the bottom of the pane holds the result
  of a whole-list write (a bulk approval, an import, a draft run) and what is
  running.
- **Interface text** holds the UI labels. It shares the search with Terms, so
  a search carries across both.
- **Articles** has six sections: **Reader** (the article reader, see
  [Paragraph review on every kind of page](#paragraph-review-on-every-kind-of-page)), **Progress**
  (how much a person has reviewed and what to review next, see
  [Review progress](#review-progress)), **Coverage**
  (per-page coverage and the release evidence import), **Recent changes**
  (recorded automatic changes, grouped by day), and **Reactions** (reactions
  and website readiness). Admins also
  see **Runs** with the latest run's progress and every control that calls
  the model for a whole locale: start the main translation, **Retranslate**
  pending terms, **Re-apply** (one page, one kind, or everything), and retry
  failed pages; their results show in Runs. A
  Translator without admin sees no run controls.
- **Style guide** holds the locale's style guide, with its save actions in a
  dock and its history beside it.

Articles and Waiting show a status line with stored translation counts and run
progress. Terms keeps those operational counts out of the terminology workflow.
The header says how the two saves differ in one line (the tool's own save
sentence), which the write freeze replaces with "Writes are paused." A refused
write reads as the freeze ("Writes are paused, so that was not saved."), and a
revision conflict on a term offers **Load the latest version**, which asks
first when the row holds typed wording and keeps every other row's wording.

One collapsed **Status legend** defines, with the pill each panel shows, the states every panel names: Machine,
Draft, Live, never checked, Human approved, Source changed, and Re-check. Inside
it the workbench says once: "Approved here is not yet deployed; Coverage in
Articles shows what has been released." Panels do not repeat that approval,
compilation, or processing is not publication; the release evidence itself
(the Coverage section's publication status and rendered route evidence, and
website readiness) sits in Articles.

Review history sits in a drawer on each item: **History** on a glossary row, a
UI label, and an open article paragraph.

Glossary wording survives search, category changes, and view changes within
the open workbench, including an **Edit** from Waiting, which opens its place in the
workbench without reloading the page. Unsaved wording retains its original
revision for conflict detection. It does not survive a browser reload, so
leaving or reloading the page with unsaved term or interface text wording asks
first. View, category, search, and
status selections update the URL. `translationCategory` selects a category;
`translationStatus` selects `all`, `draft`, `unchecked`, or `approved`.

The glossary list loads without usage links. **Where it is used** loads source
locations only when opened. `includeUsage=1` explicitly requests the complete
usage payload; normal entry, saves, and progress polls omit that work.

Deep links keep working across the layout change. `translationView=inbox`,
`suggestions`, `words`, and `pages` name the internal views; with `words`, `translationWords=terms`,
`labels`, or `style` opens that list (so `translationWords=style` opens the
style guide). Older values map onto them: `glossary`
(with `translationTerm`) and `labels` (with `translationLabel`) open Terms or
Interface text, searched to the term or label; `narrative`, `progress`, `coverage`, and
`changes` open Articles, on the Progress, Coverage or Recent changes section for
the latter three; `translationReview=article` (with `translationSlug`,
`translationSegment`, `translationVersion`, or `translationNote`) opens the
article reader in Articles. `parseWorkbenchDeepLink` in
`lib/translation/reviewInboxTypes.ts` owns the mapping.

### Words the workbench uses

Translators see one vocabulary. A glossary row's columns are **Term**,
**Type**, **Translation**, **Status**, and **Written by** (Machine, A person,
or Older import). Reviewer names stay in History. The review states are **Unreviewed**
(a saved draft, "Draft (unreviewed)" in the legend), **Live, never checked**,
and **Approved**, and every count uses those words. Languages are named in
their own script with the English name beside it. Model, run, prompt, and
revision numbers stay out of Waiting and the article editor; hovering the
Machine label shows them.

Every field and passage in the language under review carries that language's
`lang` and `dir="auto"`, so spellcheck, screen reader voice, and right-to-left
text follow the translation rather than the English interface. A glossary
definition stays part of its edit button's accessible name. Row results and
page notices are announced through live regions that stay mounted.

## Review and history

Glossary terms and interface text keep drafts and approval apart. On a glossary
row, each state has one main action: an edited row offers **Save and
approve**, which saves the wording as a draft and then approves exactly the
revision that save produced; a clean draft offers **Approve**; live, never
checked wording offers **Confirm**. **Save draft** stays beside it whenever
there is something to save, and Enter only ever saves a draft. After a plain
save, focus stays on that row's **Approve**; after an approval, it moves to the
next row needing review. A row's result is announced on the row itself.
Saving a correction retains the effective approved wording. Approving
requires the revision that the reviewer actually saw. A conflicting update must
be reloaded and reviewed again. Restoring history creates another draft; it never
publishes an old revision immediately.

`translationReviewEntries` holds the latest draft and approved snapshots.
`translationReviewHistory` appends the action, before/after snapshots, actor,
reason, and revision in the same transaction. Translator-facing screens (term
history, paragraph and page history, page locks, the style guide history,
interface text history and translator's notes history) show an actor's
translation credit name when that member chose one for the language, "You" for
the viewer, and otherwise a role and a short tag derived from the membership
id, such as "Translator 3f2a" (`lib/translation/actorLabels.ts`). Only admins
receive email addresses. Glossary rows sent to the workbench no longer carry
`reviewed_by`. CSV imports create drafts even
when a CSV status says approved. Machine drafting
cannot overwrite human drafts or reviewed entries. The effective glossary table
continues to supply approved terminology to article translation.

### Correction reasons and the glossary check

The article reader and UI labels editors ask why a correction was made. Save draft
needs one of four reason chips, **Fluency**, **Terminology**, **Accuracy**, or
**Local addition**, plus an optional note. History stores the reason as
`{ kind, note }` (kind `fluency`, `terminology`, `accuracy`, or `local`) in the
`reason` column as a versioned JSON object. Rows written before this change hold
free text and read as `{ kind: "unspecified", note }`. A plain-text reason from
an older caller, such as Accept in Waiting or batch label approval, is still accepted
and stored as plain text. Above the open glossary
category, "Approvals here are recorded as **Terminology** changes" sets the
reason kind (Terminology by default) recorded with every Approve and Confirm
made there, in place of the fixed "Glossary review".

Every correction save runs a glossary check on the server, through the shared
term matcher (`scripts/translation/term-match.mjs`). If the English mentions an
approved term and the correction contains neither its rendering nor any of its
accepted variants, the save is
refused with `409 GLOSSARY_CONFLICT` and a `conflicts` list naming each term. The
editor runs the same check while the reviewer types and shows, for example,
"This sentence mentions Replication (体验再现). Your wording does not use it."
When the term has accepted variants the message names them too, for example
"This sentence mentions Euphoria (欣快感, or 欣快, 愉悦感). Your wording uses none
of them." Any one of them satisfies the check. A term marked **Label only** is
checked only when the English text is exactly that term, so a sentence that
merely contains the word is never flagged for it. The check offers two choices:

- **Fine here** adds the term to the save's `glossaryExceptions`. The server
  saves and records the exception in that history row. It applies to that
  segment or label only.
- **Update the glossary** opens a glossary draft prefilled with the term and its
  current rendering. **Save glossary draft** goes through the glossary's own
  draft save (`/api/dev/translation-glossary/edit`). It never approves. The new
  rendering waits in Words like any other draft. The draft keeps the term's
  accepted variants, usage note, source and label only setting as they are;
  change those in Terms.

With the Terminology chip chosen, **Propose glossary change** opens the same
draft form for any glossary term the sentence mentions. Batch approval of short
labels does not run the check; its grid has no place to record an exception.

### Glossary review states

Every glossary row is in exactly one of three states. The summary line counts
each one, and each has its own status filter.

- **Draft** (filter *Unreviewed*): a proposed rendering. It reaches no prompt,
  catalog, or public glossary until a person approves that exact revision.
- **Live, never checked**: approved before review tracking existed (projected
  as `legacy_unverified`). The wording is live: it already drives prompts,
  validation, the UI catalog, and the public glossary. **Confirm** records a
  human approval of the wording exactly as it stands, at the revision the
  reviewer saw, with the actor and a reason in review history. To change it
  instead, edit the rendering and **Save draft**; it becomes a draft and the
  live wording stays until the draft is approved.
- **Approved** (human approved): the newest approval in review history matches
  the live wording and its reviewer.

Confirm writes through the same review mutation as Approve: a stale revision
is refused and writes nothing, the shared-rendering check applies, and the
write freeze, locale assignment, and Translator role all hold. Confirming
leaves the wording, the prompt digest, and the retranslation queue unchanged.
Bulk **Confirm all** on a category header names the exact count and terms in a
dialog first. A category header reads, for
example, "3 drafts, 2 never checked"; its **Approve all** approves the drafts
only, and its **Confirm all** confirms the never-checked rows only.

Each draft row says what approving it would retranslate, for example "Approving
retranslates 21 stored paragraphs on 9 pages; every other paragraph keeps its
translation". The server computes it from the stored
segment stamps and the record map (`GET
/api/dev/translation-glossary/impact?locale=<code>&term=<term>`), and the
approval dialog repeats the total for the terms it approves. A row whose label
only setting changes shows no estimate, because the change alters which text
matches. After approval the server queues exactly those pages in one bulk run
and the success message says how many paragraphs and pages are being
retranslated; only the affected paragraphs go to the model. Until the stamp
backfill has recorded the language, pages come from rescanning the public
records instead of the record map, which gives the same pages more slowly.
If the approval is saved but its retranslation cannot be queued, the message
says so instead: no background run has started, the term stays in the
pending list, and **Retranslate** in Runs queues it.

While the stamp backfill has not yet stamped every stored translation that is
current under the language-wide digest, approving a term, saving a definition,
or approving a style guide is refused with "Translation storage upgrade in
progress, try again shortly". Approving then would mark every unstamped
translation outdated. The refusal ends by itself when the backfill has run.
Saving a definition is refused until every language with stored translations
has been backfilled, because definitions reach every language. Admins see the
languages still waiting in the message; translators see the plain message.
See
[Segment stamps and scoped invalidation](../operations/locale-mirrors.md#segment-stamps-and-scoped-invalidation).

### Term details

Each glossary row can carry four details beside its translation. All four are
optional and belong to one language. Open them with **Term details** under the
translation. The disclosure starts closed; it opens by itself when a waiting
draft changes a detail, or when you change one. While it is closed, the row
shows the accepted variants as small chips, a **Label only** marker, and a
**Note** or **Source** mark when one exists.

- **Accepted variants**: other wordings that are fine in running text, one per
  line. The translation itself stays the standard term, used for labels,
  headings and the glossary page. A term holds at most 8 variants of up to 400
  characters each; the field shows the count as you approach the limit.
- **Usage note**: a short note in the language under review, up to 500
  characters: a definition, a word-building rule, or when a variant fits.
  Reviewers, the translation model and readers of the public glossary see it.
- **Source**: where the wording comes from, such as professional literature,
  community usage, or the Subjective Effect Index's own system. Reviewers and
  readers of the public glossary see it, once approved. It never reaches a
  prompt or an exported pack.
- **Label only**: "Use this wording only where the English text is exactly this
  term. It is not applied to sentences that merely contain the word." Use it for
  a label whose English word also has an everyday meaning, such as Negative,
  Positive, Total, Peak or Strong. A label-only term gives the model no guidance
  for running text, so leave the flag off when sentences should reuse the
  label's wording. A label-only term also sets the interface label that is exactly
  that English text when the catalog is built, whatever the term's kind.

- **Letter case**: when the English must match the term's capitals. Automatic,
  the default, treats a short all-capital abbreviation with no digits (IV, IM,
  SEI, NBOH) as exact case and every other term as any case, so "im Sport" or
  "im not sure" does not count as IM. Choose **Exact case** for a name whose
  capitals matter, or **Any case** when an abbreviation is also written in
  lower case and should still match (for example "25b-nboh"). The hint under
  the field says what Automatic does for that term. Letter case is not sent to
  the model and does not change the term's stamp; it changes which paragraphs
  mention the term, so approving a change makes exactly the paragraphs that
  gain or lose the term out of date. It is disabled while Label only is on.

Every term match skips citation markers, link targets, markup tags, URLs and
placeholders, treats IV as a Roman numeral unless the text is about a route of
administration, and reports only the longest approved term at a position (see
"One term matcher" in [locale mirrors](../operations/locale-mirrors.md)).

Why label only matters: in Simplified Chinese the evidence level Negative is
阴性, the word for a negative test result. Without the flag, every sentence that
mentions "negative effects" was told to use 阴性, and readers saw 阴性效应, a test
result, where the English meant unwanted effects. With the flag, 阴性 is used
for the label Negative itself and nowhere else.

Details are reviewed with the translation. They are part of the same draft:
editing any of them marks the row **Unsaved**, **Save draft** and **Save and
approve** save them with the wording, and the reason chips apply as for a
wording change. A saved draft changes nothing readers or the model see; only
approving that exact revision puts the details in use. While a draft waits over
approved wording, the row's "Readers see" line also names the live details the
draft changes, for example "Readers see: 旅程报告 (no variants)". **Approve
all** lists each term's details change beside its wording ("+ 2 variants,
label only") before you confirm. History shows the details of every revision,
and restoring a revision restores its details too. A revision saved before
details existed has none recorded; restoring one keeps the term's current
details instead of clearing them. An accepted variant cannot contain the `|`
character, which separates variants in the CSV.

A save changes only the details you touched. A detail you leave alone keeps its
current value (the waiting draft's, or else the live row's), so editing the
translation never wipes variants, a note, a source or the flag. To remove a
detail, clear the field or untick the box and save. Search in Terms also
matches accepted variants.

**Export CSV** writes five more columns: `variants` (separated by ` | `),
`usage_note`, `reference` (the source), `label_only` (`true` or empty) and
`match_case` (`exact`, `any`, or empty for automatic).
**Import CSV** reads them when present. The confirmation says which of them the
file carries. For every listed term a present column replaces the value in the
new draft and an empty cell clears it; a column the file does not have leaves
that detail as it is.

### Reviewed plans from the workstation

Two workstation commands read the same plan file, a JSON object
`{ locale, note?, changes: [{ term, current, proposed, reason, variants?, usageNote?, reference?, labelOnly?, replaceDraft? }] }`.
A detail the plan leaves out keeps its current value.

A change with `"current": null`, or no `current`, introduces a new term: one
the code lists (`collectGlossaryTerms`, read against the target) that has no
row in this locale yet. For example
`{ "term": "Dissociation", "current": null, "proposed": "解离", "reason": "Translator request", "usageNote": "Noun only" }`.
The term must use the code's exact spelling and takes the code's kind. Details
it leaves out start empty. A new-term change is refused when the code does not
list the term, when any row already holds it (in any letter case), when a
review entry already exists for it, or when it names `replaceDraft`.

- `translate:glossary:propose-drafts` saves each change as a workbench draft on
  an approved term. It never approves. A term with a waiting draft is refused
  unless `replaceDraft` names that draft's exact wording. For a new term it
  creates the row as an unapproved draft through the same path as **Import
  CSV**, records the actor in review history, and reports the change as
  `create-draft-row` (`totals.createRow`). The row feeds no prompt until it is
  approved.
- `translate:glossary:approve-drafts` approves exactly a reviewed plan, through
  the same review transition as **Approve** in the workbench, so history and
  provenance read as a person's approval. A change is approvable only when the
  live wording still equals `current`, a draft is waiting, and that draft's
  wording and details equal the plan (omitted details carried forward from the
  live row). A new term (`current: null`) is approvable only while its row is
  still an unapproved draft of the kind the code lists, and the waiting draft
  equals the plan; the dry run reports it as `approve-new-term` with `live:
  null`. The same plan file serves both commands. One blocked row refuses the
  whole write, and a draft outside the plan is never touched. `--reason` (up to
  500 characters) is the history note. `replaceDraft` is ignored. The dry run
  also prints the retranslation the approval would queue (stored paragraphs and
  pages). After the commit the write queues those pages in one bulk run through
  the same function as the workbench approval; if queueing fails it prints the
  exact `live-mirror.ts enqueue --term` command and exits with status 2. The
  write is refused while the storage upgrade is in progress (see above).

Each command prints a dry run by default: per term the live wording and details,
what the write would save or put live, blocked rows, and a `planDigest`. The
approve dry run also lists shared renderings with their `collisionConfirmation`.
A write needs the full ceremony in
[data credentials](../operations/data-credentials.md): `DATA_BACKEND=postgres`,
an explicit target, the `editorArticleWrite` admin-intent token, an admin
`--actor-email`, `--confirm-write=<operation>`, `--expected-deployment`,
`--confirm-plan=<planDigest>` and a new `--recovery-out` journal; approve also
needs `--confirm-collisions=<collisionConfirmation>` when renderings would be
shared. The approve digest covers the actor and reason, so pass both to its dry
run. Both run in one serializable transaction under the locale's glossary lock,
verify what they wrote before committing, and roll back on any difference.
Proposing drafts queues nothing. Approving queues the affected pages after the
commit, as described above; run the printed `live-mirror.ts enqueue --term`
command only when that queueing fails.

### Concept families

Inside an open category, rows are grouped into concept families, each with a
small heading and its own count of terms left. Effects follow the Subjective
Effect Index: the families appear in the Index's own order, category then
subcategory (for example "Visual · Distortions", then "Cognitive · Novel
States"), and the category or subcategory term that names a family leads its
group, so you see the heading term before the effects under it. The scales in
Article labels and scales each form a family (Dose tier, Duration stage,
Evidence level and so on), listed in the order the scale defines rather than
alphabetically, so Threshold, Light, Moderate, Strong and Heavy read in that
order. Rows without a family sit in a
final **Other** group; a category with no families at all stays one flat list.

Families are for reading only. **Approve all** and **Confirm all** still act on
the whole category, the category counts are unchanged, and search results stay
one flat list per category. The list request works the families out from the
published effect index (one cached read); if that read fails, the glossary
fails to load with an error rather than showing terms without their families.

### Waiting

The **Waiting** view lists, in one place, everything in the locale that needs a
person. This first slice checks three things: glossary rows that are live but
never checked, UI labels whose English or context changed after a human
approved them, and approved paragraphs on every kind of page whose own English
changed, whose neighbouring English changed, or whose glossary rows changed,
newly match, or were removed since approval ("Glossary changed since
approval", listing each term with its old and new rendering). On a locked
page it also lists every paragraph that no person has approved ("New or
changed paragraph on a locked page"), with the wording readers see now. Items
on a locked page say "locked page". Changed English comes first, then new or
changed paragraphs on locked pages, then re-checks, then glossary changes,
then never-checked terms. Accept on a glossary change keeps the approved
wording and records today's glossary for that paragraph; the glossary check
may ask you to mark a term fine here first. A paragraph whose English changed
shows a word diff of the old and new English and the earlier approved wording;
readers see the machine translation of the new English meanwhile. Accept
approves the earlier wording for the new English, for a change that does not
affect the meaning; otherwise Edit it.

Each item shows the English, the wording readers see now, why it is listed,
and **Accept**, **Edit**, **Skip**. Accept calls the existing mutation at the
revision shown: Confirm for a glossary row, or save the live wording as a draft
and approve that revision for a UI label or article sentence. A stale revision
is refused and writes nothing. An item with no live wording (readers see
English) has no Accept; use Edit. Edit opens the item's existing editor through
its deep link. Skip hides the item for this browser session only. Keys: J and K
move, A accepts, E edits, F marks a finding fine here, S skips.

`GET /api/dev/translation-inbox?locale=<code>&offset=<n>&reason=<reason>`
returns one page of 50 items, the total, and the count per reason; `reason`
narrows the list to one reason (the view's reason filter). It is read-only and
has the same Translator access and locale assignment checks as the rest of the
workbench. Waiting is a read model over the review tables and stored
segments; it adds no approval path.

#### What the checks found

Waiting also lists findings from automated checks and readers, in this
order within the whole list:

1. **Rejected, readers see English** (first): the validator refused every
   attempt and no translation is stored, so readers get the English. The item
   names the defects. A rejection that still has an older stored translation
   is not listed, because readers see that translation.
2. The stale approvals and re-checks above.
3. **Disagrees with the glossary**: a stored translation whose English mentions
   an approved term (the shared term matcher, inflections included, scoped by
   the term's kind) and whose target lacks the rendering. One item per
   sentence and term.
4. **English left in**: the validator's `LEFTOVER_LATIN` finding over stored
   zh-Hans targets.
5. **Model fluency suggestion**, then **Style guide check**: one entry per
   mechanical check of the style guide, with its count and a sample (see
   [Consistency checks](#consistency-checks)).
6. Live, never checked glossary rows.
7. **Reader suggestion** (last): new or in-review suggestions from the public
   glossary feedback queue, read through the existing feedback query.

Findings run the validator over stored targets without reading the public
records: the pages come from the page-to-segment links
(`translationRecordSegments`), the text from the stored segments, and the
glossary terms each paragraph matches from the same per-language term index
the stamp currency report uses. The scan is keyed by the approved glossary and
by one aggregate read of the stored segments, rejections, links and narrative
reviews, so it is rebuilt as soon as any of them changes and reused across
editor instances until then. The shared copy is stored in chunks of 2,000
findings, because a whole scan can exceed the 2 MB item limit of the Next data
cache (ru's was 7 MB on 2026-11-29). A chunk that does not fit or no longer
matches its manifest is not used: that instance runs the scan itself and keeps
it in memory. Only the paragraphs on the page being shown are
read in full. If a paragraph's stored text or rejection changed after the scan,
that finding is left off the page instead of showing the new text beside a
reason computed from the old one; the changed text changes the scan key, so the
next load rescans. Findings list their pages by kind of page, then slug. An article finding's
**Edit** opens the article reader in Articles at that sentence; a glossary finding on
another record kind opens the term; other findings link to the page.

**Fine here** (key F) on a glossary or leftover-English finding records a
`qa-exception` entry in `translationReviewEntries`, with the actor and reason in
`translationReviewHistory`. The key is the locale, the segment hash, the term,
and the revision the reviewer saw: for a glossary finding, the glossary
revision of the approved rendering (when that rendering last changed; a saved
draft or a Confirm does not change it); for leftover English, a digest of the
stored translation. The item stays away until the English (a new hash), the
rendering, or the translation changes. `POST /api/dev/translation-inbox/exception`
refuses a changed revision (409, nothing written), obeys the write freeze
(503), and checks Translator access and locale assignment.

**Resolve** (key A) on a reader suggestion sets its feedback status to
resolved through the existing `/api/glossary-feedback/<id>/status` mutation,
the same one the Suggestions tab uses. To adopt the
reader's wording, use Edit to open the term first.

#### Model fluency suggestions

An admin can press **Review fluency** on the article open in Articles
(`POST /api/dev/translation-fluency { locale, slug }`, admin only, one article
per request). Translators of the language can run the same check over one
page, one kind of page or the whole language from the Style guide view, after
seeing its count and estimated cost (see
[Consistency checks](#consistency-checks)). The model reads the article's English beside the wording readers
see now, section by section (at most 12 requests of about 8,000 characters),
and returns local edits: paragraph, current wording, suggested wording, reason.
Paragraphs whose human approval applies are not sent. Each edit must quote a
span that occurs once, pass the blocking validator, add no number the current
wording lacks, and keep every approved glossary rendering its English mentions
(the correction check in `lib/translation/glossaryConflicts.ts`); anything else
is dropped and counted in the run summary. A second request for the same
article while one runs is refused (409). The write freeze fails closed (503)
before any model request. Requests go through the pipeline's provider client
and the pool's `review` share.

Suggestions are stored as drafts in `translationReviewEntries` under scope
`model-suggestion`, each carrying the model, run id, prompt version, and the
token use of its request; the `run:<slug>` entry's history records every run's
summary; a scoped model run records its totals on its check run instead of
one entry per page. They are listed as **Model fluency suggestion** after the
QA findings. Suggestions now come from every kind of page, and their Edit
opens that page's reader. A suggestion expires, and leaves Waiting, when the sentence's
English or the wording readers see changes. **Accept as draft**
(`POST /api/dev/translation-inbox/suggestion`, Translator and up) saves the
suggested sentence as a narrative draft with reason `{ kind: "fluency" }` and
marks the suggestion resolved in one transaction. It never approves: the draft
waits in Articles. An open correction draft on that sentence, an expired
suggestion, or a changed revision is refused (409).

The prompt includes the locale's approved style guide: its rules and up to five
examples chosen against the article's English, as in the translation prompt.
Drafts never reach it.

Recent changes in Articles reads `translationSegmentHistory`. Automatic article and
gallery replacements retain their previous and next segment snapshots in the
same transaction as the translation write. Entries include their English source,
model, prompt version, time, and links to current source records using that hash.
Those links describe current usage, not an invented historical publication
record. Existing translations acquire history when next changed; earlier
versions cannot be reconstructed retroactively.

Recent changes exports the displayed history page as JSON for recovery and
review. Automatic segment history has no one-click restore action in this
release; restoring that content requires a separately reviewed correction.
Glossary and UI label history support restoration directly as a new draft.

## Contextual UI wording

`src/i18n/uiMessageDefinitions.ts` names contexts that must not share a rendering.
For example, `appearance.light` is independent of the dosage label `Light`, and
`substance.alcohol` (the drink, as a trip report group heading) is independent
of the chemical class `Alcohol`, which follows the approved glossary.
The complete source inventory is generated by `scripts/translation/ui-catalog.ts`
into `src/i18n/uiWorkbenchInventory.generated.json`. Uncategorized entries retain
source-derived legacy IDs until a meaning-specific definition is introduced.
The large inventory is server-only; it does not enter the public client helpers.

The UI labels list shows compiled wording separately from human approval.
Compilation is not evidence that that wording is deployed. Approved UI overrides
are tied to the current source and context. Source changes require a new review.
The compiler uses human-approved UI wording first, applicable approved glossary
terms second, then existing machine translations and baseline seeds. Human
overrides remain authoritative. Drafts do not enter the compiled catalog.

### Waiting for glossary refresh

The compiler checks every longer UI string against the approved glossary with
the shared term matcher, so "Back to replications" and "Tutorials and resources
for replicating ..." both mention Replication. A mention whose rendering the
compiled wording lacks is advisory: it is listed in `qaGlossaryMisses` in
`src/i18n/catalogPublication.json` and the string keeps its wording. Many
glossary rows are ordinary words (Other, Drug, Media, Sources, Artist), and
prose can rightly use another word for them, so a mention alone never sends a
string back to the model.

A string is re-queued for the model only when something it was translated
under has changed. An online build records, per string, the glossary rows that
matched it and their renderings at the time, plus a source digest for declared
messages, in `src/i18n/catalogProvenance/<locale>.json`. On the next build:

- a row whose rendering differs from the recorded one, and which the wording
  does not carry yet, re-queues that string and only that string (a rename);
- a declared message whose English source changed re-queues that message;
- a row that newly matches, or a variant added to a row, is advisory;
- a human-approved UI override, or a label that takes its wording straight
  from the glossary, is never re-queued.

A string with no recorded provenance entry keeps its wording. Its current
renderings are recorded and its mentions are advisory, so a language with no
earlier online build, or a string added by an offline compile, is not sent back
to the model on its first online build. Only a locale that has no provenance
file at all but was last compiled online treats as renamed the rows approved
after that compile (`compiledAt`).

Each model output must keep the source's `{{placeholders}}`, ICU arguments,
Markdown links and their destinations, numbers, and, for zh-Hans, every
month-name date as `N月`, `N日` and `YYYY年`; a multi-word link label returned
in English also fails. A failed output of a re-queued string keeps the previous
wording, is printed under `kept`, stays in `pendingRefresh`, and is re-queued
by the next build. A failed output for a string with no wording still stops the
build, as before.

The **Waiting for glossary refresh** mode of the UI labels list lists the
strings in `pendingRefresh` with their current wording, term, and approved
rendering. **Review** opens a string in the one-at-a-time view, where approving
the current wording takes it off the list. An offline compile reads no
glossary and re-queues nothing; it keeps the previous list and records
`pendingRefreshStatus: "not-refreshed"`, which the view states. It still writes
the provenance file: recorded entries are carried over unchanged, entries for
removed strings are dropped, and a declared message without an entry gets its
source digest. Records compiled
before terms were recorded list bare keys; the view takes their term from
`qaGlossaryMisses` and shows "Not recorded" when none names the key. Leaving the
list requires an online build and a deployment; the list is not evidence of
either.

To see what an online build would send to the model, and why, without calling a
model or writing a file:

```sh
bun run translate:ui -- --locale=zh-Hans --live-copy --report --allow-remote
```

with the same read target settings as a build. It prints each re-queued string
with its reason and a count of advisory mentions per glossary row.

### Short labels

The **Short labels** mode of the UI labels list lists labels of three words or
fewer that are not yet approved, as a dense grid grouped by the first file that
uses them. Tick the rows that read right in context, edit any wording inline,
and press **Approve selected**. Longer strings keep the one-at-a-time card.

`POST /api/dev/translation-workbench/approve-many` takes
`{ locale, items: [{ id, expectedRevision, target }] }`, at most 200 items per
request, and returns one result per item. Each label runs the existing per-label
path in its own transaction: it saves the shown wording as a draft unless that
exact human draft is already saved, then approves that revision. History records
the reviewer and the reason "Batch reviewed in context" for each label. A stale
revision, a validation failure, or a longer label fails only its own row; the
other rows stay approved. The write freeze refuses the whole request. The grid
asks for confirmation, stating the count, before approving more than 200 rows,
and sends larger selections in chunks of 200.

Local deterministic regeneration without database or model access:

```sh
bun run translate:ui -- --offline --write
```

Offline regeneration preserves prior catalog keys and marks the artifact
`offline-unverified`. It cannot incorporate new database approvals or live Copy
Studio content. A release requires the normal Postgres-backed catalog build with
`--live-copy --write`, using the current locale and approved database source.
Online reads require `--target` or `TARGET_POSTGRES_URL`; a non-loopback target
also requires `--allow-remote` and `POSTGRES_IMPORT_CONFIRM` matching its host.
The operator command does not select an ambient application connection.
Do not replace a reviewed production catalog with an offline artifact and claim
that new human corrections were incorporated.

Every build that writes also rewrites `src/i18n/catalogCoverage.generated.json`
(how many inventory keys each locale translates). A mirror's interface pages
are open to search engines while its locale stays at or above 99%; commit the
file with the catalog, or `verify:checkout` fails. See the
[locale mirrors runbook](../operations/locale-mirrors.md#search-indexing-and-agent-access).

Exact contextual labels can use the blocking `EXACT_TRANSLATION_MISMATCH` check.
Prose glossary misses remain review findings because a contextual rendering is
not necessarily wrong. The miss check uses the same term matcher as the prompt,
so plural and inflected English forms of a term count as mentions. In Russian a
rendering also counts when the translation inflects it for case or number (the
approved "Головная боль" is carried by "головную боль"): each word of four or
more letters may replace its nominative ending with a Russian case ending (such
as у, ой, ами or ого), ё and е count as the same letter, only the first letter's
case may differ unless the check folds case, and Latin parts must match exactly.
"Солнце" does not carry "соль" and "дозоре" does not carry "доза". The same Russian rule applies to the workbench correction
check, the Inbox glossary findings, coverage counts and the interface catalog
audit, so a translator's inflected wording is not reported as a disagreement.
Number, citation, markup, and placeholder integrity checks continue to apply. Automated QA does not certify linguistic
or medical accuracy.

## Review progress

Progress (a section of Articles) is visible to Translators for their languages
and to admins. It loads when opened with Coverage. It reads the public records
(it needs every paragraph's section and position), the stored and rejected
segments, and the narrative reviews, and is cached for five minutes per
language and page-lock revision. A glossary change does not invalidate it,
because no Progress count depends on the glossary. It counts, per kind of page:

- paragraphs that are **reviewed** (a person approved the text and the English
  has not changed since), **machine-translated**, or **still English**
  (nothing stored, or rejected);
- pages that are fully reviewed, partly reviewed, fully machine-translated
  (every paragraph has machine text, none reviewed), partly translated (some
  paragraphs machine-translated, the rest still English, none reviewed), or
  still English; pages with no translatable text are left out;
- **flagged** paragraphs and pages: rejected text, or a review whose English
  changed or whose neighbouring text changed (the inbox's "source changed" and
  "recheck" items). Flags overlap the other counts;
- **locked** pages, the same per-kind count Coverage shows. A locked page is
  also counted in its review state, and counts as fully reviewed only when
  every paragraph is.

Progress counts paragraphs per page: a paragraph that appears on several pages
counts once on each, and the summary line says "Paragraphs on pages". The cost
estimate shown before a model run (main translation, Re-apply) counts each
distinct paragraph once, "distinct machine paragraphs", because a repeated
paragraph is translated once. Both screens say so, which is why the estimate's
number is lower than the Progress total.

`lib/translation/translationProgress.ts` owns the rules: `classifyParagraph`
and `classifyPage` decide every state, and `PARAGRAPH_STATES` and
`PAGE_STATES` in `translationCoverageTypes.ts` list them. Which approval
belongs to which paragraph comes from `resolvePageNarratives`, the same
resolver the public page uses.

**Review next** lists pages that are not fully reviewed. The repository
records no readership data, so it ranks by the substance `priority` field and
kind: high-priority substances, effects, normal-priority substances, library
articles, low-priority substances, trip reports, replications, then contributor
profiles. Within a group, pages with more unreviewed dosage and interaction
paragraphs come first. Each row names the sections to start with, dosage and
interactions first, and links to the page's first unreviewed paragraph in the
reader, for every kind of page.

## Coverage and propagation

Coverage (a section of Articles) runs on demand. It counts all six published
record kinds and the current UI source inventory. For a language with a
recorded link backfill (`translationSegmentBackfills`), each page's paragraphs
come from the page-to-segment links. A record census, built from the public
record inventory and cached for five minutes, lists every public page with a
digest of its paragraphs. A public page with no links, or whose links no longer
match that digest, is read from the public source instead, so its paragraphs
still count as missing or stale and the page still appears among the affected
pages. Above 300 such pages, and for every language without a backfill marker,
Coverage reads every public record, as before the links existed. A stored
paragraph is current or stale by its own stamp, judged the same way as the
stamp currency report. The counts are cached for five minutes per language,
prompt version, glossary kinds and page-lock revision; the response includes
the older of the census and link read timestamps. Affected pages are listed by
kind of page, then slug. It counts never-stored segments,
stale translations, recorded rejections, and glossary disagreements. Article
counts use occurrences per record; deduplicated hashes are storage identities.
Affected-page lists are bounded and disclose their total.

Queue counts describe processing separately from source coverage. Enqueueing
records stamps a request time, never a completion time. A new glossary change
made during enqueueing remains pending. Old `retranslated_at` stamps are not
accepted as completion evidence because earlier code stamped them at enqueue.

Each stored segment records the approved glossary rows its English uses and
a stamp over them, so a glossary change makes stale only the segments that use
the changed term. **Retranslate** queues the records whose stale segments
mention the pending terms and marks nothing itself. Like the main run and
**Re-apply**, it first shows the cost estimate and the provider balance, and
refuses to queue on a low or unreadable balance unless the admin ticks the
override. **Re-apply** (admin, in
Runs) is the forced path: it marks every machine segment of one page, one kind,
or every kind stale and queues those pages, so the current glossary and style
guide reach text that is otherwise current. It never changes or resends a
human-approved paragraph, and it leaves locked pages out unless **Include locked
pages** is ticked. Without it, a sentence that a locked page shows in machine
translation is not marked either, even when another page in scope uses the
same sentence, so the locked page reads exactly as before; the result names how
many paragraphs were kept for that reason. Coverage counts locked pages per kind in the **Locked**
column. Rows from before the stamps count as current only under the old
language-wide digest until the stamp backfill runs.

Attribution names, identifiers, URLs, canonical numbers, and explicitly excluded
record fields are not translated. Inventory coverage is distinct from rendered
coverage: route wiring, interactive controls, and cached deployed pages need
browser verification. Missing catalog keys continue to fall back to English.

## Release order and evidence

1. Review and apply additive migrations
   `0020_translation_review_workspace.sql` through the existing guarded
   `postgres:migrate` workflow, first rehearsing against an isolated target.
   They add review and segment-history tables plus `retranslation_requested_at`.
   Schema deployment needs the separate production authority in
   [data credentials](../operations/data-credentials.md).
2. Release the editor code. Review corrections and approve exact revisions.
3. Build the catalog from current approved database data, inspect the diff and
   QA output, then release the public artifact through the existing deployment
   workflow. Enqueue and monitor affected article translations separately.
4. Run the store and rendered coverage lenses in
   [locale mirrors](../operations/locale-mirrors.md), and check the reported public controls:

```sh
bun run translate:verify-release -- --locale zh-Hans --paths /,/replications
```

The release check is read-only. It opens the appearance control, checks the exact
light/dark and gallery labels, and compares the rendered catalog digest with the
local compiled artifact. It writes timestamped evidence under `runs/translation`.
`--base=http://localhost:<port>` selects an isolated preview; the server must
serve the locale at the supplied paths. Its success proves only the specified
rendered surfaces and artifact identity, not every page or translation fidelity.

Keep the additive schema on application rollback. Restore a historical rendering
through a new reviewed draft and rebuild/release the catalog as appropriate.
Do not delete recovery history to roll back a translation.

## Acceptance checks

- Appearance Light and dose Light resolve independently.
- Approved terminology replaces older machine UI wording; human overrides win.
- All inventoried UI entries can be searched and reviewed without rendering the
  entire inventory as inputs at once.
- Draft edits, imported CSV status, and history restoration never imply approval.
- Stale revision, wrong locale, cross-origin mutation, and frozen writes fail.
- Counts include missing source units and never equate an empty queue with
  complete translation, human review, or deployment.
- The route tests under `src/app/api/dev/translation-*` cover role and locale
  checks, origin checks, expected-revision conflicts, and the write freeze.
  The `translation-workbench/approve-many`, `translation-glossary/confirm`,
  and `translation-inbox` tests run against PGlite. No automated test covers
  restore, rollback, queue generation races, segment history, or the reviewer
  interactions in a browser, so check those by hand.

Cantonese activation is outside this release. Choose written language and script
with its reviewers before adding a locale; script conversion alone is not a new
language translation.

## Paragraph review on every kind of page

The reader in Articles shows one public page side by side. **Kind of page**
chooses substance articles, effects, editorial and library articles, trip
reports, replications or contributor profiles; every kind uses the same review
tables, keyed by kind and slug. The list on the left ranks unlocked pages of
that kind with open work. Find searches titles and aliases in the public search
manifests for English and, for a UI locale, the reviewed locale, for the kinds
the manifest covers (substances, effects, trip reports, profiles); **Page slug**
with **Open page** works for every kind and is the only way to open editorial
articles and replications.
English and the wording a reader sees now sit in two columns, paragraph by
paragraph, and stack as pairs below 768px. Each translated paragraph carries one
mark: Machine, Draft, Human approved, Re-check: nearby English changed, or
"English changed, machine wording shown", plus "Re-check: glossary changed" for
an approved paragraph when a glossary row its English uses changed, was added or
was removed since approval (the editor lists each term with its old and new
rendering). The correction editor of a paragraph whose English changed opens
with the earlier approved wording as its starting text. The header reads "N of M paragraphs human
approved", counted by the read response from approvals whose overlay decision is
`apply`; a re-check paragraph still shows the human wording but is not counted. Clicking a translated paragraph opens its
correction editor in place and focuses it. The URL records `translationSlug`, and
for an open paragraph `translationSegment` and `translationVersion`, so a link
reopens that paragraph; a link to an older source version shows the refreshed text
without opening the editor. Save draft, Approve saved draft,
and Restore as draft use the same locale capability and revision history as the
other workbench scopes. The HTTP surface accepts every record kind. The editorial
article list on the mirror still reads machine titles; see the known gaps in
[locale mirrors](../operations/locale-mirrors.md#known-gaps). The model fluency
check stays on substance articles.

### Approve and lock a page

**Approve and lock page** in the reader header approves every paragraph exactly
as readers see it now and locks the page for this language. The dialog says how
many paragraphs it will approve. A paragraph with an open draft keeps the draft;
the approval records the wording readers see. The button is disabled, with the
reason underneath, while a paragraph has no translation yet. A paragraph whose
English changed after approval is approved as readers see it, which is the
machine translation of the new English. If anything on the page
changed since you opened it, the approval fails with a conflict and nothing is
approved; reload and look again.

A locked page is left out of automatic retranslation: glossary approvals, gloss
saves, **Retranslate** and **Re-apply** skip it and say how many locked pages
they left out. When its English or a glossary term saved against one of its
paragraphs changes, the page goes to Waiting with the reason instead of being
rewritten, and every paragraph on it that no person has approved (new English,
or English that moved where no approval could follow) is listed as "New or
changed paragraph on a locked page". On a locked page that is already approved, **Approve changes and keep
locked** approves what changed since. **Unlock** returns the page's unapproved
paragraphs to automatic retranslation and keeps every approved wording.
Translators of the language and admins can lock and unlock. **Page history**
lists every lock and unlock with who and when; each paragraph's own history
shows a page approval as `page-approve`.

The model never receives a paragraph whose approved wording readers see, even
under a forced **Re-apply**. **Include locked pages** in Runs (admin) refreshes
only the machine paragraphs under locked pages.

Readers see approved wording only while the English it was approved for is
identical to the paragraph's English now, on every kind of page and in every
section. When the English changes, readers see the machine translation of the
new English (or the English until one exists), the paragraph counts as
unreviewed, and the page stops counting as reviewed until someone approves
again. In Waiting the item shows a word diff of the old and new English and the
earlier approved wording; **Accept** approves that earlier wording for the new
English in one action, for a change that does not affect the meaning. Use Edit
when it does.

When a paragraph is inserted or deleted, later paragraphs change position.
Each approval follows a paragraph in the same field with identical English, as
long as there are exactly as many such unapproved paragraphs as moved approvals
with that English; identical paragraphs pair in order. A moved approval keeps
showing to readers and is marked for re-check with the rest of its field.

Human corrections use scope `narrative` in the existing review tables. Their
identity includes canonical record, field/span, exact source, an own-source hash,
and a separate neighbour version covering the other segments in the same field
group. The reader overlays only applicable approvals over machine targets, and
each approval gets one overlay decision: `apply`, `apply-recheck`, or `stale`.
A machine refresh cannot overwrite a correction. Changing the approved sentence
makes its approval stale, and readers see the machine translation of the new
sentence. Changing only a neighbouring sentence keeps the approval
on the page as `apply-recheck`, shown in the reader's state marks as
"Re-check: nearby English changed"; a re-check approval does not count as
reviewed until someone saves and approves it again. Approvals stored before this
split carry the old whole-group fingerprint and go to re-check on any change in
their field group until their next approval. Shared English in another record does not
inherit a correction.
The public notice reads page review state from the same overlay at render,
cached with the page, on substance, effect, trip report, editorial article and
replication pages: when every paragraph (segment) has an `apply` approval, the
machine-translation notice becomes the quiet line "人工审校 · date" with the
latest approval date and the English link; a partly reviewed page keeps the
notice and adds "N of M paragraphs reviewed". `apply-recheck` and `stale` count
as not reviewed. A fully reviewed page names only the reviewers who turned on
public credit, after the human-reviewed line (`article.reviewedBy`); nobody else
is ever named.
`isFullyReviewed` in `lib/translation/pageReview.ts` is the one function for
"fully human-reviewed"; the API labels such a page `human_reviewed`. Review
does not decide search indexing: a mirror page is indexable once it is mostly
translated, reviewed or not (see the
[locale mirrors runbook](../operations/locale-mirrors.md#search-indexing-and-agent-access)). **Progress** counts
locked pages per kind next to the review states.
Approval returns cache publication receipts; failed propagation remains distinct
from a successful saved approval. Verify the public result before claiming delivery.

### Proofreaders' suggestions

Proofreaders are members with proofreading languages; they suggest and never
publish. Their suggestions come to translators in **Proofreading**
(`/dev/proofreading`), not in the workbench, so the workbench stays the place
for your own edits.

- **To review** lists pending suggestions for your languages, grouped by page,
  twenty pages at a time. Each shows the English, what readers see now, the
  suggestion as a word-level diff against it, the proofreader's chosen credit
  name (or "a proofreader"; never their username or email), their note, and
  flags: "Dosage,
  interaction or legality", "Changes a number or unit" (check it against the
  English before accepting), "Changed since suggested", and any markup removed
  before saving.
- **Accept as is** approves the suggestion as your own approval would: same
  checks, same glossary prompt, same history (`save` then `approve` under your
  name), and it publishes the page. **Edit, then accept** lets you adjust the
  wording first; the proofreader sees what you approved. **Decline** needs a
  short reason, which the proofreader sees.
- **Changed since suggested**: the English or the current wording moved after
  the suggestion was made. The card shows the new state, and Accept stays off
  until you tick that you checked it. If it moves again before you accept, the
  server refuses and the card reloads.
- **Open in Articles** opens the paragraph in the paragraph reader, with its
  history.

Proofreaders use **Suggest** and **My suggestions** in the same tool. Everyone
can turn public credit on or off under **Credit**; it is off by default and
shows only the display name the member types, and only for a language where
they approved a paragraph or had a suggestion accepted. Names that suggest
dose.wiki staff, look like a domain, match a contributor profile, or differ
from a name in use only by case, spacing or lookalike characters are refused.

### When another translator changes your wording

No translator is another's approver. When someone approves different wording
for a paragraph you approved, Waiting lists it as "Another translator changed
your wording", with your wording under "Approved for" and theirs under "Readers
see". Your wording stays in the paragraph's history; restore it from there, or
Edit and approve again, if you disagree. When the difference is a glossary
rendering, the item lists the glossary row and its accepted variants, both of
you see it, and the place to settle it is that row. **Seen** closes the item
for both of you and changes nothing on the site.

### Translator's notes

Under the last paragraph of each article body section (Dosage & Duration
through Legality) the reader offers **Add translator's note**. A note is short
text for local readers, written in the locale only; it is never a translation
of English. It uses scope `note` in the review tables, one entry per locale,
article, and section anchor (the public section id, such as `history-culture`),
with the same **Save draft**, **Approve saved draft**, and **Restore as
draft** history, revision check, write freeze, and locale assignment as
corrections. Approval runs the blocking validators against an empty English
source, so doubled punctuation, script leaks, citation markers, links, and
placeholders are refused; a Simplified Chinese note must contain Chinese.

`GET /api/dev/translation-note?locale=<code>&kind=article&slug=<slug>` lists
the present sections and any orphaned notes; `POST` takes
`{ locale, kind, slug, section, expectedRevision, action, body?, reason, restoreRevision? }`.
An approval publishes the article's locale cache like a correction.

Readers of the localized article see an approved note at the end of its section
in a box labelled "译者注" (catalog messages `article.translatorNote.label` and
`article.translatorNote.disclaimer`) that says the note is not in the English
original. Drafts never render. The English page is unchanged, and no prompt,
glossary, or other locale reads this scope. A section counts as present by the
same rule as the public table of contents. When a section leaves the English
article its note is orphaned: it stops rendering, the reader shows it without an
editor, and Waiting lists it as "Note's section removed" with Edit only. If
the section returns, the note shows again. There is no delete action yet.

### Style guide

The **Style guide** list under Words holds each locale's rules and example corrections for
the translation prompt. It is one document per locale in scope `style-guide` of
the review tables: `rules` (one per line, at most 40) and `examples`
(`{ before, after, why }`, with the English they translate when known). The
whole document goes through **Save draft**, **Approve saved draft**, and
**Restore as draft** with the revision check, write freeze, and locale
assignment. Drafting and approving both need Translator access to that locale.

In the article reader, a saved correction whose reason is **Fluency** shows
**Promote to style guide** in its review history. It appends the correction to
the style guide draft as an example: before is the wording it replaced (the
earlier draft or approval, else the machine target), after is the corrected
wording, and why is the correction's note. A correction is promoted once.
Promotion never approves; the draft waits in the Style guide list under Words.

Only the approved document reaches prompts. `loadTranslationContext` (and
`translate:locale`) load it beside the approved glossary, and
`buildBatchPrompt` prints every approved rule and up to five examples. Examples
are chosen per batch in a fixed order: the most words shared with the batch's
English (through the shared term matcher, so inflections count), then the most
recent, then id, within a 2,400-character cap
(`scripts/translation/style-guide.mjs`). The style guide is not part of the
segment stamp, so saving or approving a change makes no stamped translation
stale and enqueues nothing: text translated afterwards uses it, and
**Re-apply** in Runs carries it into existing pages. A row without a stamp
still depends on the language-wide digest, which includes the guide's
revision; approval is therefore refused while any such row is current (see
the storage upgrade refusal above), so an approval never turns them stale. A
draft never reaches a prompt. Approval in this view queues a mechanical
consistency check instead, so the paragraphs that break the new rules land in
Waiting.

### Consistency checks

Under the guide's rules and examples, **Mechanical checks** lists the rules a
program can check on stored translations at no cost: full-width punctuation
and brackets, number and unit spacing, percent signs, ranges, numbers kept,
real dates, capitalisation of abbreviations, wording to avoid, and wording an
English phrase calls for. Each check can be switched off, limited to some
kinds of page, linked to a rule number, and given wording and an English
condition (`…` is a short wildcard). A new language starts with no checks;
zh-Hans starts with checks suggested from its rules. Changes to the list are
part of the guide and follow Save, Approve and history; the checks never reach
a prompt.

**Consistency checks**, below the guide, starts a mechanical check of one
page, one kind of page or the whole language, or estimates a model fluency
check of the same scope. The estimate shows paragraphs, pages, requests,
tokens, an estimated cost and the spend ceiling (1.25 times the estimate);
**Start the model check** sends that estimate's digest, a changed scope is
refused, and the page list is fixed from then on. A run stops by itself on
insufficient provider credits, rate limiting or the ceiling, and shows why;
starting a check of the same scope again resumes after the pages it already
reviewed, and the estimate says so. A page that runs past its own deadline is
skipped and counted. Recent runs show their progress, findings and token use,
and a running or queued run can be cancelled. Every
approval of the guide in this view queues a mechanical check of the whole
language. A workstation approval does not; start one here.

In Waiting, each check with open findings is one entry. Numbers kept, dates
and required safety wording appear first, under **Meaning may have changed**;
the other checks appear under **Style guide check**. Inside each entry,
paragraphs in dosage, duration, interaction, harm potential and legality
sections come first and carry a **Safety section** mark.
**Show all** lists its paragraphs 50 at a time with the English, the wording
readers see, what was found, and a suggested fix for typography. On unlocked
machine wording, **Retranslate** (one paragraph, a selection, or every machine
paragraph in the check) first shows the paragraph and page count and an
estimated cost, then queues those pages with the current guide and glossary.
Readers keep the current wording until the new one is stored. Approved wording
and wording on a locked page are suggestions: **Open in the reader** to edit
and approve, or **Dismiss**. A dismissal holds until the check, the English or
the wording changes. A paragraph that a check still flags after its
retranslation finished carries **Retranslation did not fix this** and offers
no second Retranslate; edit it by hand in the reader. A machine translation
whose date does not match the English is now refused before it is stored, and
a scrambled date is repaired from the English when that is unambiguous, so
retranslating a date finding fixes it or reports the paragraph as rejected.

`GET /api/dev/translation-checks?locale=<code>` returns the recent runs and
the number of checks switched on; `&rule=<id>&offset=<n>` returns one page of
findings. `POST /api/dev/translation-checks` takes `{ locale, action }` with
`start-mechanical` or `estimate-model` and a `scope`, `start-model` with a
`scope` and the estimate's `confirm` digest, `cancel` with a `runId`,
`dismiss` with `keys`, and `estimate-apply` or `apply` with `keys` or a
`ruleId` (apply also needs the estimate's `confirm` digest). Every action needs
Translator access to that language, or an admin, and obeys the write freeze.

`GET /api/dev/translation-style-guide?locale=<code>[&history=1]` returns
`{ revision, draft, approved, approvedRevision, history? }`; `POST` takes
`{ locale, action, expectedRevision, guide?, reason, restoreRevision? }`, or
`{ locale, action: "promote", correction: { kind: "article", slug, segment, revision } }`.

From a workstation, `translate:style-guide:apply` saves a reviewed guide file
as the draft, approves it, or both in one transaction. The file is
`{ locale, rules: string[], examples: [{ source?, before, after, why }], note? }`.
The stored mechanical checks are carried forward unchanged.
The command calls the same store functions as the route, so the limits,
validation, revision check, freeze and history are the same. An example whose
content matches a stored example keeps that example's id, time and origin.
`--approve` alone approves only a waiting draft whose content equals the file.
The dry run, which is the default, prints the current draft and approved
counts, the proposed counts and rules, every validation problem,
`storedSegments` and `staleIfApproved`, and a `planDigest` that covers the
actions, actor and reason. `staleIfApproved` counts only rows without a
segment stamp, which still depend on the language-wide digest; once the stamp
backfill has run it is 0. While unstamped rows are still current the write is
refused as a storage upgrade in progress. Approval enqueues nothing.

```sh
DATA_BACKEND=postgres bun run translate:style-guide:apply --locale zh-Hans \
  --guide style-guide-zh-Hans.json --save --approve \
  --reason "Lead translator's style guide" --actor-email admin@example.com \
  --target "$TARGET_POSTGRES_URL" --allow-remote
```

To write, rerun with the same actions, actor and reason, plus `--write
--confirm-write=apply-style-guide --expected-deployment=<host/database>
--confirm-plan=<planDigest> --recovery-out=<new journal>` and the
`editorArticleWrite` admin-intent token. The actor must hold an admin
membership. Follow [data credentials](../operations/data-credentials.md).

Coverage can import a bounded `translate:verify-release` JSON report and export a
combined snapshot. It shows unique source hashes separately from per-record units,
retains observation targets and dates, and marks unvisited routes unverified. An
imported passing sample is not a live quality certificate. The source inventory,
UI catalog, human approvals, queue state and public delivery remain separate facts.

`bun run translate:evaluation-candidates --locale=zh-Hans --out=runs/translation/candidates.json`
creates a bounded, unreviewed packet. It requires `TARGET_POSTGRES_URL`,
`DATA_WRITES_FROZEN=1`, and the standard remote-target confirmation when applicable.
Existing output files are never overwritten. Reviewers must add clean examples,
adjudicate targets and assign the held-out split before using it for evaluation.
