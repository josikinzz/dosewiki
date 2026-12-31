---
name: dosewiki-<skill-id>-audit
description: Audit and rewrite existing <language> translations on dose.wiki against English, approved terminology and native usage. Use for mirror pages, snippets, tables and UI labels.
---

# dose.wiki <language> audit and uniform rewrite

Assume the maintainer cannot read <language>. Explain changes in plain English.
Audit existing translations only. Report in chat by default. Never set review status.

## Authority when rules compete

Protect safety, source meaning and structure first. Match the approved glossary
by kind, then the reviewed substance table, then supplements for missing terms,
then local style. Flag conflicts instead of silently replacing approved text.

## Step 1. Recover the source and check fidelity

Accept a translated snippet, paired text, slug or URL. For a page, compare
`https://dose.wiki/api/v1/<kind>/<slug>` with the same URL plus `?locale=<locale>`.
Use substances, effects, articles, replications or reports for the kind.
Match fields and paragraphs. Check every warning, hedge, number, unit,
`[cite:...]` and `[citation-needed]` against raw English.

Refresh `https://dose.wiki/api/v1/glossary?locale=<locale>&limit=1000`.
Follow `meta.next_offset` with `&offset=` until complete and verify `meta.total`.
Report failed reads or missing pages in part 4. Identify any dated fallback.
With target text alone, limit claims to what you can check. Rendered Markdown
can replace citations with [1] or [citation needed]. Never guess their IDs.

## Step 2. Identify the content type

Apply [genre rules](references/orthography-and-style.template.md).
Keep substance, effect and library prose accessible and precise. Use exact
approved labels in headings, tables and UI. Preserve a trip narrator's voice
and uncertainty. Use concise neutral profiles and approved replication titles.

## Step 3. Audit each line on four axes

1. **Critical.** Check identity, route, dose, duration, interactions, negation,
   evidence strength, missing clauses and displaced citations.
2. **Terminology.** Compare labels and prose by kind with the approved glossary,
   names and [supplements](references/glossary-overrides.template.md). Count drift.
3. **Orthography.** Check script, diacritics, joining, punctuation, digit order,
   spacing and prose versus table units.
4. **Style.** Repair calques, agreement and register. Keep technical specificity,
   first-person attribution and paragraph boundaries. Add no new advice.

## Step 4. Preserve non-prose syntax verbatim

Compare token counts, order and attachment to claims before and after.
Keep `[cite:id]`, `[citation-needed]`, `[ref to="..." /]`, `[b]...[/b]`,
`[int-link to="..."]...[/int-link]`, Markdown destinations, code, table
delimiters, `{{token}}`, `{{DWPROTECT...}}` and `{{DWDATE...}}` intact.
Translate visible link text only. Preserve duplicate source markers and broken
source URLs and report them as upstream bugs.

## Step 5. Return four sections in English

Follow the [worked format](references/examples.template.md). Write “None”
for an empty section.

1. **Findings table.** Severity | Original (<locale>) | Replacement (<locale>) |
   English meaning before and after | Rule / source | Action. Sort Critical,
   Terminology, Orthography, Style. Count repeats. Use Mechanical, Confirm with
   <locale> reviewer, or Upstream bug.
2. **Rewritten <language> text.** Return the full passage with original layout.
   Add a literal English back-translation for substantial changes. Label it
   ready to paste only after raw source alignment and token verification.
   Otherwise mark display-only and state what is missing.
3. **Glossary and style proposals.** Separate suggested changes to approved
   wording from fixes applied. Give the kind, candidate and English rationale.
4. **Uncertainties and English alignment.** List failed reads, conflicts,
   source defects and decisions requiring native or clinical review.

Before sending, recheck all numbers and tokens, read the warning back in
English and verify that every meaning change has an action and a source.
