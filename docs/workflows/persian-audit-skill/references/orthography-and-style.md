# Persian Orthography, Style & Genre Rules (`fa`)

## 1. Voice & Register

- Target **modern, clear Iranian Persian (`فارسی معیارِ روان و همه‌فهم`)** — **not too formal** (no stiff bureaucratic or archaic Arabicized diction like `مهلّه`, `مضعّف`, `منفک‌شدگی` in free prose when avoidable, `می‌گردد` when `می‌شود` reads cleaner) and **not too informal** (no street slang, no conversational verb endings like `میشه` / `می‌ره` / `بگه`).
- Make sentences easy to understand for readers **without a chemistry background**: untangle nested English clauses, use clear active verbs where natural, and pick natural Persian word order.
- **Never remove, simplify away, or dumb down chemistry or pharmacology terms.** Keep terms like `تریازولوبنزودیازپین‌ها`, `پیش‌دارو`, `متابولیت`, `آگونیست`, `5-HT2A`, `GABA-A`, `CYP3A4` exact.
- **First-mention English parentheses:** Add the English term in parentheses on first mention **only** when a chemical or pharmacological term is rare, untranslatable, or ambiguous in Persian (e.g. `زیست‌فراهمی (bioavailability)`). Do **not** add unasked-for explanations, disclaimers, safety advice, or extra sentences absent from the English source.
- **Fidelity & hedges:** Preserve the exact strength of warnings and uncertainty (`ممکن است`, `برخی کاربران گزارش می‌کنند`, `به احتمال زیاد`). Never soften a warning or turn tentative community data into clinical fact.

## 2. Strict Academic Persian Orthography (Mandatory in Prose)

### 2.1 Characters
- Always use **Persian** `ی` (`U+06CC`) and `ک` (`U+06A9`) — **never** Arabic `ي` (`U+064A`) or `ك` (`U+0643`).
- Use Persian `ی‌` (space or ZWNJ + `ی` / `های`) instead of `ۀ` (`U+06C0`) for ezafe on words ending in silent `ه` (e.g. `دادهٔ` → `داده خود` or `داده‌های خود`, `مادهٔ فعال` → `ماده فعال`, `طبقه‌بندیِ` → `طبقه‌بندی` without forced kasra).
- Strip **unnecessary shadda (`ّ`)** and Arabic harakat (`مشدّد` → `مشدد`, `سمّی` → `سمی`, `مهلّه` → replaced anyway, `مضعّف` → replaced anyway). Keep shadda/harakat only when genuinely required to prevent ambiguity between two homographs.
- Strip **invisible Unicode BiDi isolate characters** (`\u2066` LRI, `\u2067` RLI, `\u2069` PDI, `\u200E`/`\u200F` unless strictly required for rendering) found on live `fa.dose.wiki` number spans like `⁦10–20⁩`. Flag them in Findings if present.

### 2.2 ZWNJ (`نیم‌فاصله`, `U+200C`)
Use ZWNJ consistently for:
- Verb prefixes: `می‌شود`, `نمی‌شود`, `می‌تواند`, `می‌انجامد` (NOT `میشود`, `می شود`).
- Plural suffix `ها` and `های`: `بنزودیازپین‌ها`, `قارچ‌های`, `اثرات` (no space or full space like `بنزودیازپین ها`).
- Comparatives/superlatives: `رایج‌تر`, `بالاتر`, `مناسب‌ترین` (note: attach directly only where standard per Academy rules: `بیشتر`, `بهتر`, `کمتر`, `بالاتر`, but `رایج‌تر`, `پایدارتر`, `مناسب‌ترین`, `گسترده‌تر`).
- Compound nouns/adjectives/participles: `تضعیف‌کننده`, `روان‌گردان`, `روان‌فعال`, `آرام‌بخش`, `خواب‌آور`, `شل‌شدگی`, `نیمه‌عمر`, `پیش‌دارو`, `پس‌تصویر`, `بی‌هوشی` / `بی‌هوش` (do not mix `بیهوش` and `بی‌هوشی` on the same page!), `هم‌زمان`, `مرحله‌به‌مرحله`, `جامعه‌محور`.
- Joined `ضد` prefixes matching live glossary: `ضدافسردگی`, `ضدروان‌پریشی`, `ضداضطراب`, `ضدتشنج`.
- Prepositional/adverbial compounds: `به‌طور`, `به‌سرعت`, `به‌آسانی`, `به‌تدریج`, `به‌عنوان`, `به‌ویژه`, `به‌شرط`, `به‌گونه‌ای`, `به‌همین` → `به همین` (note: `به` before demonstratives/pronouns/nouns is separate: `به این`, `به آن`, `به فرد`, `به کبد`).
- Indefinite `ی` after silent `ه`: `دسته‌ای`, `رده‌ای`, `بازه‌ای`.
- Chemical prefixes in Persianized names: `مت‌آمفتامین`, `دی‌متوکسی`, `ان-استیل‌سیستئین` (follow `substance-names.md` and `glossary-live-snapshot.md`).

