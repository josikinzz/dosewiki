# Public language glossaries

`/glossary` uses one shared glossary renderer. English shows the reference definitions;
`zh.dose.wiki/glossary` and `ru.dose.wiki/glossary` show the language's translations
and per-term suggestions, including terms without a translation. Languages without
a mirror use `/glossary?locale=<code>`. Old `/glossary/<code>` addresses permanently
redirect to the corresponding merged page. `/glossary/languages` lists participating
translation languages with stored rows. Translation terms show an English definition,
source usage, and one of four statuses: "Checked by a person", "Machine suggestion",
"Live, not yet checked", or "Not translated yet". Human-checked badges are green;
unchecked badges are red, with readable status text in both themes.
Category, status, and search filters combine. The public projection excludes
reviewer identity and private feedback. Pending workbench drafts are shown as
proposed wording (a suggestion) while the effective approved term remains
unchanged.

The page is the public place to crowdsource a language's terms. A banner above
the list invites readers to help and explains that the suggest button on any
term opens its proposal box; the reference page shows the same banner, pointing
at the language glossaries instead. A progress line
counts terms checked by a person. Checked terms appear first. The "Needs a
person" section follows, and volunteers can select the same status filter to
see just those terms. A term
counts as checked when its live wording was approved through the workbench by
the person recorded on the row. Review history starts on 2026-09-25, so
`lib/translation/preHistoryGlossaryReview.ts` also counts the approved rows a
person set before that date and nobody has changed since, for the languages
and kinds it lists: the Chinese Subjective Effect Index names, categories,
subcategories and replication terms. The same rows leave the review inbox's
"never checked" list.

The directory ranks languages by the number of distinct people who approved
current, verified wording. Ties use the number of required terms checked by
a person, then total approvals and the English language name. Within a
language, checked terms with more distinct approvers come first. Live unchecked
terms follow, then machine suggestions and missing terms. Within each group
and reviewer count, `sortByReviewPriority` puts the harm-reduction register,
labels and scales first, followed by the Subjective Effect Index, site wording,
chemical classes and reagent names. Approval counts use each review actor once
per language or term, matching the exact current translation and ignoring
pending edits and votes. The database returns only aggregate counts for
ordering. The client receives the resulting order. Clicking a term opens its suggestion box in place,
one term at a time. The box leads with the reader's own translation and an
optional reason; "Looks right" / "Needs improvement" reactions sit below it and
appear only when there is wording to react to.

A term is "Checked by a person" only when the newest recorded approval carries
the exact live wording and names the reviewer the row names, the same rule the
workbench applies. The comparison runs in the rendering SQL, so no reviewer
identity leaves the database. Legacy approvals without that record read "Live,
not yet checked" until someone confirms them in the workbench.

An approved term can also show two reviewed details. Accepted variants are
other wordings that read well in running text; they appear under the
rendering on an "Also written" line, and the search box matches them. A usage
note is a short note the language's reviewers wrote in that language; it
appears below the English definition, labelled as the translators' note. Both
come only from the approved row. A draft's variants or note never reach the
page, and a term whose only rendering is a draft shows neither. The source,
where the approved wording comes from, appears after the translators' note on
a "Source" line, also from the approved row only. It is plain text: a URL in
it is not made a link. The label-only flag stays in the workbench and is not
part of the public payload. For a label-only term the page shows no prose
example.

Each term may show one in-context example: the first current usage from its
source-usage list whose segment has a stored translation in that language, with
the English and the stored translation both trimmed around the term (the shared
term matcher in `scripts/translation/term-match.mjs` finds the English form).
A passage carrying the standard rendering is preferred, then one carrying an
accepted variant. A term without such a usage shows no example. Status and link copy come from the
UI catalog (`languageGlossary.*` message IDs). Pages and transactional feedback validation use the same
single-query snapshot of canonical and review rows. Feedback versions and release
evidence include the review revision, so an intervening draft, approval or restore
invalidates older feedback forms and readiness evidence even if wording repeats.

## Page size, loading and machine access

The server renders every term in display order, with its rendering, variants,
definition, translators' note, source, status and category, so search,
filters, counts and browser find-in-page cover the whole list as soon as the
page loads, and readers and crawlers without JavaScript see every term. Each
row has a stable anchor (`#term-<slug>` from the English term, built by
`glossaryTermAnchors`), so a link can point at one term.
The rows reach the browser once as compact arrays (`packGlossaryEntry` in
`languageGlossary.ts`; the feedback version is rebuilt from its timestamp and
review revision) and once as HTML. The row markup carries no utility classes
or inline icons: `LanguageGlossaryPage.module.css` styles it from the list,
and the icons are CSS masks. Keep it that way, because every byte per row is
paid about 700 times; the largest language stays under about 700 KB of HTML.

