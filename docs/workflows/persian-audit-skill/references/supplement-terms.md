# Supplement Terms, Banned Drift Words & Proposed Overrides (`fa`)

> **Not part of the live 694-term glossary.** Terms in this file are either **missing** from `https://dose.wiki/api/v1/glossary?locale=fa` (snapshot `2026-12-31`) or **known wrong/legacy drift** observed on `fa.dose.wiki` and `content/i18n/messages/fa.json`. Never use this file to silently override an already-approved term in [glossary-live-snapshot.md](glossary-live-snapshot.md).

## 1. Locked Supplement Terms (Missing from Live Glossary)

Policy:
- Use standard clear Iranian medical Persian for `depressant` and `central nervous system` (locked explicitly).
- For other missing core pharmacology terms, prefer **everyday/accessible Persian loanwords where common** (`اوردوز`, `آگونیست`, `آنتاگونیست`, `متابولیت`, etc.). Where no everyday loanword exists, use the clearest standard Persian term and add the English term in parentheses on first mention only if genuinely ambiguous or unfamiliar to non-chemistry readers.

| English term | Standard Persian (`fa`) | Avoid / Inconsistent forms | Notes |
| --- | --- | --- | --- |
| depressant / depressants | `تضعیف‌کننده دستگاه عصبی مرکزی` / `تضعیف‌کننده‌های دستگاه عصبی مرکزی` | `کاهنده`, `مضعف`, `مضعّف`, `مهلّه`, `ترکیبات بازدارنده` (when EN is *depressant*) | Short form `تضعیف‌کننده` is fine **only** after the full phrase appears earlier in the same paragraph. |
| central nervous system (CNS) | `دستگاه عصبی مرکزی` | `سیستم اعصاب مرکزی`, `سیستم عصبی مرکزی` | Locked to match Iranian medical textbooks (`CNS` in parentheses only on first mention when helpful). |
| overdose | `اوردوز` | `بیش‌مصرفی`, `مصرف بیش از حد` (when referring specifically to the clinical event *overdose*) | Common, immediately understood Persian loanword. Distinguish from "excessive use" (`مصرف بیش از حد`). |
| agonist | `آگونیست` | `مقلد`, `هم‌کنش` | Accessible loanword; keep subtypes like `partial agonist` → `آگونیست جزئی`, `inverse agonist` → `آگونیست معکوس`. |
| antagonist | `آنتاگونیست` | `پادکنش` | Keep `competitive antagonist` → `آنتاگونیست رقابتی`. |
| allosteric modulator | `تعدیل‌کننده آلوستریک` (`positive allosteric modulator` → `تعدیل‌کننده آلوستریک مثبت`) | Literal calques | Add `(positive allosteric modulator)` on first mention if context is technical. |
| metabolite / active metabolite | `متابولیت` / `متابولیت فعال` | `فرآورده سوخت‌وساز` | Everyday pharmacology loanword. |
| prodrug | `پیش‌دارو` | `پرودراگ`, `داروی پیش‌ساز` | Standard, clear; optional `(prodrug)` on first mention if unfamiliar. |
| half-life | `نیمه‌عمر` | `نیمه عمر` (no ZWNJ), `هاف‌لایف` | Always with ZWNJ. |
| bioavailability | `زیست‌فراهمی` (first mention: `زیست‌فراهمی (bioavailability)` if context lacks clue) | `بایواویلابیلیتی`, `دسترس‌پذیری زیستی` | No everyday loanword; keep precise term + optional first-mention EN tag. |
| potency | `توان اثر` (or `قدرت اثر` when discussing relative dose strength) | Ambiguous `قدرت` alone | Distinguish from *efficacy* (`اثربخشی`). |
| dependence (physical / psychological) | `وابستگی` (`وابستگی جسمی` / `وابستگی روانی`) | Conflating with `اعتیاد` | Keep `dependence` and `addiction` distinct — never collapse both into one word. |
| addiction | `اعتیاد` | Conflating with `وابستگی جسمی` | Matches `Addiction suppression` (`سرکوب اعتیاد`) in live glossary. |
| reuptake inhibitor | `مهارکننده بازجذب` | `بازدارنده جذب مجدد` | Clear and standard; keep acronyms (`SSRI`, `SNRI`, `NDRI`, `MAOI`) in Latin script. |
| neurotransmitter | `انتقال‌دهنده عصبی` (or `نوروترنسمیتر` in informal prose — prefer `انتقال‌دهنده عصبی` for uniformity) | Mixing both on the same page | Pick one consistently; `انتقال‌دهنده عصبی` is clearer for non-chemistry readers. |
| blood-brain barrier (BBB) | `سد خونی-مغزی` | `مانع خونی مغزی` | Already used on `fa.dose.wiki/alprazolam`. |
| receptor | `گیرنده` (keep receptor codes in Latin: `5-HT2A`, `GABA-A`, `NMDA`) | Translating `5-HT2A` into Persian | Standard in Persian medicine. |
| psychoactive substance | `ماده روان‌فعال` (plural: `مواد روان‌فعال`) | `روان فعال` (no ZWNJ) | Note live glossary uses `روان‌گردان` for *psychedelic*. |
| sedative (adjective/noun) | `آرام‌بخش` | `سداتیو` (acceptable only inside approved variant `سداتیو-هیپنوتیک‌ها`) | Aligns with approved `Sedation` → `آرام‌بخشی` and `Sedative-hypnotics` → `آرام‌بخش‌ها و خواب‌آورها`. |
| anxiolytic | `ضداضطراب` | `ضد اضطراب` (inconsistent spacing) | Check ZWNJ consistency (`ضدافسردگی`, `ضدروان‌پریشی` in live glossary use joined `ضد`). |
| anticonvulsant | `ضدتشنج` | `ضد تشنج` | Matches joined `ضد` pattern in live glossary. |
| muscle relaxant | `شل‌کننده عضلانی` | `آرام‌بخش عضلانی` | Aligns with approved `Muscle relaxation` → `شل‌شدگی عضلانی`. |
| inhibitory (neurobiology) | `بازدارنده` | Confusing with `depressant` | Reserve `بازدارنده` for inhibitory synapses/systems (e.g. GABA is `سیستم/سامانه بازدارنده`), **not** for the drug class *depressant*. |

