# Advisory style guide drafts

These 13 proposals await native review and human editor approval in Postgres.
They have no runtime effect. The Persian workflow has its own
[reviewer references](../../../docs/workflows/persian-audit-skill/README.md).

Each file is a [StyleGuideDocument](../../../lib/translation/styleGuideTypes.ts)
for the target of a `translationReviewEntries` row with scope `style-guide`.
The store supplies the revision. Examples are constructed teaching pairs.
Only `after` proposes wording. Never publish `before` as a translation.

Compare each term with the approved glossary by kind, check regional usage,
and resolve conflicts in the workbench before adoption. Keep agent findings
advisory under [ADR 0003](../../../docs/adr/0003-advisory-review-flags.md).
Run `bun run test:workflow -- scripts/translation/style-guide-drafts.test.mjs`
to check structure. Passing does not establish linguistic or clinical accuracy.
