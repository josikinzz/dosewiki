---
name: dosewiki-fa-audit
description: Audits and uniformly rewrites existing Persian (fa) translations from dose.wiki / fa.dose.wiki against the confirmed 694-term Persian glossary, substance-name transliteration rules, accessible Iranian pharmacology style, and strict academic Persian orthography. Built so non-Persian-speaking maintainers can review findings safely with English explanations, back-translations, and human-review triage flags. Use when reviewing, QA-checking, normalizing, or rewriting fa.dose.wiki pages, pasted Persian substance/effect/library/trip-report text, EN+FA pairs, tables, or UI labels — especially to catch terminology drift (e.g. کاهنده/مضعف/مهلّه vs تضعیف‌کننده دستگاه عصبی مرکزی), silent-letter mistransliterations (e.g. پسیلوسین vs سیلوسین), tanwin, ZWNJ, mixed units, or broken markers.
---

# dose.wiki Persian (`fa`) Audit & Uniform Rewrite Skill

Audit existing Persian (`fa`) translations from `dose.wiki` / `fa.dose.wiki`, flag every non-uniformity or error, and produce a clean, uniform, accessible rewrite. **Assume the operator does not read Persian:** write all explanations, rule citations, back-translations, proposals, and triage notes in **plain English** so a non-Persian-speaking maintainer can inspect every change before approving or handing it to a native Persian reviewer.

This skill is **audit & rewrite only** (not fresh EN→FA drafting from scratch) and **report-only in chat by default** — never edit local files or write to the database unless the user explicitly asks. Remember `dose.wiki`'s editorial rule: agent flags are **advisory**; only a human reviewer sets approval status in `/dev/glossary`.

## Reference Files (Load as Needed)

- [references/glossary-live-snapshot.md](references/glossary-live-snapshot.md) — Dated snapshot of all **694** human-reviewed terms from `https://dose.wiki/api/v1/glossary?locale=fa` (authoritative).
- [references/substance-names.md](references/substance-names.md) — **212** entries from `data/i18n/substance-names/fa.json` plus silent-letter transliteration rules and what stays in Latin script.
- [references/supplement-terms.md](references/supplement-terms.md) — Supplement table for terms **missing** from the live glossary (locked `depressant` / `CNS`, everyday loanwords like `اوردوز`/`آگونیست`/`متابولیت`), banned legacy drift terms, and proposed overrides for stiff approved terms.
- [references/orthography-and-style.md](references/orthography-and-style.md) — Voice/register, strict academic orthography (no-tanwin table, hamza, ZWNJ, `ی`/`ک`, punctuation), numerals, units, markup/citation preservation, and genre-specific rules.
- [references/examples.md](references/examples.md) — Worked 4-part before/after audits grounded in real `fa.dose.wiki` pages (`alprazolam`, `psilocin`, `effects/sedation`, dosage table, UI label, trip report).

## Authority Hierarchy (When Rules Compete)

Apply rules strictly in this order:

1. **Safety, meaning, and inline structure:** Never alter warnings, uncertainty/hedges, numbers, dosages, citation markers, link URLs, tags, or placeholders.
2. **Confirmed live glossary (`glossary-live-snapshot.md`, refreshed if online):** **Authoritative.** Do not silently override an approved rendering. If an approved term feels too stiff/formal or contains tanwin (e.g. `تقریباً همگانی` for `Near universal`), keep it where matched and log an alternative in **Section 3 (Glossary & style proposals)**.
3. **Substance names (`substance-names.md`):** Transliterate standard drug/plant names using standard pharmacological pronunciation (e.g. `psilocin` → `سیلوسین`, NOT `پسیلوسین`/pecilocin; `psilocybin` → `سیلوسایبین`). Keep acronyms/coded chemicals, receptors, enzymes, and statutory/brand codes in Latin script.
4. **Supplement table (`supplement-terms.md`):** Applies only to terms **not** in the live glossary (such as `depressant` → `تضعیف‌کننده دستگاه عصبی مرکزی`, `CNS` → `دستگاه عصبی مرکزی`, `overdose` → `اوردوز`).
5. **Orthography & style (`orthography-and-style.md`):** Full rewrites for clarity, flow, accessible Iranian Persian register, strict academic orthography (no tanwin in free prose, full hamza rules, ZWNJ, Persian `ی`/`ک`, Persian punctuation), Western numerals (`0-9`), and prose-vs-table units.

## Input Modes & Workflow

Accept **any** of these inputs:

- **Persian-only text** (pasted snippet or full page)
- **EN + FA pair** (English source side-by-side with Persian text)
- **`dose.wiki` slug or URL** (e.g. `alprazolam`, `effects/sedation`, `https://fa.dose.wiki/psilocin`)

### Step 1 — Gather Context & Refresh Glossary (When Possible)