## 2. Banned Legacy & Drift Forms (Seen on Live `fa.dose.wiki` / `messages/fa.json`)

| Banned / Wrong form | Where observed | Replace with | Reason |
| --- | --- | --- | --- |
| `کاهنده` (for *depressant*) | `fa.dose.wiki/alprazolam` Summary | `تضعیف‌کننده دستگاه عصبی مرکزی` | Vague and clinically ambiguous. |
| `مضعف` / `مضعّف` (for *depressant*) | `fa.dose.wiki/alprazolam` (2×), `messages/fa.json` (12×) | `تضعیف‌کننده دستگاه عصبی مرکزی` | Overly Arabic/opaque for non-chemistry readers; also inconsistent shadda. |
| `مهلّه` / `مهلّه‌ها` (for *depressant*) | `messages/fa.json` line 158 | `تضعیف‌کننده دستگاه عصبی مرکزی` | Unfamiliar Arabicized term + unnecessary shadda. |
| `ترکیبات بازدارنده` (for *depressant compounds*) | `fa.dose.wiki/effects/sedation` (3×) | `ترکیبات تضعیف‌کننده دستگاه عصبی مرکزی` | Drift variant — reserve `بازدارنده` for *inhibitory* neurobiology. |
| `پسیلوسین` | `fa.dose.wiki/psilocin` (63× `پسیلوس*`) | `سیلوسین` | False friend: `پسیلوسین` in Persian refers to **pecilocin** (an antifungal)! |
| `پسیلوسیبین` / `پسیلوسایبین` / `سیلوسیبین` | `fa.dose.wiki/psilocin` | `سیلوسایبین` | Matches `قارچ‌های سیلوسایبین` in `substance-names.md` and drops silent `p`. |
| `پسودوافدرین` | Common literal transliteration error | `سودوافدرین` | Drops silent `p`; matches `substance-names.md`. |
| `اثرات پس از قطع` (for *After effects*) | `fa.dose.wiki/psilocin` Duration | `اثرات پسین` (glossary rendering) | Clinically misleading — sounds like withdrawal after discontinuation! |
| `پس‌اثرها` (for *After effects*) | `fa.dose.wiki/psilocin` Duration | `اثرات پسین` (glossary rendering) | Live glossary approves `اثرات پسین` (variant: `اثرات باقیمانده`). |
| `خفیف` (for dose tier *Light*) | `fa.dose.wiki/psilocin` Oral dosage | `سبک` (glossary rendering; variant `کم`) | Live glossary approves `سبک` for `Light`. |
| `معمول` (for dose tier *Moderate* / *Common*) | `fa.dose.wiki/psilocin` Oral dosage | `متوسط` (glossary rendering) | Live glossary approves `متوسط` for `Moderate`. |
| `شروع اثر` (for duration stage *Onset*) | `fa.dose.wiki/psilocin` Duration | `آغاز اثر` (glossary rendering) | Live glossary approves `آغاز اثر` for `Onset`. |
| `فروکش` (for duration stage *Offset*) | `fa.dose.wiki/psilocin` Duration | `کاهش اثر` (glossary rendering) | Live glossary approves `کاهش اثر` for `Offset`. |
| `به‌صورت دلسردکننده` (mistranslation of *discouraging*) | `fa.dose.wiki/effects/sedation` (3×) | Phrasing that conveys reduced drive/ability (e.g. «که انگیزه یا توان فرد را برای بیداری، حرکت، … کاهش می‌دهد») | Critical mistranslation: *discouraging* here means discouraging/inhibiting activity, not emotional discouragement. |
| `سیستم عصبی مرکزی` / `سیستم اعصاب مرکزی` | `fa.dose.wiki/alprazolam` (3×), `messages/fa.json` (4×) | `دستگاه عصبی مرکزی` | Standardize on locked textbook term. |
| `بیش‌مصرفی` (when EN is *overdose*) | `messages/fa.json` (3×) vs `اوردوز` (`alprazolam`) | `اوردوز` | Everyday loanword policy keeps `overdose` uniform. |

