# Citation workflow

Citation runs add `[cite:reference-id]` markers to real article text without
changing that text. The vocabulary (Citable Article Surface, Citation-Only Edit,
Supported Public Marker, Citation Draft, Production Rollout Batch, and the rest)
lives in the [glossary](../glossary.md#citation-workflow-language); the design
decision is [ADR 0001](../adr/0001-citation-only-marker-workflow.md).

Every run produces a local draft. A draft is reviewed, then promoted to
production in a separate, explicitly authorized step. No research worker or
campaign automation receives production authority.

## Branches

- **Live task:** one explicit substance slug, exported from the production
  dataset. The finished draft is a `needs_review` candidate that an editor may
  later take through the guarded apply path.
- **Local proposal:** one immutable generated-section proposal
  (`prepare-local-proposal-run.mjs --proposal <path>`). The resulting draft is
  permanently non-promotable: `provenance.applyBound: false`,
  `promotion.allowed: false`, `articlePatches` empty, and the app-repo adapter
  rejects it unconditionally.
- **Apply:** only for a reviewed, apply-bound live-task draft after explicit
  approval. See [Applying a draft](#applying-a-draft).

Require exactly one explicit slug or proposal path. Never infer either from a
queue, prior conversation, run directory, or sample.

## Hard invariants

- **Marker-only edits.** A marker uses `[cite:reference-id]` syntax and only
  alters the original text by adding markers. Stripping markers must exactly
  restore the original nested section value, including shape and whitespace.
  `scripts/citations/citation-only-validator.mjs` enforces this.
- **Citable surface.** Only `summary`, `pharmacology`, `tolerance`,
  `harm_potential`, `history_culture`, and `legality` belong in a run. Dosage,
  duration, subjective effects, interactions, comparisons, reagent testing,
  identification, and classification have their own workflows.
- **Evidence.** Every public marker requires `supported` evidence at the same
  field path, a stable unique `claimKey`, a matching canonical reference id, an
  inspected source body bound to that reference id, a contiguous verbatim
  supporting quote, and a rationale. `needs_source` and `needs_review` are
  internal metadata, never public support. A discovery packet or wiki page
  never supplies claim-level support. If no adequate non-wiki source can be
  inspected, keep the claim unmarked and record an internal gap; never
  fabricate support. `scripts/citations/citation-evidence-policy.mjs` owns the
  generic evidence and second-pass research policy and renders it into task
  notes and research briefs.
- **Reference identity.** Reference and source identities are stable and
  page-specific; `lib/citations/referenceIdentity.mjs` owns deterministic IDs
  and provenance merging. Deduplicate and remap before article-wide packet
  construction.
- **Immutable inputs.** A missing or stale task packet is a stop condition.
  Never rewrite a task snapshot to resume a run; correct through a fresh
  linked attempt instead.
- **Credentials.** Before any remote export or the separately approved apply
  dry run or write, follow [data credentials](../operations/data-credentials.md).
  Postgres is authoritative; freeze, intent, exact-target, and confirmation
  gates remain mandatory.

## Workbench and commands

Runs live in an external workbench directory outside this repository. Its
location comes from `DOSEWIKI_CITATION_WORKBENCH` or an explicit path argument;
`scripts/citations/citation-workbench-root.mjs` never defaults it.

`package.json` owns the executable `citations:*` commands. The ones a run uses:

| Command | Purpose |
| --- | --- |
| `bun run citations:export-workbench-task` | Export one substance's task packet (`--sections`/`--tracker-scope` freeze a section scope; `--second-pass-plan` freezes a research brief) |
| `bun run citations:plan-second-pass` | Plan a second research pass for rows that still lack support |
| `bun run citations:campaign` | `init` creates a campaign file once; `status` reads it and counts coverage only when a draft hash matches its finalized manifest |
| `bun run citations:apply-workbench` | Guarded dry run or write of a reviewed apply-bound draft |
| `bun run citations:rebase-workbench` | Rebase a draft onto the current production article before apply |
| `bun run citations:archive-production-dataset` | Snapshot the production dataset before a rollout batch |
| `bun run citations:audit-subsections` | Read-only audit of citation coverage per subsection |

Run orchestration is `node scripts/tools/pi-citation-workflow/pi-run-manifest.mjs`
(`$MANIFEST` below).

## Run directory

```text
runs/<run-id>/
├── citation-task.json          # live-exported task or proposal-bound local task
├── proposal-input/             # proposal mode only: read-only binding and byte copies
├── sections/<section>.json     # exactly one file per section worker
├── failed-sections/            # archived candidates that failed checks
├── pi-run-manifest.json        # orchestration evidence; never public content
├── pi-gates/<gate>.log         # transcript per deterministic gate
├── article-wide-input.json     # deterministic packet builder output
├── article-wide.json           # the single article-wide worker owns this file
├── citation-draft.json         # deterministic assembly output
└── citation-report.md          # human-facing report; required final review surface
```

A live task uses `runs/<slug>/`. A local proposal reserves an attempt-unique
directory per invocation; the task and its copied binding retain the same
immutable proposal identity across retries.

## Coordinator sequence

A coordinator (a person or automation) drives the manifest tool; research
workers write section artifacts and return a handoff validated against
`scripts/tools/pi-citation-workflow/section-worker-handoff.schema.json`.

### 1. Initialize and preflight

```bash
node "$MANIFEST" init --run "$RUN" --slug "$SLUG"
node "$MANIFEST" run-gate --run "$RUN" --workbench "$WORKBENCH" --gate preflight
```

Read `citation-task.json` only after preflight passes. Every one of the six
citable sections receives a terminal status even when empty. A scoped task
(`selectedSections` plus frozen per-section `sectionScope` hashes) is validated
by preflight; `init` mirrors the scope into the manifest and pre-seeds
`skipped_already_cited`, `skipped_empty`, or `not_selected` for non-selected
sections. Scope drift after `init` fails the run. The manifest records
`allowLiveWebResearch`; when `false`, workers use only the task packet and
approved local discovery material.

### 2. Section workers

- One worker per selected nonempty section, writing only
  `runs/<run-id>/sections/<section>.json`. Keep concurrency small (three at a
  time has been the working limit).
- A worker never modifies another section, `article-wide.json`, tracker state,
  the app repository, or the data backend.
- The worker writes its artifact, computes its SHA-256, and returns only the
  structured handoff. Verify `section`, `outputPath`, and `artifactSha256`
  against the assignment. A valid handoff proves the worker finished, not that
  the artifact is acceptable.
- Record each outcome deterministically:

```bash
# accepted candidate: runs the workbench checker and records its log and digest
node "$MANIFEST" check-section --run "$RUN" --workbench "$WORKBENCH" \
  --section <section> --worker-id <run-id> --model <model>

# empty original section: preservation without an artifact
node "$MANIFEST" section --run "$RUN" --section <section> --status missing_preserve_original

# failed or invalid candidate: archive it out of sections/ before reconciliation
node "$MANIFEST" section --run "$RUN" --section <section> \
  --status failed_preserve_original --artifact "sections/<section>.json"
```

`check-section` rejects empty sections and non-selected sections. A selected
section with no defensible evidence is recorded `missing_preserve_original`,
never force-cited. Untracked JSON left in `sections/` blocks reconciliation.

### 3. Reconcile

```bash
node "$MANIFEST" run-sequence --run "$RUN" --workbench "$WORKBENCH"
```

The driver owns the canonical order `remap`, `section_rechecks`,
`proactive_scan`, `article_wide_packet`, `article_wide_sanitize`,
`article_wide_residue_scan`. It stops at the first failure and reports the
minimum safe sequence to rerun. A gate whose scoped hash snapshot still matches
is reported `fresh, skipped`, so the command is the normal resume path. After a
repair use `--from <gate>`; `--only <gate>` is an explicit escape hatch.

`remap` runs the reference-ID repair with `--write`; `section_rechecks` reruns
the checker for every accepted artifact afterwards. `article_wide_residue_scan`
fails on `rawCitation`, `sectionRaw`, `[[`, `<ref`, `{{`, `wikipedia.org/wiki`,
`psychonautwiki.org/wiki`, and discovery-only or wiki metadata records that
survive sanitization. A later repair invalidates every downstream gate.

### 4. One article-wide worker

Only after reconciliation passes, one worker writes
`runs/<run-id>/article-wide.json` from the sanitized packet and accepted
section output. It preserves accepted markers, adds only marker-only work, and
in a scoped run adds markers only inside `selectedSections`. Verify the handoff,
then:

```bash
node "$MANIFEST" run-gate --run "$RUN" --workbench "$WORKBENCH" --gate article_wide_check
```

Reject a stub, all-empty output after accepted work, marker/evidence mismatch,
missing evidence status, zero references or evidence for markers, or fewer
markers than the accepted section input.

### 5. Assemble, validate, finalize

```bash
node "$MANIFEST" run-gate --run "$RUN" --workbench "$WORKBENCH" --gate assemble_draft
node "$MANIFEST" run-gate --run "$RUN" --workbench "$WORKBENCH" --gate validate
node "$MANIFEST" run-gate --run "$RUN" --workbench "$WORKBENCH" --gate validate_patches
node "$MANIFEST" run-gate --run "$RUN" --workbench "$WORKBENCH" --gate final_review_surface_scan
node "$MANIFEST" finalize --run "$RUN"
```

`finalize` requires all six terminal section statuses, every required gate
passed, a nonempty `citation-draft.json`, an unchanged final-review-surface
snapshot, and (for scoped runs) draft `selectedSections` identical to the
manifest. `final_review_surface_scan` fails closed on Wikipedia, PsychonautWiki,
TripSit, or other discovery residue in `article-wide.json`,
`citation-draft.json`, or `citation-report.md`, with exactly three exempt audit
surfaces: top-level `metadata.discoveryProvenance` in each JSON file and the
body of one `## Discovery provenance` section in the report. The exemption
never follows the field name elsewhere; `markedSections`, `references`,
`evidence`, and patches always stay fail-closed.

After `finalize` sets `needs_review`, every mutating subcommand rejects the run.
Corrections use a fresh linked attempt:

```bash
node "$MANIFEST" rerun --run "$RUN" --workbench "$WORKBENCH" --reason "<why>" [--reuse-sections]
```

`rerun` reserves a new `--correction-<uuid>` run, copies only immutable inputs,
and records the parent's identity and reason. `--reuse-sections` copies a
predecessor section artifact only when its status is `checked` and its current
SHA-256 equals the recorded accepted hash.

## Failure handling

- Stop on a missing packet, empty citable surface, failed deterministic gate,
  malformed artifact, or a draft that fails either final validator.
- Preserve failed artifacts for review as `failed_preserve_original`; never feed
  them forward.
- A targeted repair worker may replace only its assigned artifact, after which
  every downstream gate reruns.
- Campaign automation inspects the manifest after every worker process exit,
  preserves accepted hash-matching artifacts, and resumes only the first
  incomplete stage. Exit code alone is never completion.

## Applying a draft

An editor, separately from any research run, may take a reviewed apply-bound
live-task draft through `bun run citations:apply-workbench`. The command
enforces the full ceremony from [data credentials](../operations/data-credentials.md):
`DATA_BACKEND=postgres`, an explicit `TARGET_POSTGRES_URL`,
`--expected-deployment=<region>.pg.psdb.cloud/postgres`, `--allow-remote` with
`POSTGRES_IMPORT_CONFIRM`, then `--write --confirm-citation-write
--confirm-write=apply-citation-workbench-draft`. Apply one slug per write;
`data:sync-production` is not a substitute. A clean dry run authorizes neither a
write nor another target.

Before a rollout batch, `bun run citations:archive-production-dataset` writes
`archive/citation-rollout/<dated>/{SubstanceIndex.json,manifest.json,slugs.txt}`.
After a write, verify the public article at `https://dose.wiki/<slug>` and the
review diagnostics at `/dev/citation-review/<slug>` on the editor host.

## Reference identity gate

`lib/citations/referenceIdentityVerification.mjs` checks that a reference's
DOI and PMID name the paper its stored title names. It resolves the DOI at
doi.org with CSL content negotiation and the PMID through PubMed esummary.
The stored title and a resolver title must share at least 80% of the tokens of
whichever of the two is shorter (PubMed's book title counts for Bookshelf
chapters such as StatPearls). The shorter title is the denominator, so a
truncated stored title passes against its full registry title, and a stored
title of one or two words passes against any record title that contains those
words. Read both titles before trusting a pass on a very short title. A
resolver title that is the stored title behind a notice prefix such as
"Erratum", "Correction to", "Author Correction", "Expression of Concern",
"Comment on", "Reply to", or "Retracted" names a different work unless the
stored title carries the same prefix.

A DOI and PMID on the same reference must name the same paper. When PubMed
lists a DOI for the PMID, that DOI must equal the stored DOI, or the two
records must carry titles made of the same words (one paper registered under
two DOIs). Case, punctuation, markup, word order, and the short words the
tokenizer drops do not count. Similar titles do not count there either,
because papers in a series differ by one word. Two versions of one review
that share a title, such as a Cochrane update, still pass. Only when PubMed
lists no DOI does the 80% title rule decide.

The gate reads an identifier from the link when the field is empty: a doi.org
link, a publisher link whose path is `/doi/<DOI>` (with an optional view
segment such as `/doi/full/`), or a PubMed link. Other shapes are not read,
among them Springer `/article/<DOI>`, Frontiers `/articles/<DOI>`, a DOI in a
query string, and PMC links. A doi.org link that holds no DOI is `malformed`.
A link that names a different DOI or PMID than the field beside it is a
`mismatch` (`doi_url_conflict`, `pmid_url_conflict`), because readers follow
the link. A publisher link that carries extra path after the DOI, such as
`/abstract`, reads as a different DOI and is refused the same way; store the
plain link.

- `citations:apply-workbench` merges the draft into the live references
  first, then verifies each reference it would store whose DOI or PMID,
  in the field or in the link, is new or differs from the
  live reference with the same id, or whose title or container title differs
  from that live reference. A stored reference whose id the live
  article lacks counts as new. The check reads the stored title, so a new
  identifier that joins a live title the merge keeps is checked against that
  live title. Any failure aborts the dry run and the write. There is no
  bypass. Verified identifiers gain a `reference-identity-gate` provenance
  entry naming the resolver. Verification takes about two seconds per
  reference, so a write reads the article again just before it saves and
  stops if the article changed since the plan was built. Run the apply again
  in that case. The save itself still carries no revision check.
- `legality:cite` verifies any source whose link carries a PMID or DOI as
  described above, and refuses a source titled as a legal instrument whose URL
  is on PubChem, PubMed, PMC, or NCBI. It checks the draft source, not the
  merged reference, so a live reference that already shares the link keeps
  its stored title unchecked.
- A resolver that does not answer makes the reference `unverifiable`, which
  also aborts. Rerun later; never treat an outage as a pass.
- Editor quick-add only warns: the detection label names the resolver's title
  when the typed title disagrees.

Fix a refusal by correcting the identifier or the title the error names.
Unchanged legacy identifiers are not rechecked on apply unless the apply changes
the title or container title stored with them.

## Reference corrections

For a separately approved reference correction, validate changed sources
without forcing unrelated legacy collisions to change; new collisions remain
invalid. A deliberate source-ID cutover removes the old ID and moves every
article marker to the retained source. Preserve metadata provenance only for one
compatible prior identity, never a different or ambiguous source.

Instrument-only edits validate changed citation fields, not untouched notes.
Status, canonical status, designation, or citation-needed changes recheck all
country citation fields. Never relabel medical or research sources as legal
evidence. Retain revision evidence; re-review only evidence tied to changed
fields or reference IDs. Unused-reference metadata correction must not decertify
unrelated claims. Publication binds exact approved values, the current revision
hash, and a recovery snapshot under the guarded ceremony.

### Repairing references from a manifest

`bun run citations:repair-references` changes reference identifiers, URLs, and
metadata on one article per invocation without changing a character of prose.
It reads a batch manifest, plans every operation for the named slug, and prints
the plan. The default is a dry run:

```bash
bun run citations:repair-references -- --manifest-file <batch.json> --slug <slug>
bun run citations:repair-references -- --manifest-file <batch.json> --slug <slug> \
  --article-file <article.json>
```

`--article-file` previews against a saved article with no database. It accepts
an article export (one article, an `{ "article": ... }` wrapper, or an array
holding the slug) or a public API record from `/api/v1/substances/<slug>`. A
public record drops the fields the API derives (`receptor_profile`,
`reagent_testing_normalized`, `molecule`, `url`, `available_languages`,
`publicRevision`, `expert_reviewed`). It has no editor-only fields, and its
references lack stored metadata provenance, so a write always replans against
the live editor record. `--article-file` with `--write` is an error.

A write takes the full ceremony from
[data credentials](../operations/data-credentials.md): `DATA_BACKEND=postgres`,
an explicit target, `--write --confirm-reference-repair
--confirm-write=repair-article-references --expected-deployment=<host>/<database>`,
`DATA_ADMIN_TOKEN_EDITOR_ARTICLE_WRITE` for the write, and
`DATA_ADMIN_TOKEN_ARTICLE_REVALIDATE` for revalidation. The revalidation route
refuses `DATA_ADMIN_KEY`, so the command stops before reading the article when
that token is unset. The command
loads the article and its revision hash through `articleLifecycle.get`,
replans, writes a backup and an audit log, and publishes through
`articleLifecycle.write`. A concurrent edit changes the revision hash and fails
the save. `--verify-public-url=<base>` reads `<base>/api/v1/substances/<slug>`
after the write and checks each changed reference. A receipt lands next to the
manifest as `<manifest>.<slug>.receipt.json`.

Each reference operation names a `slug`, an `action`, a `referenceId`, an
`expect` object, and (except for removal) a `patch`. `patch_prose_claim` and
`prune_legacy_citation` name no `referenceId`; `add_reference` may omit it;
`deduplicate_reference_id` takes `resolutions` instead of a `patch`:

| Action | `patch` may change |
| --- | --- |
| `replace_identifier` | `doi`, `pmid` (`null` removes one); `url` only as a companion identifier link; optional `mergeInto` |
| `update_metadata` | `title`, `authors`, `containerTitle`, `year`, `date`, `volume`, `issue`, `pages`, `type`, `sourceType` |
| `update_url` | `url` (required), `archiveUrl`, `archiveDate`, `sourceType` |
| `remove_reference` | nothing |
| `add_reference` | a complete new reference: `title` plus a `url`, `doi`, `pmid`, or `isbn`; optional desired `referenceId`; `expect` omitted or `{"absent": true}` |
| `replace_reference` | a complete new reference that takes the old one's place; optional `mergeInto` |
| `patch_prose_claim` | `text`, replacing `expect.text` once inside the string at `fieldPath` |
| `prune_legacy_citation` | nothing; `legacyField` is `citations` or `source_citations`, and `expect` names the entry `url` and optionally its `name` (required when `url` is `""`) |
| `deduplicate_reference_id` | per copy, through `resolutions`: `keep` with an optional `newId` and a `patch` of `url`, `title`, or `sourceType`, or `drop_duplicate` |

Rules the plan enforces:

- `expect` must state the live value of every patched field. Any `expect`
  field that differs from the live reference fails the slug, which catches a
  stale manifest. `null` and an absent field count as equal. `doi` and `pmid`
  compare through `normalizeDoi` and `normalizePmid`, so DOI case does not
  matter, here and wherever the plan asks whether a reference already holds a
  patched value (already applied, completed cutover, merge target).
- An operation whose patch already matches the live reference is reported as
  already applied and skipped, so a rerun converges. A completed id cutover is
  found by its patched values when the old id is gone and no marker names it.
- Every operation except `remove_reference` checks the patched reference with
  `verifyReferenceIdentity`, in dry runs and writes. The verifier compares the
  stored title with the record the DOI or PMID resolves to, and it reads a DOI
  or PMID from the URL when the field is empty, so a title change, a URL
  change, and removing one of two identifiers can each change what a
  reference names. `verified` passes. `no_identifier` passes only when the
  patched reference holds no DOI or PMID in `doi`, `pmid`, or its URL as
  `normalizeDoi` and `normalizePmid` read it, which also catches a publisher
  URL that embeds a DOI the verifier does not resolve. Any other status fails
  the slug. The verifier reads a URL identifier only when the field is empty,
  so after the last operation the plan also refuses, as
  `identity_url_conflict`, a repaired reference whose doi.org or PubMed URL
  names a different DOI or PMID than its fields. Change such a URL and its
  identifier in the same manifest.
- A stored DOI cut at a parenthesis often sits in both the `doi` field and a
  doi.org link, and the identity check refuses a repaired field beside the
  cut link. Patch both in one `replace_identifier` by adding `url` to its
  `patch` and `expect`. The new `url` must be exactly
  `https://doi.org/<the patched doi>` (dx.doi.org also passes) or
  `https://pubmed.ncbi.nlm.nih.gov/<the patched pmid>/`, so the patch must
  also name `doi` or `pmid`. The live link it replaces must itself be a
  doi.org or PubMed link, or the plan refuses with `url_not_identifier_link`;
  `update_url` stays the action for every other link change.
- An `update_metadata` that changes only `authors`, `containerTitle`, `year`,
  `date`, `volume`, `issue`, `pages`, or `type` is checked the same way. When
  the current title already fails the check, the edit is refused: the stored
  reference is already wrong, and a metadata edit would stamp it as repaired.
  Fix the title or the identifier first.
- An identifier or URL change that conflicts with the stored value
  (`haveCompatibleReferenceIdentity` is false) cannot keep its id: the save
  path rejects it under the same id, whatever the id looks like. The plan
  moves the reference to `deterministicReferenceId` of the patched reference
  (with a `-2` style suffix if taken), keeps its position, re-points every
  `[cite:old]` marker and `reference_ids` entry outside `references`,
  `editorial_review`, and `section_gaps`, and drops the old id. Adding a
  missing identifier or removing one is compatible and keeps the id.
- The save path also rejects a changed reference whose id does not match
  `REFERENCE_ID_PATTERN` (at most 128 characters of letters, digits, `.`,
  `_`, `:`, and `-`), and many imported legality ids are longer. Any
  operation on such a reference cuts it over the same way, and the plan prints
  the reason. A generated id longer than 122 characters is shortened with a
  stable SHA-256 suffix so the `-2` style suffix still fits.
- With every `[cite:...]` and `[citation-needed]` token stripped, every string
  field is byte-identical before and after, and marker counts per field are
  unchanged except under `remove_reference` and for collapsed merge markers.
  Every untargeted reference stays deep-equal in its position.
- A patched DOI or PMID that another reference on the article already carries
  is refused, because saving it would make a second copy of one source (the
  server only treats references as the same when every identifier and the URL
  agree). Add `"mergeInto": "<that reference id>"` to the `replace_identifier`
  operation to move every marker to the retained reference and drop the old
  one. The retained reference must already hold every patched `doi` and
  `pmid` value, and the merge leaves it unchanged. It keeps its own link, so
  a companion `url` on the merge serves only the identity check of the
  reference being removed. Both references are identity-checked: the merged
  reference's own title against the patched identifiers, and the retained
  reference against its own, so both titles must match the record those
  identifiers resolve to. The plan prints both results and the merged
  reference's stored title. Read that title next to the resolved title before
  approving a merge: the title rule accepts a stored title of one or two words
  against any record title that contains them. When a claim already cites the
  retained reference next to the old one (`[cite:old][cite:kept]`, or both ids
  in one `reference_ids` list), the moved marker collapses into the existing
  one so the claim cites the retained reference once. The plan prints each
  collapsed marker and counts them in `TOTALS`, and the marker-count invariant
  allows exactly those.
- An operation after a merge may edit the retained reference by naming its
  id, for example to fill its authors. Order such an edit after the merge:
  before it, the edit is refused with `duplicate_identifier` whenever the two
  references already share an identifier. An operation that names the merged id
  after the merge is refused with `merged_reference_named` rather than
  editing the retained reference in its place.
- Some live articles hold several different references under one id. The
  server's `validateArticleChange` passes such references through unchanged
  when nothing touches them, so the plan compares untargeted references by
  position and a repair of another reference on the article proceeds. An
  operation that targets or merges into a shared id is refused with
  `duplicate_reference_id`, because the plan cannot tell which reference or
  which markers it means. Split the id with `deduplicate_reference_id` earlier
  in the same manifest first.
- `deduplicate_reference_id` splits a `referenceId` that two or more
  `references[]` entries share. `expect.entries` lists every live copy in
  stored order, each with its live `url` (or `null`) and `title`, so a plan
  written against a different number of copies or different values fails with
  `expect_mismatch`. `resolutions` holds one entry per copy, in the same order:
  - `{"action": "keep", "newId": "<id>"}` keeps the copy under `newId`, which
    must fit `REFERENCE_ID_PATTERN`, differ from every other kept id, and be
    neither held by another reference, held by any reference in the article
    as loaded, nor already named by a marker (`reference_id_taken`). At most
    one kept copy may omit `newId` and keep the shared id, and only when that
    id fits the pattern. A `patch` may change the copy's `url`, `title`, or
    `sourceType` (only to `government_or_regulatory` on an official legal
    host); its entry in `expect.entries` must state the live value of each
    patched field.
  - `{"action": "drop_duplicate", "duplicateOf": <index>}` removes the copy.
    `duplicateOf` names a kept copy in the same operation, and the dropped
    copy must share a normalized URL, DOI, PMID, or ISBN with the kept copy
    before its patch without a conflicting identifier. If the match holds only
    after the kept copy's patch, or when dropping an identical copy with no
    shared identifier, a non-empty `justification` is required; anything else
    is refused as `drop_not_duplicate`.

  At least one copy is kept. Kept copies stay at their stored positions. Two
  kept copies, or a kept copy and another reference, that name the same
  source are refused as `duplicate_identifier`; drop one instead. Every
  `[cite:<shared id>]` marker and every `reference_ids` entry equal to it is
  rewritten, in place, into the kept ids in resolution order
  (`[cite:<new-1>][cite:<new-2>]`), so the prose around it does not change.
  When one claim cites the shared id more than once in a run of adjacent
  markers, or one `reference_ids` list names it more than once, each kept id
  appears once in the result and the extra copies collapse. The marker-count
  invariant allows exactly those expansions and collapses. When a legality
  country field cites the shared id, every kept copy must be
  `government_or_regulatory` (already, or through its `patch`) on an official
  legal host, or the plan refuses with `legality_cites_non_government_source`
  or `not_official_legal_host`. A kept copy that carries a DOI or PMID must
  pass the identity check.

  Later operations in the same manifest name a kept copy by its new id, for
  example an `update_metadata` or a `replace_reference`. An operation that
  names the shared id after it was split away is refused with
  `deduplicated_reference_named`; one that names it before the split is still
  refused with `duplicate_reference_id`. A rerun against an article where the
  id is no longer shared reports the operation already applied when every
  kept id is held once with the expected values (patched values included)
  and, unless one copy kept it, the shared id is neither held nor cited.
  Anything else is refused as `duplicate_not_found`. The receipt maps each
  split id to its final kept ids under `deduplicatedReferenceIds`, and the
  stored-article check confirms the shared id appears the expected number of
  times (0, or 1 when kept), each kept id once with the planned `url`,
  `title`, and `sourceType`, and the marker count for every one of those ids
  matches the plan.
- `remove_reference` deletes the reference and its markers only when every
  marker it loses sits next to another citation of the same claim, and every
  `reference_ids` list keeps at least one id. To drop a reference that is a
  claim's only citation, first re-point the marker with `replace_reference` or
  rewrite the claim with `patch_prose_claim`.
- `add_reference` appends a reference under its desired `referenceId`, or
  under `deterministicReferenceId` of the patch when the id is omitted. A
  desired id that another reference already holds is refused as
  `reference_id_taken`; the plan never substitutes a different id. A
  reference that already matches every patched field is reported as already
  applied. One that shares an identifier or canonical URL with another
  reference is refused as `duplicate_identifier`; cite that reference instead.
  A reference carrying a DOI or PMID must pass the identity check, and a
  `government_or_regulatory` one must link to an official legal host.
- `replace_reference` swaps the live reference (checked against `expect`) for
  the patch as a whole: fields the patch leaves out are dropped, and the plan
  prints them. The id stays when the identities are compatible and the id is
  valid; otherwise the replacement takes its `deterministicReferenceId` and
  every marker is re-pointed. When another reference already names the same
  source, or `mergeInto` names one, the markers move to it and collapse as in
  a merge; the retained reference is left as it is, so the plan records only
  the id change. The replacement, and a retained reference, must pass the identity
  check when they carry a DOI or PMID. A replacement cited in a legality
  country field must be `government_or_regulatory` on an official legal host.
- `patch_prose_claim` edits one string field, named by a dotted or bracketed
  `fieldPath` such as `pharmacology.mechanism_of_action` or
  `legality.countries.Portugal.notes`. `expect.text` must occur exactly once
  in the live field (`claim_not_found` for none, `ambiguous_claim` for more),
  `patch.text` must not contain an em dash, and the field may not sit under
  `references`, `editorial_review`, `section_gaps`, `citations`,
  `source_citations`, or a `reference_ids` list. Structured fields are not
  prose: the top-level `title`, `priority`, and `index_categories`, and any
  path through `route`, `unit`, `units`, `min`, `max`, `value`, `dose_ranges`,
  `canonicalStatus`, `smiles`, `inchi_key`, `cas_number`,
  `molecular_formula`, or `molecular_weight` fail the manifest. Narrative
  fields such as `dosage.routes[0].notes` and the legality `status`, `notes`,
  and `instrument` text stay patchable. The patched field must read back as
  one patch: `patch.text` once and `expect.text` only inside it
  (`ambiguous_patch_result` otherwise), and that must still hold after every
  later operation in the manifest (`prose_patch_overwritten` when a later
  prose patch or marker re-point rewrites it), so a plan that passes also
  passes the stored-article check. A rerun is already applied
  when `patch.text` occurs once and `expect.text` occurs only inside it. The
  prose and marker-count invariant is lifted for the patched fields alone;
  every marker in them must name a reference the repaired article holds
  (`dangling_marker`), and a patched legality field must cite only
  `government_or_regulatory` references.
- `prune_legacy_citation` removes the `citations` or `source_citations` entry
  whose `url` (and `name`, when given) matches exactly. No match is already
  applied; several different matches are refused as `ambiguous_legacy_citation`.
  Every other legacy entry must stay deep-equal. An empty entry such as
  `{"name": "", "url": ""}` is pruned with `"expect": {"url": "", "name": ""}`;
  an empty `url` without a `name` fails the manifest.
- A `reference_ids` entry that names no reference (a dangling id) can be
  resolved with `add_reference`, giving the missing source that id as its
  `referenceId`, when the source is real and the article does not already
  hold it under another id. No operation removes a dangling id from a
  `reference_ids` list.
- The plan runs the server's `validateArticleChange` on the repaired article,
  so a dry run fails wherever the publish would. A rewritten legality country
  field may cite only `government_or_regulatory` references, so before that
  check the plan refuses, with `legality_cites_non_government_source`, a
  cutover or merge that would move the repaired reference's markers inside a
  country's `status`, `notes`, or `instrument` to a reference of any other
  source type. The refusal names the reference and the legality fields that
  cite it; the server's own refusal names whichever marker in the field it
  checks first, which may be an untouched one.
- `sourceType` in a patch may only be `government_or_regulatory`, and only
  when the patched reference's link is on an official legal host:
  `scripts/citations/official-legal-hosts.mjs` accepts `.gov` and `.mil`,
  an explicit list of reserved country-code government suffixes (such as
  `gov.uk`, `gc.ca`, `go.jp`, `gv.at`, `gob.mx`, `gouv.fr`), US state
  government hosts under `state.<xx>.us`, and a named list of national
  gazettes, legislation portals, parliaments, courts, medicines regulators,
  and the international drug-control treaty bodies (`incb.org`,
  `treaties.un.org`). It
  rejects open-registration pseudo-government domains (such as `gov.io` or
  `go.to`), non-legal `.gov` research or chemical databases (`nih.gov`,
  `clinicaltrials.gov`, `webbook.nist.gov`, `osti.gov`, `medlineplus.gov`,
  `drugabuse.gov`, `cdc.gov`), `emcdda.europa.eu`, and every other host. A
  `web.archive.org` capture counts as the host it captured, and a reference
  with no `url` is judged by its `archiveUrl`. Otherwise the plan refuses with
  `not_official_legal_host`. An `update_url` on a reference that a legality
  country field cites is held to the same host rule even when its
  `sourceType` is already `government_or_regulatory`. Add a host to the list
  only after confirming the government or regulator publishes it (official
  gazettes operated under contract, such as `bgbl.de`, `bundesanzeiger.de`,
  and `nn.hr`, are included only where they are the official publication
  channel).
- After the last operation the plan checks every legality country field
  whose text the repair changed. Every reference cited there must be
  `government_or_regulatory`, as the server requires, or the plan refuses with
  `legality_cocited_non_government_source`. The refusal lists each such
  reference and says whether its link is on an official legal host. For one
  that is, add an `update_metadata` operation with patch
  `{"sourceType": "government_or_regulatory"}` and its live `sourceType` in
  `expect`. For one that is not, replace the citation in the legality
  workflow.

The publish transaction keeps every evidence row. Rows that cite a changed or
removed reference id are set to `needs_review` for re-review; their
`referenceIds` still name the old id after a cutover. The server also stamps
each changed reference `supportStatus: needs_review`, and keeps metadata
provenance only when the old reference has a compatible identity.

Example manifest with one identifier repair. The ephenidine article already
carries the correct paper as an uncited reference, so the repair merges into it:

```json
{
  "batchId": "batch-1-public-lit-verified-2026-12-08",
  "scope": "public",
  "generatedAt": "2026-12-08T00:00:00Z",
  "operations": [
    {
      "slug": "ephenidine",
      "action": "replace_identifier",
      "referenceId": "ephenidine-nmda-pmc5084681",
      "expect": {
        "doi": "10.1016/j.neuropharm.2016.06.017",
        "pmid": null,
        "title": "Ephenidine: A new psychoactive agent with ketamine-like NMDA receptor antagonist properties"
      },
      "patch": { "doi": "10.1016/j.neuropharm.2016.08.004", "pmid": "27520396" },
      "mergeInto": "doi-10-1016-j-neuropharm-2016-08-004",
      "proof": { "independentAnchor": "PMC5084681 maps to PMID 27520396" }
    }
  ]
}
```

An identifier repair with a companion link. The 1B-LSD reference holds the
DOI cut at its parenthesis in both the `doi` field and the doi.org link:

```json
{
  "slug": "1b-lsd",
  "action": "replace_identifier",
  "referenceId": "doi-10-1016-0014-2999-94",
  "expect": {
    "doi": "10.1016/0014-2999(94",
    "pmid": null,
    "url": "https://doi.org/10.1016/0014-2999(94"
  },
  "patch": {
    "doi": "10.1016/0014-2999(94)90669-6",
    "pmid": "7698172",
    "url": "https://doi.org/10.1016/0014-2999(94)90669-6"
  }
}
```

A split of one shared legality id into its two statute pages:

```json
{
  "slug": "example",
  "action": "deduplicate_reference_id",
  "referenceId": "legislation-example-gov-statute",
  "expect": {
    "entries": [
      { "url": "https://www.legislation.example.gov/statute/1", "title": "Example statute, section 1" },
      { "url": "https://www.legislation.example.gov/statute/2", "title": "Example statute, section 2", "sourceType": "unknown" }
    ]
  },
  "resolutions": [
    { "action": "keep", "newId": "legislation-example-gov-statute-1" },
    {
      "action": "keep",
      "newId": "legislation-example-gov-statute-2",
      "patch": { "sourceType": "government_or_regulatory" }
    }
  ]
}
```

The manifest also needs `batchId`, `scope`, and an ISO `generatedAt`. `proof`
is free-form and is printed with the plan and kept in the receipt.

## Monthly health sweep

`bun run citations:monthly-sweep` reads articles and reports citation and
legality rot. It is read-only: it imports no database client, makes no
mutation, and sends only GET and HEAD requests. Read articles from a directory
of saved JSON (article exports or `/api/v1/substances/<slug>` records), or from
the public API at no more than three requests per second:

```bash
bun run citations:monthly-sweep -- --articles-dir <dir> --limit 20
bun run citations:monthly-sweep -- --public-api --out <report.json> --fail-on-issues
```

Each article is checked for:

- `duplicate_reference_id`: two `references[]` entries share an `id`.
- `dangling_cite_marker` and `dangling_reference_id`: a `[cite:<id>]` marker
  or a `reference_ids` entry names no reference the article holds.
- `legality_non_official_host`: a legality country field cites a reference
  whose link `officialLegalLinkHost` does not accept.
- `legality_source_type`: a legality country field cites a reference whose
  `sourceType` is not `government_or_regulatory`.
- `legacy_private_url`, `legacy_tunnel_url`, `legacy_self_citing_url`, and
  `legacy_plain_text_url`: a `citations` or `source_citations` entry points at
  a private or single-label host, a tunnel service, dose.wiki itself, or no
  http(s) URL at all.

`--check-urls` also probes each distinct reference and legacy link, HEAD first
and GET when the server refuses HEAD, at no more than three requests per second
per host and at most `--url-limit` links (default 2000). It never probes the
private, tunnel, or self-citing links above. A 404, a 410, or an unresolvable
host is reported as `broken`; other failures (403, 429, 5xx, timeouts) are
reported as `uncertain` for a human to check and do not count as issues.

The report is JSON on stdout, or in `--out <path>`. The command exits 0, or 1
with `--fail-on-issues` when any issue or broken link is found, and 2 when an
article could not be read, so a failed read is never mistaken for a clean
sweep. Fix what it finds with `citations:repair-references`.
