# Worked 4-Part Audit Examples (`fa.dose.wiki`)

Each example demonstrates the exact **4-part output format** required by [SKILL.md](../SKILL.md). Examples 1–3 are taken directly from live `fa.dose.wiki` pages and their English `dose.wiki` counterparts (`2026-12-31`); Examples 4–5 illustrate dosage tables/UI labels and trip reports.

---

## Example 1 — Substance Summary (`alprazolam`)

**Input (editable tokens from `https://dose.wiki/api/v1/substances/alprazolam?locale=fa`, compared with English `dose.wiki/api/v1/substances/alprazolam`):**
> آلپرازولام یک داروی کاهنده با اثر سریع از رده تریازولوبنزودیازپین‌ها است.[citation-needed][citation-needed] این دارو توسط جکسون هستر جونیور در شرکت آپ‌جان توسعه یافت، در 1971 به ثبت رسید و در 1981 برای استفاده پزشکی در ایالات متحده تأیید شد. این دارو به‌طور گسترده برای مدیریت اضطراب و اختلالات وحشت‌زدگی تجویز می‌شود[cite:statpearls-alprazolam] و یکی از رایج‌ترین داروهای تجویزی در ایالات متحده باقی مانده است. مصرف منظم یا بیش از حد می‌تواند به وابستگی جسمی و اعتیاد بینجامد.[cite:dailymed-xanax-388e249d]

*(Note: if pasted from the rendered webpage instead of `/api/v1/`, `است.نیازمند ارجاع این دارو` and `[1]` appear instead — mark the rewrite **not ready to paste** until original `[cite:id]` / `[citation-needed]` tokens are restored.)*

### 1. Findings Table

| Severity | Original (FA) | Replacement (FA) | English meaning / what changed | Rule / Source | Action |
| --- | --- | --- | --- | --- | --- |
| Terminology | `داروی کاهنده` | `تضعیف‌کننده دستگاه عصبی مرکزی` | *"reducing/lowering drug"* → *"central nervous system depressant"* (matches textbook pharmacology; removes vague term also drifted as `مضعف` and `مهلّه`). | `supplement-terms.md` (`depressant` missing from live 694-term glossary) | Confirm w/ `fa` reviewer |
| Style | `برای استفاده پزشکی در ایالات متحده تأیید شد` | `برای کاربرد پزشکی در ایالات متحده تأیید شد` | *"for medical use"* → *"for medical application/use"* (slightly smoother Iranian Persian; original is also valid). | `orthography-and-style.md` | Mechanical |
| Style | `است.نیازمند ارجاع این دارو` *(web-copied version)* | `است. [نیازمند ارجاع] این دارو` | Fixes glued spacing around *"citation needed"* without altering the marker. | `orthography-and-style.md` | Mechanical |

### 2. Rewritten Persian Text *(Ready to paste — original `/api/v1/` tokens preserved)*

آلپرازولام یک داروی تضعیف‌کننده دستگاه عصبی مرکزی با اثر سریع از رده تریازولوبنزودیازپین‌ها است.[citation-needed][citation-needed] این دارو توسط جکسون هستر جونیور در شرکت آپ‌جان توسعه یافت، در 1971 به ثبت رسید و در 1981 برای کاربرد پزشکی در ایالات متحده تأیید شد. این دارو به‌طور گسترده برای مدیریت اضطراب و اختلالات وحشت‌زدگی تجویز می‌شود[cite:statpearls-alprazolam] و یکی از رایج‌ترین داروهای تجویزی در ایالات متحده باقی مانده است. مصرف منظم یا بیش از حد می‌تواند به وابستگی جسمی و اعتیاد بینجامد.[cite:dailymed-xanax-388e249d]

*(Note: `1971`, `1981`, `[cite:statpearls-alprazolam]`, `[cite:dailymed-xanax-388e249d]`, and `[citation-needed][citation-needed]` stay verbatim; `تأیید` keeps hamza; `تریازولوبنزودیازپین‌ها`, `آپ‌جان`, `به‌طور`, `وحشت‌زدگی`, `می‌شود`, `رایج‌ترین`, `می‌تواند` keep ZWNJ; `وابستگی جسمی` and `اعتیاد` stay distinct.)*

