# Legality workflow

Legality research produces a run-local draft per substance and never writes to
production on its own. The vocabulary (Legality Research Run, Cite Pass,
Discovery Pass, Primary Legal Source, Legality Draft, and the rest) lives in the
[glossary](../glossary.md#legality-research-language); the canonical status
values are fixed by [ADR 0002](../adr/0002-canonical-legal-status-vocabulary.md)
and `src/schema/substance/legalStatuses.ts`.

## Commands

`package.json` owns the executable `legality:*` commands:

| Command | Purpose |
| --- | --- |
| `bun run legality:export` | Export one substance's run packet for research |
| `bun run legality:validate` | Validate a draft (fails on voice, status, and designation violations) |
| `bun run legality:apply` | Guarded dry run or write of a validated draft |
| `bun run legality:cite` | Guarded citation application for existing country rows |
| `bun run legality:audit-subsections` | Read-only audit of live country subsections |
| `bun run legality:audit-voice` | Report voice violations per row and field from a subsection audit |
| `bun run legality:build-repair-drafts` | Fold reviewed repair proposals into drafts |

Reads and dry runs use an explicit read target. `legality:audit-subsections`
reads through `createDataClient`, so a remote run also needs `--allow-remote`
and a matching `POSTGRES_IMPORT_CONFIRM`. `legality:apply` and
`legality:cite` write only with the confirmations in
[data credentials](../operations/data-credentials.md), whose citation authority
covers legality text.

## Reader register rule

Reader-facing fields of a `legality.countries` entry (`notes`, `designation`,
`instrument`, `status`, and `usStatesNote`) are encyclopedic register: the law
stated to a reader who never saw the previous entry or the research. Verdicts on
the previous entry, source narration ("the fetched notice expressly names"),
packet or tracker vocabulary, research-scope disclaimers, editorial to-dos, and
machine tokens (a canonical status key written into `status`) are process
language and must not be published.

### Keeping research out of reader text

The goal is reader fields written from the facts alone, with no trace of the
previous entry, the sources' narration or the research process. The researcher
works from the `legality:export` packet, which carries the stored `legality`
record, and returns a `facts` block and an `editor` block. The `editor` block
never becomes reader text; a draft entry's optional `editorialNote` is not
published, because `entryForArticle` in `scripts/legality/apply-draft.mjs`
leaves it out of the entry it writes.

One reliable way to meet the goal is a separate writer that receives only the
`facts` block, so it cannot echo what it never saw. Use it when the researcher's
draft keeps leaking process language. `legality:validate` catches the common
phrases but cannot tell what context a writer had, and it does not check that a
legal claim is accurate.

### Checks in code

- **Single pattern.** `scripts/legality/voice.mjs` exports `READER_FIELDS`,
  `voiceMatch(field, value, mode)`, and `voiceHits`. Blocking mode carries
  the phrases that always indicate process language; audit mode adds advisory
  phrases such as `supports` and `this entry` that also occur in legal prose.
  Citation markers are stripped before matching; `status` only matches
  underscore tokens.
- **Validator gate.** `bun run legality:validate` fails a draft on any blocking
  match in a reader field, on a `status` that differs from
  `CANONICAL_STATUS_LABELS[canonicalStatus]`, and on a `designation` longer than
  40 characters or containing a comma or semicolon. `legality:apply` refuses a
  draft that fails validation.
- **Repair drafts.** `legality:build-repair-drafts` rejects a proposal whose
  `expected` text differs from the audited value, that drops or reorders a
  `[cite:...]` marker, or whose new text still trips the blocking pattern.

## Sweeping live rows

The sweep reads production and produces reviewed local repairs.

```bash
export DATA_BACKEND=postgres TARGET_POSTGRES_URL="$POSTGRES_POOLED_URL" POSTGRES_IMPORT_CONFIRM=<region>.pg.psdb.cloud
bun run postgres:check-env-isolation
bun run legality:audit-subsections -- --allow-remote --scope=all --out=tmp/legality-subsection-audit-<date>.json
bun run legality:audit-voice -- --audit=tmp/legality-subsection-audit-<date>.json --out=tmp/legality-voice-audit-<date>.json
```

1. Batch the voice-audit rows into `tmp/legality-voice-fix-<date>/inputs/batch-NN.json`
   (`{ batch, rows: [...] }`, rows copied from the voice audit) and have a
   reviewer or copyediting worker re-judge every hit into
   `proposals/batch-NN.json`. A `noChange` verdict with a legal-usage reason is
   a valid outcome; the regex is a lead list, not a ruling.
2. `bun run legality:build-repair-drafts -- --voice-audit=... --proposals=... --campaign=voice-scrub-<date>`
   folds accepted proposals into `runs/legality/<slug>/voice-scrub-<date>/legality-draft.json`
   using `notesRepairs`, `statusRepairs`, `designationRepairs`, and
   `instrumentRepairs`, and writes `runs/legality/_manifests/voice-scrub-<date>.json`.
   Send each rejection back with its reason.
3. Validate every draft with `legality:validate` and dry-run `legality:apply`.
   After publishing, re-run both audits. Compare the SHA-256 content hashes
   before and after to find the changed rows, then confirm those rows'
   identities equal the accepted proposal row IDs and the total
   citation-marker count is unchanged.

Phrases judged as legitimate legal prose stay in production: "canonical SMILES"
(chemical identifier, excluded from the pattern), "the law was corrected in
March 2023" (legislative history), "the pre-existing butylone entry" (a schedule
entry), "25 mg ephedrine packets" (goods), "the Government Gazette as the
official source of the schedules". When a legitimate phrase recurs, move it from
the blocking to the advisory list in `voice.mjs` rather than teaching reviewers
to ignore it.