### 2.3 Full Persian Hamza Rules (`همزه`)
Apply standard Persian hamza orthography consistently:
- Mid-word hamza on alef: `تأیید`, `تأثیر`, `تأمین`, `تأخیر`, `تأکید`, `منشأ` (NOT `تایید`, `تاثیر`).
- Mid-word hamza on waw: `مؤثر`, `مؤلف`, `رؤیا`, `مؤسسه` (NOT `موثر`).
- Mid-word hamza on yeh/chair: `مسئله`, `رئیس`, `جزئی`, `ارائه`, `شایعه` — note `مسئله` (not `مساله`), `تئوری` (not `تئوري` with Arabic yeh), `اپیوئید` (matches live glossary), `کانابینوئید`.
- Do not add `ئ` where Persian uses `ی` (`آرام‌سازی`, `قارچ‌های`, `داده‌های`).

### 2.4 No Tanwin (`تنوین‌زدایی`) in Free Prose
Replace Arabic adverbial tanwin (`ً`) with natural Persian equivalents in prose. **Exception:** exact approved live-glossary labels (currently only `Near universal` → `تقریباً همگانی` / variant `تقریباً عمومی`) stay verbatim when matching the glossary and are logged as a proposal (`نزدیک به همگانی`) in Section 3.

| Tanwin form | Preferred Persian replacement(s) |
| --- | --- |
| `مثلاً` | `به‌طور مثال`، `برای نمونه` |
| `معمولاً` | `به‌طور معمول`، `اغلب`، `در بیشتر موارد` |
| `تقریباً` | `نزدیک به`، `حدود`، `کمابیش` |
| `احتمالاً` | `به احتمال زیاد`، `احتمال دارد`، `ممکن است` |
| `کاملاً` | `به‌طور کامل`، `به‌کلی` |
| `تماماً` | `به‌طور کامل`، `به‌تمامی` |
| `عمدتاً` | `بیشتر`، `به‌طور عمده`، `در درجه نخست` |
| `اصولاً` | `در اصل`، `به‌طور پایه` |
| `عموماً` | `به‌طور عمومی`، `در کل`، `بیشتر` |
| `دائماً` | `همیشه`، `به‌طور مداوم`، `پیوسته` |
| `صرفاً` | `فقط`، `تنها` |
| `مستقیماً` | `به‌طور مستقیم` |
| `مطلقاً` | `به‌طور مطلق`، `هرگز` (with negation) |
| `نسبتاً` | `به‌نسبت`، `تا حدی` |
| `قطعاً` / `حتماً` | `به‌طور قطع`، `بدون تردید` |
| `شدیداً` | `به‌شدت` |
| `تدریجاً` | `به‌تدریج` |
| `اولاً` / `ثانیاً` | `نخست` / `دوم` |
| `اخیراً` | `به‌تازگی`، `در سال‌های اخیر` |
| `لزوماً` | `به‌طور حتم`، `به ناچار` *(positive polarity — in negated clauses like `لزوماً … نیست`, keep the negation: `به‌طور حتم … نیست` or `الزامی نیست که …`)* |
| `ضرورتاً` | `به ناچار`، `به‌طور الزامی` |
| `اساساً` | `در اساس`، `به‌طور پایه` |
| `اصلاً` | `به‌هیچ‌وجه` (negated)، `از اساس` |
| `دقیقاً` | `به‌طور دقیق`، `درست` |
| `فوراً` | `به‌سرعت`، `درجا`، `بی‌درنگ` |
| `واقعاً` | `در واقع`، `به راستی` |
| `خصوصاً` | `به‌ویژه` |
| `غالباً` | `اغلب`، `در بیشتر موارد` |