**Back-translation check (EN):** *"Alprazolam is a fast-acting central nervous system depressant drug from the triazolobenzodiazepine class. Developed by Jackson Hester Jr. at the Upjohn Company, it was patented in 1971 and approved for medical use in the United States in 1981. It is widely prescribed for managing anxiety and panic disorders[1] and remains one of the most common prescription medications in the United States. Regular or excessive use can lead to physical dependence and addiction.[2]"* — matches the English source; no warning or hedge altered.

### 3. Glossary & Style Proposals

- Propose adding **`Depressant`** (`psychoactive-class` / `register`) → `تضعیف‌کننده دستگاه عصبی مرکزی` and **`Central nervous system`** → `دستگاه عصبی مرکزی` to the live `dose.wiki` Persian glossary so machine/workbench checks enforce them across all pages (removing `کاهنده`, `مضعف`, `مضعّف`, `مهلّه`, and `ترکیبات بازدارنده`).

### 4. Unresolved Uncertainties / EN-Alignment Checks

- `[citation needed][citation needed]` appears twice consecutively in the **English source itself** (`dose.wiki/alprazolam.md`). Preserved verbatim; upstream English cleanup recommended.
- Elsewhere on `fa.dose.wiki/alprazolam`, `مضعف` (2×), `سیستم عصبی مرکزی` (3×), `اوردوز` (1×), 9 Latin units in prose (`0.05 mg`, `1 mg`, etc.), and 12 tanwin words (`تقریباً`, `دائماً`, `عمدتاً`, `عموماً`, `معمولاً`, `کاملاً`) remain and should be audited in a full-page pass.

---

## Example 2 — Substance Summary + Oral Dosage/Duration (`psilocin`)

**Input (`fa.dose.wiki/psilocin`, compared with `dose.wiki/psilocin.md`):**
> پسیلوسین یک روان‌گردان تریپتامینی طبیعی است که در حدود 190 گونه قارچ در تمام قاره‌ها یافت می‌شود.[citation needed][citation needed] اگرچه پسیلوسیبین ترکیب رایج‌تری است که به آن اشاره می‌شود، پسیلوسین ماده فعال از نظر فارماکولوژیکی است که مسئول اثرات توهم‌زا است—پسیلوسیبین به‌عنوان پیش‌داروی آن عمل می‌کند و در کبد به پسیلوسین تبدیل می‌شود.[citation needed]
>
> PsychonautWiki در عوض آستانه را ⁦5⁩ میلی‌گرم، خفیف را ⁦10–15⁩ میلی‌گرم، معمول را ⁦15–25⁩ میلی‌گرم، قوی را ⁦25–40⁩ میلی‌گرم و سنگین را ⁦40⁩ میلی‌گرم و بالاتر فهرست می‌کند...
>
> TripSit همچنین 3–12 ساعت اثرات پس از قطع را بدون برچسب مسیر مصرف فهرست کرده، بنابراین این مقدار به مسیر استنشاق از راه بینی نسبت داده نمی‌شود و برای آن هیچ مرحله اوج‌گیری اثر، اوج یا فروکش گزارش نشده است.[3]
>
> مستندات آرشیوی موجود، ⁦10–20⁩ میلی‌گرم خوراکی را به‌عنوان بازه‌ای گروه‌بندی‌شده برای psilocin (ایندولول)، استات آن یا استر فسفات آن (psilocybin) گزارش می‌کند.[4]

### 1. Findings Table