## 3. Live Approved Terms to Propose (Do NOT Silently Override)

Keep the **approved live rendering** when auditing matching content, and list these candidates in **Section 3 (Glossary & style proposals)** whenever they appear:

| English term | Live approved rendering | Proposed improvement | Why |
| --- | --- | --- | --- |
| `Near universal` (`frequency`) | `تقریباً همگانی` (variant `تقریباً عمومی`) | `نزدیک به همگانی` | Contains Arabic tanwin (`ً`), conflicting with the strict no-tanwin prose policy. |
| `Dissociation` / `dissociative` | `منفک‌شدگی` / `منفک‌کننده` (variant `تجزیه‌کننده; دیسوسیتیو`) | Promote `گسست‌شدگی` or `دیسوسیتیو` / `تجزیه‌کننده` as primary | `منفک` is stiff/literary for readers without a formal background. |
| `Insufflated` (`route`) | `استنشاق از راه بینی` | Consider `اسنیف` as a note/variant or distinguish clearly from `Inhaled` (`استنشاقی`) | `استنشاق` risks confusing nasal insufflation with pulmonary inhalation. |
| `Come Up` vs `come-up` | `Come Up` (`enum:duration-stage`) = `اوج‌گیری اثر`; `come-up` (`register`) = `شدت گرفتن اثر` (variant `اوج‌گیری اثر`) | Align primary rendering across both kinds | Causes table-vs-prose drift on the same page (seen on `fa.dose.wiki/psilocin`). |
| `empathogenic` / `entactogenic` | `عاطفه‌گشا` (variant `انتاکتوژن`) | Keep `Entactogen` (`انتاکتوژن`) and `entactogenic` aligned | Currently the noun and adjective use opposite primary terms. |
| `Stimulation` (`effect-name`) | `تحریک انرژی` | Consider `تحریک` / `برانگیختگی` | `تحریک انرژی` reads awkwardly in some effect sentences (seen in `effects/sedation`). |