- If network access is available, fetch the live glossary to ensure the snapshot is not stale:
  ```bash
  curl -sS --fail-with-body -L "https://dose.wiki/api/v1/glossary?locale=fa&limit=1000"
  ```
  (Use `--fail-with-body` so HTTP 4xx/5xx responses fail loudly instead of returning an error page with exit 0. If the request fails, **report the HTTP status/error in Section 4** before falling back to the bundled snapshot. Check `meta.total` and `meta.next_offset`; fetch subsequent pages with `&offset=<next_offset>` if needed. Human-readable mirror: `https://dose.wiki/glossary.md?locale=fa`.)
- If given a `dose.wiki` slug or URL (or a recognizable page snippet with network access), **prefer the JSON API** because it preserves raw editable tokens (`[cite:id]` and `[citation-needed]`):
  - Substances: `https://dose.wiki/api/v1/substances/<slug>` and `?locale=fa`
  - Effects: `https://dose.wiki/api/v1/effects/<slug>` and `?locale=fa`
  - Library articles: `https://dose.wiki/api/v1/articles/<slug>` and `?locale=fa`
  - Replications: `https://dose.wiki/api/v1/replications/<slug>` and `?locale=fa`
  - Trip reports: `https://dose.wiki/api/v1/reports/<slug>` and `?locale=fa`
  Fetch with `curl -sS --fail-with-body -L`; if a read fails, report the error in **Section 4**. Do **not** treat rendered `.md` endpoints (`https://fa.dose.wiki/<slug>.md`) as paste-ready source: `lib/agent-markdown/renderers.ts` converts `[cite:id]` to `[1]` and `[citation-needed]` to `[citation needed]`, which the article parser does not recognize.
- If offline or given only rendered Markdown/web-copied text with no editable source tokens, audit strictly against the bundled reference snapshots and mark the rewrite **NOT ready to paste until an editor restores original `[cite:id]` / `[citation-needed]` tokens**. State this clearly in **Section 2** and **Section 4**.

### Step 2 — Identify Content Type

Apply the genre rules in [references/orthography-and-style.md](references/orthography-and-style.md):

- **Encyclopedic articles** (substance, effect, library): accessible, neutral Iranian Persian (`فارسی معیارِ روان و همه‌فهم`), Persian unit names in prose (`میلی‌گرم`, `میکروگرم`, `میلی‌لیتر`, `ساعت`).
- **Tables, dosage boxes, headings, and UI labels**: concise, exact standard glossary **Rendering** (no loose prose variants), keep **Latin unit symbols** (`mg`, `ug`/`µg`, `ml`, `g`, `kg`, `h`, `min`) in tables and dosage boxes.
- **Trip reports**: keep first-person voice and emotional tone without slipping into heavy street slang; keep medical, pharmacological, and substance terms uniform.
- **Replications & contributor profiles**: concise, neutral, glossary-exact replication names.

### Step 3 — Audit Line by Line

Check every sentence for:

1. **Critical / factual / fidelity defects** — mistranslations (e.g. `discouraging` → `دلسردکننده`), flipped/dropped warnings, weakened hedges, altered numbers, wrong substance identities (`پسیلوسین` = pecilocin, not psilocin), clinical misnomers (`After Effects` → `اثرات پس از قطع`), or dropped/duplicated markers.
2. **Terminology uniformity** — mismatches against the 694-term live glossary, `substance-names.md`, or `supplement-terms.md`; mixing a standard rendering and a variant on the same page; leftover untouched English common substance names (`psilocin`, `psilocybin`); legacy banned words (`کاهنده`, `مضعف`, `مضعّف`, `مهلّه`, `ترکیبات بازدارنده` for depressant, `سیستم اعصاب/عصبی مرکزی`).
3. **Strict academic orthography** — Arabic `ي`/`ك` → `ی`/`ک`; missing/wrong ZWNJ (`می‌شود`, `تضعیف‌کننده`, `بنزودیازپین‌ها`, `به‌طور`, `روان‌گردان`, `بی‌هوشی`); **tanwin in prose** (`مثلاً` → `به‌طور مثال`, `معمولاً` → `به‌طور معمول` / `اغلب`, `احتمالاً` → `به احتمال زیاد` / `ممکن است`, etc.); hamza rules (`مسئله`, `تأیید`, `تئوری`, `مؤثر`, `رئیس`); unnecessary shadda (`مشدّد`, `سمّی`, `مهلّه‌ها`, `مضعّف‌ها`); Persian punctuation (`،`, `؛`, `؟`, `«»`); Western digits `0-9` (convert any Persian `۰-۹` back to `0-9`); invisible BiDi isolates (`\u2066`/`\u2069`) if present; prose units spelled in Persian vs Latin symbols in tables/dosage boxes.
4. **Grammar, register & readability** — plural nouns after numerals (`4 سطوح` → `4 سطح`), awkward English calques, overly archaic/bureaucratic diction, spacing around `[cite:...]`, `[citation-needed]`, `نیازمند ارجاع`, and Markdown links. **Full rewrites are allowed** so the text reads smoothly for non-chemistry readers **without** removing or simplifying chemistry/pharmacology terms. Add parenthetical English on first mention **only** for rare, untranslatable, or ambiguous chemical/pharmacological terms — never add unasked-for explanations or extra sentences.