In-context examples are not in the HTML. After hydration a language page
fetches them from `/glossary-page.json?locale=<code>&view=examples`
(CDN-cached for 60 seconds, `noindex`) and adds them to the rows; a failed
load shows an error with a retry button and leaves the rows as they are.
Without `view`, `/glossary-page.json?locale=<code>` still returns the full
entry list with examples, as before.
"Where it is used" loads its links only when a reader opens it, from
`/api/glossary-usage`, which returns titles and links but never the matching
paragraph text.

The page data comes from public data caches: the language's renderings and the
English definitions (60 seconds, so an approval shows within a minute, as
before), the required term list (300 seconds), and the in-context examples (300
seconds, read only by `/glossary-page.json`). A stale entry is served while it
refreshes in the background. Next skips the cache lookup for a cached read
inside another, so the examples entry leaves its own cache context to read the
English sentences that use each term. Those are kept for an hour and shared by
every language, because finding them reads the whole corpus: with regular
traffic a corpus edit takes up to about 70 minutes to change an example, while
a new translation still shows after the examples entry's five minutes. The
sentence search reads the public corpus through the uncached read adapter, 32
substance documents per page; the cached adapter pages 4 at a time so each page
fits a cache entry, which made a cold examples fill about 145 sequential page
reads (15 to 18 seconds on production). The in-process usage index behind
examples and "Where it is used" lives for five minutes. "Where it is used" is
served from the old index while it rebuilds; a failed rebuild is logged and
retried after 60 seconds while the previous index keeps serving, and once that
index is 30 minutes old, requests fail with an error instead of serving it. The
example sentences are kept for longer, so they wait for the rebuild and are
never stored from an index older than five minutes.

