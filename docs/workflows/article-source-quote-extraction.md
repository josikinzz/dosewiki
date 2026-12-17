# Article-source quote extraction contract

This is the shared contract for the per-section quote-extraction adapters (intro text, pharmacology, dosage and duration, subjective effects, tolerance, history and culture, legality). An adapter supplies the family, inclusion rules, exclusions, title, and output filename. This file supplies source access, coverage, verbatim output, and completion. It covers an extraction run by hand or by an agent; `bun run batch:extract` follows the prompts in `content/prompts/extraction/` and writes its own heading, empty-source markers and output path through `scripts/batch/extract-quotes/formatter.mjs`.

## Inputs and source access

Work on one named substance slug and one adapter at a time. Read production article-source documents through `createDataClient()` from `scripts/lib/data-client.ts` using the scoped `articleSourceMigration` intent (`DATA_ADMIN_TOKEN_ARTICLE_SOURCE_MIGRATION`), with an explicit read target as [data credentials](../operations/data-credentials.md) describes. Extraction only reads.

The query result is the source of truth for this run. It contains a `sources` array and a `contents` object keyed by source `id`. A `null` result means that the slug has no article-source document; report that condition instead of inventing source content.

## Coverage

Inventory the `sources` array in its returned order and account for every `id` exactly once. Apply the adapter's explicit exclusions first and record each as `excluded` without evaluating its content. Search every eligible source's whole `contents[id]` value for matching material; a match anywhere in the value counts. Completion requires a one-to-one match between inventory and output sections: no missing IDs, duplicate IDs, or unclassified sources.

## Extraction and output

1. Apply only the selected adapter's inclusion and exclusion rules.
2. Copy matching text verbatim. Preserve wording, headings, lists, tables, units, warnings, qualifications, and surrounding context needed to retain meaning.
3. Begin the document with `# <adapter title>`, then write one section for every source in source order:

   ```markdown
   ## Source: {displayName} (`{id}`)

   [verbatim matching text]
   ```

   When a source has no matching text, use `_No {family} content found after complete source read._`. For an adapter exclusion, use `_Excluded by the {family} adapter._`.
4. Write the finished document to `quotes/<family>-quotes/<adapter filename>`. Create that family directory when needed.

## Completion check

- The read used an explicit Postgres target and the scoped intent.
- Output section count equals `sources.length`, and each returned source `id` occurs once.
- Every eligible source was searched in full; every exclusion is named by the adapter.
- Matches are verbatim, and every eligible zero-match source has the explicit empty-result sentence.
- The file is under `quotes/<family>-quotes/` at the adapter's exact path.