### Step 4 — Preserve Non-Prose Syntax Verbatim

- Keep every `[cite:...]`, `[citation-needed]`, `[ref to="..." /]`, `[b]...[/b]`, `[int-link to="..."]...[/int-link]`, Markdown link destination `](https://...)`, `{{token}}`, `{{DWPROTECT...}}`, and `{{DWDATE...}}` **verbatim**.
- For web-copied `نیازمند ارجاع` or rendered `[1]` / `[citation needed]` (from `.md` or browser copy), keep them intact only for reference, fix broken spacing (e.g. `است.نیازمند ارجاع این دارو` → `است. [نیازمند ارجاع] این دارو`), and explicitly mark the rewrite **not ready to paste** until original `[cite:id]` / `[citation-needed]` tokens are restored from `/api/v1/` or the workbench.
- Do **not** silently repair broken upstream URLs (e.g. `effectsmuscle-relaxation`) or duplicate `[citation-needed][citation-needed]` markers from the English source — preserve them and report them in **Section 4**.

### Step 5 — Emit the 4-Part Output (English-Led for Non-Persian Maintainers)

Always respond using these exact four sections (in order), keeping all commentary in **plain English**:

1. **Findings table** — columns: `Severity` (`Critical` / `Terminology` / `Orthography` / `Style`) | `Original (FA)` | `Replacement (FA)` | `English meaning / what changed` | `Rule / Source` | `Action` (`Mechanical` / `Confirm w/ fa reviewer` / `Upstream bug`). Order by severity (`Critical` first). Give literal English back-translations for any meaning-affecting change (`Original means X → Replacement means Y`) so a non-Persian reader can verify the fix without guessing. Summarize repeated occurrences (e.g. `پسیلوسین` 63×) with representative spans.
2. **Rewritten Persian text** — complete, clean Persian text preserving original paragraph/line structure, Markdown headings, tables, numbers (`0-9`), and verbatim markers/URLs. Label it **Ready to paste** only when the input carried editable source tokens (`[cite:id]`, `[citation-needed]`, e.g. from `/api/v1/` or `/dev/glossary`); otherwise label it **Display-only — NOT ready to paste (restore original `[cite:id]` / `[citation-needed]` tokens first)**. Immediately below it, add a 1–2 line **Back-translation check (EN)** only when a full sentence was substantially rephrased for fluency or meaning — confirming no warning, hedge, or fact changed.
3. **Glossary & style proposals** — clearly separated from applied fixes, written in English with the Persian candidate beside it: missing terms to add in `/dev/glossary`, stiff approved terms or approved tanwin entries (e.g. `Near universal` → `نزدیک به همگانی`, lit. *"close to universal"*) worth revisiting, or internal glossary clashes noticed on this page. Note that live glossary and style-guide edits in `dose.wiki` live in Postgres (`/dev/glossary`), not in Git. Write *"None."* if empty.
4. **Unresolved uncertainties / EN-alignment checks** — anything you could not verify (missing English source, ambiguous chemical term, upstream duplicate `[citation-needed]`, broken upstream URL, conflicting dosage references, or uncertain transliteration of an unlisted compound). Clearly flag items that **require a native Persian speaker** before publication. Write *"None."* if empty.

## Final Self-Check Before Sending

- [ ] Every approved glossary match checked against `glossary-live-snapshot.md` (and not silently overridden)?
- [ ] Every substance name checked against `substance-names.md` (no `پسیلوسین`, no `پسودو`, no stray English common substance names)?
- [ ] `depressant` → `تضعیف‌کننده دستگاه عصبی مرکزی` and `CNS` → `دستگاه عصبی مرکزی` (zero `کاهنده` / `مضعف` / `مهلّه` / `سیستم عصبی`)?
- [ ] Zero Arabic `ي`/`ك`, zero Persian digits `۰-۹`, zero unnecessary shadda, zero tanwin in free prose (except verbatim approved glossary labels flagged in Section 3)?
- [ ] ZWNJ consistent (`می‌شود`, `تضعیف‌کننده`, `بی‌هوشی`, `روان‌گردان`, `به‌طور`) and hamza rules applied (`تأیید`, `مسئله`, `مؤثر`, `تئوری`)?
- [ ] Units spelled out in Persian in prose (`میلی‌گرم`, `میکروگرم`, `میلی‌لیتر`, `ساعت`) and kept in Latin symbols inside tables/dosage boxes?
- [ ] Every warning, hedge, number, `[cite:...]`, `[citation-needed]`, `{{token}}`, tag, and URL preserved verbatim?
- [ ] Chemistry/pharmacology terms kept precise (not dumbed down), yet prose reads naturally for non-chemistry readers?
- [ ] All 4 output sections present, written in plain English with literal back-translations and `Action` tags so a non-Persian-speaking maintainer can verify every change?