The hourly `/api/warm` cron on the public deployment requests `/glossary` on
the apex and on every mirror host before it warms substance pages. Every sixth
hour (UTC) it also requests each mirror's examples URL, which reads the whole
article corpus when its entry has expired. The post-promotion warm in the
[deployment runbook](../operations/deployment.md#build-and-release-sequence)
requests the same URLs on every host it is given.

Each glossary page links a machine-readable copy for AI agents and scripts and
declares it with `<link rel="alternate">`: `/glossary.md?locale=<code>`
(Markdown, approved rows only) and `/api/v1/glossary?locale=<code>` (JSON).
Both take `term`, `q`, `kind`, `limit` and `offset`; see
[the API contract](../api.md#glossary) and the
[locale mirrors runbook](../operations/locale-mirrors.md#search-indexing-and-agent-access).

The language icon on every dose.wiki homepage opens the site language picker.
Translated homepages also show a book link to the current language's glossary.
On phones, both controls use icons with accessible labels. The English homepage
shows only the language icon. The picker preserves the directory ranking and
keeps English first. The Effect Index homepage keeps its own navigation.

Chinese and Russian use their mirror hosts. Arabic, Czech, Dutch, French,
German, Hindi, Japanese, Korean, Polish, Portuguese and Spanish use public
[reader paths](../operations/locale-mirrors.md#public-reader-paths).
For example, selecting Spanish opens `/read/es` and its book link opens
`/read/es/glossary`. The original glossary links remain valid.

## Translation credits

Each translation language can credit the people who contributed to it. A credit
names an existing contributor profile and adds one contribution line; it is
stored per locale as `translationCredits` on the About `siteConfig` document
(`{ [locale]: [{ profileKey, contribution }] }`, at most 24 per language, 240
characters per line). Admins edit it at `/dev/writing/about` (Writing, About), in the
Translation credits section below the Founders list, and publish it with the
About save. `/glossary/[locale]` and that locale's mirror of `/about` and
`/glossary` show a "Translation contributors" block (`translationCredits.title`)
with each display name linking to the profile's first external link, or to its
`/contributors/<key>` page, followed by the contribution line. Only public
profile fields reach the page. With no credits the block is omitted.

## Feedback boundary

The public `/api/glossary-feedback/identity` GET establishes an HttpOnly, SameSite=Strict
browser cookie and returns only that browser's current reaction. Its read budget
is separate from `/api/glossary-feedback` POST, which requires same origin, the existing public feedback rate
limit, the existing Turnstile configuration, and the exact public-intake token.
`SITE_FEEDBACK_IP_HASH_SECRET` (or the existing documented feedback-secret
fallback) hashes this random cookie identity. No raw IP address is stored.
Clearing cookies permits another browser identity; this is not one vote per human.

`glossaryFeedback:create` and `glossaryFeedback:createReaction` are the only
added service operations. Both are create-only, validate the current term inside
the serializable transaction, and obey the global write freeze. No public
operation edits glossary content, approves terms, or enqueues translation work.

A term with no rendering in the language takes a first translation: its
version is `MISSING_RENDERING_VERSION`, the stored target is empty, and the
suggestion must carry a translation, not only a comment. The term must have an
English definition or a rendering in some language (`isKnownGlossaryTerm`), and
the version goes stale as soon as any rendering exists. Such a term takes no
reactions. In the workbench it reads "not translated yet".

Suggestions retain locale, term, target snapshot and exact version. The same
browser and request ID replay without another row. Reusing an ID for different
content fails. Reactions are append-only events: the latest event per browser,
term and version is the effective choice. A clear event removes that choice
from aggregates. Reactions do not create queue tasks and totals are private.

`/dev/glossary` exposes the existing review queue through a glossary adapter,
plus reaction totals and release diagnostics. The route and native callable both
require Translator access to the selected locale; admins retain access. Review
status changes update only feedback metadata. Public artifacts contain no
review UI or editorial credential.

## Website readiness

The required term set uses the same `collectGlossaryTerms` producer as drafting.
Every required term must exist, have a nonempty target, and be approved; any
remaining draft also prevents completion. Definitions alone and zero draft
counts cannot certify required-term coverage.

`src/i18n/languageReleases.json` is an explicit, reviewed release ledger. It
starts empty because this implementation verified no live release. A record is:

```json
{
  "locale": "nl",
  "host": "nl.dose.wiki",
  "checkedRevision": "<40-character source commit>",
  "checkedAt": "<ISO date>",
  "expiresAt": "<ISO date>",
  "glossaryRevision": "<digest from the readiness endpoint>",
  "contentCoverage": true,
  "interfaceCoverage": true,
  "routesVerified": true,
  "deploymentUrl": "https://<verified-deployment>.vercel.app",
  "released": true
}
```

Only record this after the locale runbook's content and rendered-interface
coverage checks, route checks, deployed revision verification and explicit
release approval. The record's host must be the verified DoseWiki subdomain.
A glossary/required-corpus change or expired record makes evidence stale and
returns the destination to the glossary. `/api/dev/glossary-readiness?locale=`
exposes the current digest and evidence to translators for their locales. Cached public
projections refresh within 60 seconds; the required corpus refreshes in five
minutes. The ledger does not deploy or configure a host.

## Release and recovery

Release the editor review surface and public intake artifacts with their existing
credential tiers. Retain submitted feedback on application rollback. Remove a
release ledger record or set `released` false to withdraw a website
destination; this preserves its glossary.

Two tests cover this feature. `src/app/api/glossary-feedback/route.test.ts`
runs the real `POST` route and the glossary feedback handlers against isolated
PGlite with every migration applied. It
checks that approved wording stays public over a pending draft, that feedback
on stale wording is refused, that wrong credentials, unassigned reviewers and
frozen writes are denied, and that foreign origins and rate-limited requests
are rejected. `src/features/language-glossary/languageGlossary.test.ts` checks
that the public projection lists missing translations, exposes only reader
fields, carries variants, the usage note and the source only for approved
rows, and never exposes the label-only flag.

No automated test covers the glossary UI or website readiness. Check these by
hand in a browser: bilingual filtering, failed drafts and retries, menu focus,
and each readiness state (missing terms, drafts, missing checks, expired
evidence, and a complete release). Public routing also needs a
production-shaped build and browser checks.

## Glossary interface languages

The English reference is at `dose.wiki/glossary`. Chinese (`zh-Hans`) and
Russian (`ru`) use `zh.dose.wiki/glossary` and `ru.dose.wiki/glossary`.
Arabic (`ar`), Czech (`cs`), German (`de`), Spanish (`es`), Persian (`fa`), French (`fr`),
Hindi (`hi`), Japanese (`ja`), Korean (`ko`), Dutch (`nl`), Polish (`pl`),
and Portuguese (`pt`) use `dose.wiki/glossary?locale=<code>` and have no
language host. Glossary participation does not release a whole-site mirror.

Every translation glossary loads its own compiled catalog inside the shared
route, including languages without a site mirror. Only that language's catalog
is passed to the client. The page, contribute banner, filters, suggestion form,
feedback notices, usage controls (including the source-coverage hover tooltip)
and review badges are localized. Definitions,
English terms and English source examples remain English. Badge colors and the
shared renderer are unchanged.

`src/i18n/glossaryMessageSeeds.json` contains editable interface translations,
not term definitions or records of human review. `uiMessageSeeds.ts` includes
these in the existing catalog producer. Regenerate each affected locale with
`bun --preload ./scripts/postgres/preload-server-only.ts scripts/translation/ui-catalog.ts --locale <code> --offline --write`.
Offline compilation changes local artifacts only and does not establish current
workbench approval. No automated test checks the localized glossary pages, so
open each affected locale's page and check its controls, placeholders, forms
and badges.