| Severity | Original (FA) | Replacement (FA) | English meaning / what changed | Rule / Source | Action |
| --- | --- | --- | --- | --- | --- |
| Critical | `پسیلوسین` (and 63× `پسیلوس*` on page) | `سیلوسین` | Pronounced *"pesilocin"* (which in Persian names **pecilocin**, an antifungal!) → *"silocin"* (silent `p`, matching `substance-names.md`). | `substance-names.md` | Mechanical |
| Critical | `اثرات پس از قطع` | `اثرات پسین` | *"effects after discontinuation/stopping"* (reads like withdrawal!) → *"after effects"* (approved glossary term). | `glossary-live-snapshot.md` (`After Effects`) | Mechanical |
| Terminology | `پسیلوسیبین` / `سیلوسیبین` | `سیلوسایبین` | Fixes silent `p` and vowel drift to match `قارچ‌های سیلوسایبین` (*"psilocybin mushrooms"*). | `substance-names.md` | Mechanical |
| Terminology | `psilocin` / `psilocybin` (raw English in prose) | `سیلوسین` / `سیلوسایبین` | Replaces untransliterated English common substance names with Persian table entries. | `substance-names.md` | Mechanical |
| Terminology | `خفیف` (dose tier *Light*) | `سبک` | *"mild"* → approved `Light` label (*"light"*). | `glossary-live-snapshot.md` (`enum:dose-tier`) | Mechanical |
| Terminology | `معمول` (dose tier *Moderate*/*Common*) | `متوسط` | *"usual/common"* → approved `Moderate` label (*"moderate"*). | `glossary-live-snapshot.md` (`enum:dose-tier`) | Mechanical |
| Terminology | `آستانه` | `دوز آستانه` | *"threshold"* → approved `Threshold` label (*"threshold dose"*). | `glossary-live-snapshot.md` (`enum:dose-tier`) | Mechanical |
| Terminology | `فروکش` (duration stage *Offset*) | `کاهش اثر` | *"subsiding"* → approved `Offset` label (*"decrease of effect"*). | `glossary-live-snapshot.md` (`enum:duration-stage`) | Mechanical |
| Orthography | `⁦5⁩`, `⁦10–15⁩`, `⁦10–20⁩` (BiDi isolates `U+2066`/`U+2069`) | `5`, `10–15`, `10–20` | Strips invisible Unicode BiDi isolate characters around digits. | `orthography-and-style.md` | Mechanical |
| Orthography | `است—پسیلوسیبین` | `است — سیلوسایبین` | Adds spaces around em-dash (Persian convention, not English glued dash). | `orthography-and-style.md` | Mechanical |
| Style | `مسئول اثرات توهم‌زا است` | `عامل اثرات توهم‌زا است` | Literal calque *"is responsible for hallucinogenic effects"* → *"is the agent/cause of hallucinogenic effects"* (natural Persian, avoids double `است`). | `orthography-and-style.md` | Confirm w/ `fa` reviewer |

### 2. Rewritten Persian Text *(Display-only — NOT ready to paste; sourced from rendered `.md`, restore original `[cite:id]` and `[citation-needed]` tokens from `/api/v1/substances/psilocin` first)*

سیلوسین یک روان‌گردان تریپتامینی طبیعی است که در حدود 190 گونه قارچ در تمام قاره‌ها یافت می‌شود.[citation needed][citation needed] هرچند نام سیلوسایبین بیشتر شنیده می‌شود، از نظر داروشناسی سیلوسین ماده فعال و عامل اثرات توهم‌زا است — سیلوسایبین به‌عنوان پیش‌داروی آن عمل می‌کند و در کبد به سیلوسین تبدیل می‌شود.[citation needed]

PsychonautWiki در عوض دوز آستانه را 5 میلی‌گرم، سبک را 10–15 میلی‌گرم، متوسط را 15–25 میلی‌گرم، قوی را 25–40 میلی‌گرم و سنگین را 40 میلی‌گرم و بالاتر فهرست می‌کند…

TripSit همچنین 3–12 ساعت اثرات پسین را بدون برچسب مسیر مصرف فهرست کرده است؛ بنابراین این مقدار به مسیر استنشاق از راه بینی نسبت داده نمی‌شود و برای آن هیچ مرحله اوج‌گیری اثر، اوج اثر یا کاهش اثر گزارش نشده است.[3]

مستندات آرشیوی موجود، 10–20 میلی‌گرم خوراکی را به‌عنوان بازه‌ای گروه‌بندی‌شده برای سیلوسین (ایندولول)، استات آن یا استر فسفات آن (سیلوسایبین) گزارش می‌کند.[4]

*(Note: `پیش‌دارو` stays exact; `میلی‌گرم` and `ساعت` are spelled out in Persian prose; `PsychonautWiki` and `TripSit` stay in Latin script; `اوج اثر` matches `Peak` enum.)*

**Back-translation check (EN):** *"Psilocin is a naturally occurring tryptamine psychedelic found in approximately 190 species of mushrooms across every continent. Although the name psilocybin is heard more often, pharmacologically psilocin is the active substance and cause of the hallucinogenic effects — psilocybin acts as its prodrug and converts to psilocin in the liver. PsychonautWiki instead lists threshold 5 mg, light 10–15 mg, moderate 15–25 mg, strong 25–40 mg, and heavy 40 mg and above… TripSit also lists 3–12 hours of after effects without a route label, so this value is not attributed to insufflation and no come-up, peak, or offset stage is reported for it.[3] Available archival documentation reports 10–20 mg orally as a grouped range for psilocin (the indolol), its acetate, or its phosphate ester (psilocybin).[4]"* — matches the English source; no warning, hedge, or dose number altered.

### 3. Glossary & Style Proposals

- Align **`Come Up`** (`enum:duration-stage`: `اوج‌گیری اثر`) and **`come-up`** (`register`: `شدت گرفتن اثر`, variant `اوج‌گیری اثر`) in the live glossary so duration tables and narrative prose do not drift.
- Add **`psilocybin`** as a standalone row in `data/i18n/substance-names/fa.json` (`"psilocybin": "سیلوسایبین"`), since currently only `psilocybin-mushrooms` is listed.
- Fix the typo key `"pseudoephrine"` → `"pseudoephedrine"` in `data/i18n/substance-names/fa.json` (Persian value `سودوافدرین` is already correct).

### 4. Unresolved Uncertainties / EN-Alignment Checks

- `[citation needed][citation needed]` is duplicated in `dose.wiki/psilocin.md` (upstream English source); preserved verbatim.
- `fa.dose.wiki/psilocin` also mixes `شروع اثر` (should be `آغاز اثر`), `سایکدلیک‌ها` (variant; standard is `روان‌گردان‌ها`), `مشدّد` (unnecessary shadda), 10 tanwin hits, and 9 Latin units in prose (`10 mg`, `15 mg`, `1 g`, `5 kg`) — audit the full page before publishing.

---

## Example 3 — Effect Article (`effects/sedation`)

**Input (`fa.dose.wiki/effects/sedation` excerpt):**
> آرام‌بخشی را می‌توان کاهشی در سطوح انرژی جسمی فرد توصیف کرد که به‌صورت دلسردکننده در زمینه بیداری، حرکت، انجام کارها، پرگویی و ورزش عمومی تلقی می‌شود. این اثر بیش از همه با دوزهای متوسط ترکیبات بازدارنده مانند اپیوئیدها، GABAergicها و ضدروان‌پریشی‌ها القا می‌شود.
>
> این اثر قادر است در 4 سطوح مختلف شدت توصیف‌شده در زیر تجلی یابد:
> **سطح 4: بی‌هوشی عمومی**
> در بالاترین سطح، فرد کاملاً بیهوش است. حتی با تحریک دردناک مکرر نیز به‌هوش نمی‌آید.

### 1. Findings Table

| Severity | Original (FA) | Replacement (FA) | English meaning / what changed | Rule / Source | Action |
| --- | --- | --- | --- | --- | --- |
| Critical | `به‌صورت دلسردکننده در زمینه بیداری، حرکت، انجام کارها، پرگویی و ورزش عمومی تلقی می‌شود` | `بیدار ماندن، حرکت کردن، انجام کارها، پرحرفی و فعالیت بدنی را دشوار و بی‌انگیزه می‌کند` | Original meant *"is perceived as emotionally discouraging"* (wrong sense of EN *discouraging*) → *"makes staying awake, moving, doing tasks, talkativeness, and physical activity difficult/unappealing"*. | Fidelity / EN sense check | Confirm w/ `fa` reviewer |
| Terminology | `ترکیبات بازدارنده` | `ترکیبات تضعیف‌کننده دستگاه عصبی مرکزی` | *"inhibitory compounds"* → *"central nervous system depressant compounds"* (only if EN says *depressant* — see Section 4). | `supplement-terms.md` | Confirm w/ `fa` reviewer |
| Orthography | `کاملاً` | `به‌طور کامل` | Replaces tanwin *"completely"* with standard Persian *"completely"*. | `orthography-and-style.md` (no tanwin) | Mechanical |
| Orthography | `بیهوش` vs `بی‌هوشی` | `بی‌هوش` and `بی‌هوشی` | Consistent ZWNJ inside the same paragraph (*"unconscious"* / *"unconsciousness"*). | `orthography-and-style.md` (ZWNJ) | Mechanical |
| Style | `در 4 سطوح مختلف` | `در 4 سطح مختلف` | Grammar fix: singular noun after numeral (*"in 4 levels"*, not plural *"4 levels-s"*). | `orthography-and-style.md` | Mechanical |
| Style | `قادر است … تجلی یابد` | `می‌تواند … بروز کند` | Stiff formal *"is able to manifest"* → plain *"can appear/occur"*. | `orthography-and-style.md` | Mechanical |

### 2. Rewritten Persian Text

آرام‌بخشی را می‌توان کاهشی در سطح انرژی جسمی فرد توصیف کرد که بیدار ماندن، حرکت کردن، انجام کارها، پرحرفی و فعالیت بدنی را دشوار و بی‌انگیزه می‌کند. این اثر بیشتر با دوزهای متوسط ترکیبات تضعیف‌کننده دستگاه عصبی مرکزی مانند اپیوئیدها، GABAergicها و ضدروان‌پریشی‌ها ایجاد می‌شود.

این اثر می‌تواند در 4 سطح مختلف شدت که در ادامه آمده است بروز کند:

**سطح 4: بی‌هوشی عمومی**

در بالاترین سطح، فرد به‌طور کامل بی‌هوش است و حتی با تحریک دردناک مکرر نیز به هوش نمی‌آید.

**Back-translation check (EN):** *"Sedation can be described as a reduction in a person's physical energy level that makes staying awake, moving, doing tasks, talkativeness, and physical activity difficult and unappealing. This effect is mostly induced by moderate doses of central nervous system depressant compounds such as opioids, GABAergics, and antipsychotics. This effect can manifest across the 4 different intensity levels described below: Level 4: General anaesthesia — At the highest level, the person is completely unconscious and does not wake up even with repeated painful stimulation."* — confirms sense fix; verify original EN for *discouraging* / *depressant* in Section 4.

### 3. Glossary & Style Proposals

- On the full `effects/sedation` page, `See also` links to `تحریک انرژی` (approved rendering for `Stimulation`); consider proposing `تحریک` / `برانگیختگی` as a more natural primary rendering.

### 4. Unresolved Uncertainties / EN-Alignment Checks

- English source `dose.wiki/effects/sedation.md` was not checked in this snippet — verify whether `ترکیبات بازدارنده` originally said `depressant compounds` (keep `تضعیف‌کننده دستگاه عصبی مرکزی`) or `inhibitory compounds` (revert to `بازدارنده`), and verify exact EN phrasing for `پرگویی و ورزش عمومی` (likely *talkativeness and general exercise*).
- Live `fa.dose.wiki/effects/sedation.md` contains broken internal links missing a slash (`https://fa.dose.wiki/effectsmuscle-relaxation`, `effectsthought-deceleration`, `effectssleepiness`, `effectsstimulation`). Preserve URLs verbatim in content edits and report upstream as a route-generation bug.

---

## Example 4 — Dosage Table & UI Frequency Label (Constructed Illustration)

**Input:**
> | سطح | دوز |
> | --- | --- |
> | آستانه | ۰.۲۵+ میلی‌گرم |
> | خفیف | ۰.۲۵-۰.۵ میلی‌گرم |
> | معمول | ۰.۵-۱.۵ میلی‌گرم |
>
> فراوانی: نزدیک به همگانی

### 1. Findings Table

| Severity | Original (FA) | Replacement (FA) | English meaning / what changed | Rule / Source | Action |
| --- | --- | --- | --- | --- | --- |
| Terminology | `آستانه` / `خفیف` / `معمول` | `دوز آستانه` / `سبک` / `متوسط` | Aligns table labels to exact approved `Threshold` / `Light` / `Moderate` renderings. | `glossary-live-snapshot.md` (`enum:dose-tier`) | Mechanical |
| Terminology | `نزدیک به همگانی` (exact UI label for `Near universal`) | `تقریباً همگانی` | Restores approved live glossary wording instead of silently overriding it (tanwin proposal logged in Section 3). | `glossary-live-snapshot.md` (`frequency`) | Mechanical |
| Orthography | `۰.۲۵+`, `۰.۲۵-۰.۵`, `۰.۵-۱.۵` (Persian digits) | `0.25+`, `0.25-0.5`, `0.5-1.5` | Converts Persian digits to Western `0-9` for `dose.wiki` compatibility. | `orthography-and-style.md` | Mechanical |
| Orthography | `میلی‌گرم` inside a dosage table | `mg` | Keeps Latin unit symbols inside tables/dosage boxes (spelled-out Persian units are for prose only). | `orthography-and-style.md` | Mechanical |

### 2. Rewritten Persian Text

| سطح | دوز |
| --- | --- |
| دوز آستانه | 0.25+ mg |
| سبک | 0.25-0.5 mg |
| متوسط | 0.5-1.5 mg |

فراوانی: تقریباً همگانی

### 3. Glossary & Style Proposals

- Propose changing approved `Near universal` (`frequency`) from `تقریباً همگانی` (variant `تقریباً عمومی`) to `نزدیک به همگانی` to remove Arabic tanwin (`ً`).

### 4. Unresolved Uncertainties / EN-Alignment Checks

- None (assuming source values `0.25+ mg`, `0.25-0.5 mg`, `0.5-1.5 mg` match the English dosage table).

---

## Example 5 — Trip Report Snippet (Constructed Illustration)

**Input:**
> حدود ۲۰ دقیقه بعد از اینکه 15 mg پسیلوسین رو خوراکی خوردم، کم‌کم حس کردم موج‌دار شدن تصویر شروع شد. واقعاً نمی‌تونستم تمرکز کنم و یه حس آرامش خاصی داشتم، احتمالاً چون قبلاً با ترکیبات کاهنده تجربه داشتم ولی خب این خیلی فرق داشت.

### 1. Findings Table

| Severity | Original (FA) | Replacement (FA) | English meaning / what changed | Rule / Source | Action |
| --- | --- | --- | --- | --- | --- |
| Critical | `پسیلوسین` | `سیلوسین` | *"pesilocin"* (pecilocin, an antifungal!) → *"silocin"* (psilocin). | `substance-names.md` | Mechanical |
| Terminology | `ترکیبات کاهنده` | `تضعیف‌کننده‌های دستگاه عصبی مرکزی` | *"reducing compounds"* → *"CNS depressants"*. | `supplement-terms.md` | Confirm w/ `fa` reviewer |
| Orthography | `۲۰` (Persian digits) | `20` | Converts Persian digit `۲۰` to Western `20`. | `orthography-and-style.md` | Mechanical |
| Orthography | `15 mg` (Latin unit in prose) | `15 میلی‌گرم` | Spells out `mg` as Persian *"milligrams"* inside running prose. | `orthography-and-style.md` | Mechanical |
| Orthography | `واقعاً`, `احتمالاً`, `قبلاً` | `در واقع`, `به احتمال زیاد`, `پیش‌تر` | Removes tanwin (*"really"*, *"probably"*, *"previously"*). | `orthography-and-style.md` | Mechanical |
| Style | `رو`, `نمی‌تونستم`, `یه` | `را`, `نمی‌توانستم`, `یک` | Heavy street contractions → natural written first-person Persian (*"obj. marker"*, *"couldn't"*, *"a"*). | `orthography-and-style.md` | Mechanical |
| Style | `موج‌دار شدن تصویر` | `شناوری بینایی` *(if naming SEI effect directly)* | Variant *"waving of the image"* → standard `Drifting` (*"visual drifting"*). | `glossary-live-snapshot.md` | Confirm w/ `fa` reviewer |

### 2. Rewritten Persian Text

حدود 20 دقیقه پس از مصرف خوراکی 15 میلی‌گرم سیلوسین، کم‌کم حس کردم شناوری بینایی آغاز شده است. در واقع نمی‌توانستم تمرکز کنم و یک حس آرامش خاصی داشتم؛ به احتمال زیاد به این دلیل که پیش‌تر تجربه استفاده از تضعیف‌کننده‌های دستگاه عصبی مرکزی را داشتم، اما این تجربه بسیار متفاوت بود.

### 3. Glossary & Style Proposals

- None.

### 4. Unresolved Uncertainties / EN-Alignment Checks

- Verify against the original English trip report whether the narrator named the effect *drifting* explicitly (in which case `شناوری بینایی` is exact) or described wavy visuals colloquially (in which case the accepted variant `موج‌دار شدن تصویر` also fits naturally).