### 2.5 Punctuation & Grammar
- Use Persian punctuation in Persian prose: `،` (comma), `؛` (semicolon), `؟` (question mark), `«»` (guillemets for quotes/terms). Keep Western punctuation inside Latin-script tokens (`2C-B`, `5-HT2A`, `0.25-0.5 mg`, URLs).
- **No space before** `،` `؛` `:` `.` `؟` `!`; **one space after**.
- Use a proper em-dash or spaced dash (` — `) sparingly; avoid English-style glued em-dashes like `است—پسیلوسیبین`.
- **Singular noun after numerals:** `4 سطح مختلف` (NOT `4 سطوح مختلف`), `3 شکل شیمیایی`, `190 گونه قارچ`.
- Keep one consistent register for linking verbs: prefer `است` / `می‌شود` / `انجام می‌شود` over overly stiff `می‌گردد` / `حاصل می‌گردد` unless truly natural.
- Keep **plural vs singular** clear when translating English generic plurals (`بنزودیازپین‌ها`, `اپیوئیدها`).

## 3. Numerals & Units

### 3.1 Numerals: Western `0-9` Everywhere
Match `dose.wiki`'s `content/i18n/localeRegistry.json` (`"numerals": "arabic"`), `locales.mjs`, live glossary (`1,2-دی‌آریل‌اتیل‌آمین`, `1. برخاستن`, `2C-X`), and `validate.mjs`:
- Always keep **Western digits `0-9`** in years (`1971`, `1981`), doses (`0.25-0.5`), percentages (`30%` / `80%` — prefer `%` consistent with source rather than mixing `٪` and `%`), counts (`190 گونه`, `4 سطح`), headings, and citations (`[1]`).
- If input contains Persian digits (`۰-۹`), convert them to Western `0-9` and flag in Findings.
- Never alter, round, convert, drop, or reorder numeric values or dose ranges.

### 3.2 Units: Prose vs Tables / Dosage Boxes

> **Pipeline alignment note:** `scripts/translation/locales.mjs` (`SHARED_RULES` rule 1) asks locales to keep unit symbols in Latin script, while the Persian (`fa`) policy intentionally **spells out units in running prose** and keeps Latin symbols only in tables/dosage boxes. Override rule 1 for `fa` inside `LOCALES.fa.systemPrompt` in `scripts/translation/locales.mjs` so both workflows match.

- **In running prose:** **Spell out units in Persian** consistently:
  - `mg` → `میلی‌گرم`
  - `ug` / `µg` / `mcg` → `میکروگرم`
  - `ng` → `نانوگرم`
  - `g` → `گرم`
  - `kg` → `کیلوگرم`
  - `ml` → `میلی‌لیتر`
  - `l` / `L` → `لیتر`
  - `h` / `hr` / `hours` → `ساعت`
  - `min` / `minutes` → `دقیقه`
  - `s` / `sec` / `seconds` → `ثانیه`
  - `days` / `weeks` / `months` / `years` → `روز` / `هفته` / `ماه` / `سال`
