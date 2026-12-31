# Native Reviewer Kit

Give a native speaker and an AI interviewer one hour to turn corrections into
a reusable audit skill. This adapts [Zola Gonano's Persian workflow](../persian-audit-skill/README.md).
Start with one warning, a dose and duration table, an effect description and
a first-person report. Bring both raw English and existing translations.

Copy this directory for the language. Replace `<locale>` with the registry code,
`<language>` with its name and `<skill-id>` with a lowercase slug (for example,
`zh-hans` for `zh-Hans`). Keep the reference filenames so links still work.

## The one-hour interview

Paste this prompt with the samples and [SKILL.md](SKILL.md).

> Grill me as a native reviewer. Ask one question at a time. Show two plausible
> translations in context, ask which I would publish and why, then try my rule
> on a counterexample. Let me reject both. Record the literal English meaning,
> scope and exceptions. Read each decision back to me. Leave unresolved choices
> open and distinguish my preferences from approved terms.

| Minutes | Ask the reviewer | Record |
| --- | --- | --- |
| 0-10 | Who reads this? How would a textbook, a table and a narrator say the same thing? | Region, script and three contrasting sentences |
| 10-25 | Which term changes the medical meaning? Does the heading differ from running prose? | [Glossary overrides](references/glossary-overrides.template.md) by kind, with English glosses |
| 25-35 | How do you pronounce the generic name? Which identifiers must stay Latin? | Substance table keyed by slug, including uncertain names |
| 35-45 | Read a decimal dose and a time range aloud. What fits a narrow cell? | [Unit table and orthography](references/orthography-and-style.template.md), including plural forms |
| 45-55 | Repair the warning, then audit an unseen passage. What did the AI overcorrect? | [Worked audits](references/examples.template.md) and exceptions |
| 55-60 | Which decisions generalize? Which still need a specialist? | Final skill, draft rules and outstanding questions |

## Handoff

Attach the completed skill and references in chat or install the copied folder
under `.agents/skills/dosewiki-<skill-id>-audit/`. Date the glossary snapshot and
both tables. Hand the maintainer five items: the skill with examples, proposed
glossary overrides, a Postgres style-guide draft, the substance table and the
measurement table. An hour can establish conventions. Mark unsampled rows pending.

Use a [draft document](../../../data/i18n/style-guides/README.md) as the JSON
model. Write one actionable rule per decision and give each example a unique
`id`, Unix millisecond `addedAt`, English `source`, target `before` and `after`,
and English `why`. Have the reviewer check a fresh audit against the source.
Route proposals to a human editor in `/dev/glossary`. No interview or agent
report grants approval or permission to write.
