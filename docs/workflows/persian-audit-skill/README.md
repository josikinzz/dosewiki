# dose.wiki Persian (`fa`) Audit & Uniform Rewrite Skill

A Markdown-only Agent Skill for auditing and uniformly rewriting existing Persian translations from [dose.wiki](https://dose.wiki) / [fa.dose.wiki](https://fa.dose.wiki) against the confirmed 694-term Persian glossary, `substance-names/fa.json`, accessible Iranian pharmacology terminology, and strict academic Persian orthography.

## Contents

- [SKILL.md](SKILL.md) — Core workflow, authority hierarchy, 4-part output format, and self-check list.
- [references/glossary-live-snapshot.md](references/glossary-live-snapshot.md) — Dated snapshot (`2026-12-31`) of all **694** human-reviewed terms from `https://dose.wiki/api/v1/glossary?locale=fa` (with manual `curl` refresh instructions).
- [references/substance-names.md](references/substance-names.md) — Dated snapshot (`2026-12-31`) of all **212** entries from `data/i18n/substance-names/fa.json` in `josikinzz/dosewiki`, plus silent-letter transliteration rules and Latin-script rules.
- [references/supplement-terms.md](references/supplement-terms.md) — Missing pharmacology terms (`depressant` → `تضعیف‌کننده دستگاه عصبی مرکزی`, `CNS` → `دستگاه عصبی مرکزی`, everyday loanwords like `اوردوز`/`آگونیست`/`متابولیت`), banned legacy drift terms, and proposed overrides for stiff approved terms.
- [references/orthography-and-style.md](references/orthography-and-style.md) — Voice/register rules, strict academic orthography (no tanwin in prose, full hamza rules, ZWNJ, Persian `ی`/`ک`, Persian punctuation), Western numerals (`0-9`), prose-vs-table units, marker/URL preservation, and genre-specific rules.
- [references/examples.md](references/examples.md) — Worked 4-part audit examples grounded in live `fa.dose.wiki` pages (`alprazolam`, `psilocin`, `effects/sedation`), plus dosage table/UI label and trip report examples.

## How to Use (For Maintainers Who Don't Read Persian)

All reports are written in **plain English** with literal back-translations, rule citations, and an `Action` column (`Mechanical`, `Confirm w/ fa reviewer`, or `Upstream bug`) so a maintainer who does not read Persian can triage findings safely without approving blindly. Remember `dose.wiki`'s policy: agent flags are **advisory**; only a human reviewer approves changes in `/dev/glossary`.

### Running Locally Against `josikinzz/dosewiki`

In `josikinzz/dosewiki`, `.gitignore` intentionally ignores `/.claude/` and `/.agents/` (`# Agent tooling stays local`). Copy or clone this folder directly into your local skills directory:

- **Claude Code:** `.claude/skills/dosewiki-fa-audit/`
- **Antigravity / Codex / Agent Skills runners:** `.agents/skills/dosewiki-fa-audit/`
- **Standalone chat / LLM prompt:** Attach `SKILL.md` along with the relevant file(s) from `references/` and paste a Persian snippet, EN+FA pair, or `dose.wiki` slug/URL.

By default, the skill stays **report-only in chat** and outputs:
1. Findings table (`Severity`, `Original (FA)`, `Replacement (FA)`, `English meaning / what changed`, `Rule / Source`, `Action`)
2. Clean rewritten Persian text ready to paste (plus a short English back-translation check when phrasing changes substantially)
3. Glossary & style proposals (never silently overriding live approved terms)
4. Unresolved uncertainties / EN-alignment checks

> **Note for PRs to `josikinzz/dosewiki`:** Because `/.claude/` and `/.agents/` are gitignored upstream, sharing this skill inside the `dosewiki` repository itself requires placing it in a tracked folder (for example `docs/workflows/persian-audit-skill/`) after maintainer sign-off — or linking this standalone repository from an Issue or `docs/workflows/`.

## Refreshing the Glossary Snapshot

Run manually when network access is available:

```bash
curl -sS --fail-with-body -L "https://dose.wiki/api/v1/glossary?locale=fa&limit=1000"
curl -sS --fail-with-body -L "https://dose.wiki/glossary.md?locale=fa"
```

If `curl` fails (e.g. HTTP 503), report the error before falling back to the bundled snapshot.

## Key Upstream `dosewiki` Issues Discovered (`2026-12-31`)

1. **`Depressant` / `CNS` missing from the 694-term live glossary** — resulting in at least 5 inconsistent renderings (`کاهنده`, `مضعف`, `مضعّف`, `مهلّه`, `ترکیبات بازدارنده`) and split `سیستم عصبی مرکزی` vs `دستگاه عصبی مرکزی`.
2. **`locales.mjs` rule 2 contradicts `substance-names/fa.json`** — `locales.mjs` says substance names stay in Latin script, while `data/i18n/substance-names/fa.json` (212 entries) and `fa.dose.wiki` transliterate them.
3. **`data/i18n/substance-names/fa.json` gaps/typos** — `"pseudoephrine"` is missing `d`, and `"psilocybin"` has no standalone entry (only `"psilocybin-mushrooms"`).
4. **Live `fa.dose.wiki/psilocin`** mixes 63× wrong `پسیلوس*` (pecilocin), 63× `سیلوس*`, and raw English `psilocin`/`psilocybin`, plus wrong dose/duration labels (`خفیف`, `معمول`, `اثرات پس از قطع`).
5. **Live `fa.dose.wiki/effects/sedation`** contains broken internal link URLs missing a slash (e.g. `https://fa.dose.wiki/effectsmuscle-relaxation`).
6. **`Near universal` (`frequency`)** in the live glossary uses tanwin (`تقریباً همگانی`).
7. **`Come Up` (`enum:duration-stage`) vs `come-up` (`register`)** use swapped primary renderings (`اوج‌گیری اثر` vs `شدت گرفتن اثر`).
8. **Duplicate `[citation needed][citation needed]`** exists in the English sources of `alprazolam` and `psilocin`.