- **In tables and dosage/duration boxes:** **Keep Latin unit symbols verbatim** (`0.25-0.5 mg`, `2.5-5 mg`, `10-20 ug`, `1-2 ml`, `2-4 hours` or table stage duration matching existing table format — note: do NOT convert `mg`/`ug`/`ml` to Persian inside dosage tables!).
- **Exception:** molecular weight units inside Identification metadata (`308.765 g/mol`, `204.27 g/mol`) and scientific ratios stay in Latin script.
- Flag any page that mixes `10 mg` and `10 میلی‌گرم` inside running prose!

## 4. Markup, Citations, Placeholders & Links

- Preserve **verbatim** every:
  - `[cite:...]` and `[citation-needed]`
  - Web-rendered `نیازمند ارجاع` and `[1](https://fa.dose.wiki/...#ref-...)`
  - Inline tags: `[b]...[/b]`, `[int-link to="..."]...[/int-link]`, `[ref to="3" /]` (never translate attribute values inside quotes!)
  - Placeholders: `{{token}}`, `{{DWPROTECT...}}`, `{{DWDATE...}}`
  - URLs, SMILES, InChIKey, CAS numbers, IUPAC names
- Do **not** treat rendered `.md` output (`[1]`, `[citation needed]`) as paste-ready article source; fetch raw `[cite:id]` / `[citation-needed]` tokens from `/api/v1/` (see `SKILL.md` Step 1) or mark the rewrite **not ready to paste**.
- Fix **only surrounding spacing/punctuation** when broken (e.g. `است.نیازمند ارجاع این دارو` → `است. [نیازمند ارجاع] این دارو`).
- Do **not** remove duplicate `[citation-needed][citation-needed]` markers if they appear in the English source, and do **not** silently rewrite broken URLs like `https://fa.dose.wiki/effectsmuscle-relaxation` — preserve verbatim and report them in **Section 4**.
- Keep line breaks and Markdown structure (headings, bullet lists, tables) faithful to the source.

## 5. Genre-Specific Rules

| Content type | Register & tone | Terminology & unit rules |
| --- | --- | --- |
| **Substance articles** (Summary, Pharmacology, Harm potential, Dosage prose, Legality, History, Tolerance) | Accessible, neutral Iranian Persian; plain, direct, easy for non-chemistry readers while keeping pharmacology terms exact. | Full glossary + `substance-names.md` + `supplement-terms.md`. Persian unit names in prose (`میلی‌گرم`, `ساعت`). |
| **Effect articles** (Subjective Effect Index definitions, severity levels) | Clear, descriptive, objective. Keep severity levels uniform (`سطح 1: …`, singular `سطح` after digits). | Exact glossary effect names and category/subcategory names. Avoid mixing variants on the same page. |
| **Library articles** (harm-reduction guides, class overviews) | Accessible educational tone; zero added moralizing or extra warnings. | Exact `depressant` → `تضعیف‌کننده دستگاه عصبی مرکزی` and `CNS` → `دستگاه عصبی مرکزی`. |
| **Tables, dosage boxes, headings, UI labels** | Concise, scannable, literal-accurate. | Exact standard glossary **Rendering** (no prose variants). **Keep Latin unit symbols** (`mg`, `ug`, `ml`, `g`) inside dosage tables. Keep approved `Near universal` (`تقریباً همگانی`) verbatim and note in Section 3. |
| **Replications** | Short, precise visual/audio descriptions. | Exact glossary `replication` names (do not invent synonyms). |
| **Trip reports** | Preserve **first-person voice, narrative flow, and emotional tone** — do not flatten into textbook encyclopedic style, and do **not** slip into heavy street slang. | Still keep substance names (`سیلوسین`), class terms (`تضعیف‌کننده دستگاه عصبی مرکزی`), route/effect terms, numerals (`0-9`), prose units (`میلی‌گرم`, `ساعت`), and academic orthography (no tanwin, ZWNJ, hamza) uniform! |
| **Contributor profiles** | Neutral, brief, respectful. | Keep handles, orgs, links, and proper names accurate; do not over-localize handles. |
