# Persian Substance Names & Transliteration Rules (`fa`)

- **Source:** `data/i18n/substance-names/fa.json` in `https://github.com/josikinzz/dosewiki`
- **Snapshot date:** `2026-12-31`
- **Entries:** 212

> **Important upstream conflict:** `scripts/translation/locales.mjs` rule 2 in `dosewiki` still states that substance names stay in Latin script, while `data/i18n/substance-names/fa.json` and live `fa.dose.wiki` transliterate them into Persian. **Skill policy:** follow this table (transliterate standard drug/plant names into Persian) and keep acronyms/coded chemicals, receptors, enzymes, and statutory/brand codes in Latin script.

## Transliteration Rules for Unlisted Substances

When a substance is not in the table below, transliterate it according to **standard pharmacological pronunciation**, NOT letter-by-letter spelling:

| English pattern | Correct Persian | Wrong (literal) | Example |
| --- | --- | --- | --- |
| Silent `ps-` (Greek root) | `س` | `پس` | `psilocin` → `سیلوسین` (NOT `پسیلوسین`, which is **pecilocin**!), `psilocybin` → `سیلوسایبین` (NOT `پسیلوسیبین`/`پسیلوسایبین`) |
| Silent `pseudo-` | `سودو` | `پسودو` | `pseudoephedrine` → `سودوافدرین` (NOT `پسودوافدرین`) |
| Silent `pt-` / `pn-` | `ت` / `ن` | `پت` / `پن` | `pterostilbene` → `تروستیلبن` (verify standard Persian usage) |
| `ph` | `ف` | `پ‌ه` | `amphetamine` → `آمفتامین`, `phenibut` → `فنی‌بوت` |
| `th` | `ت` | `ث` / `ذ` | `dextromethorphan` → `دکسترومتورفان`, `methamphetamine` → `مت‌آمفتامین` |
| `c` before `e`/`i`/`y` | `س` | `ک` | `citalopram` → `سیتالوپرام`, `cyclizine` → `سیکلایزین`, `cinolazepam` → `سینولازپام` |
| Compound prefix `meth-`, `dex-`, `di-`, `n-` | Use ZWNJ (`‌`) or hyphen per table | Merged/spaced inconsistently | `مت‌آمفتامین`, `دکس‌متیل‌فنیدات`, `ان-استیل‌سیستئین` |
| `x` | Follow pharmacological pronunciation (`کس` or `گز`) | Random alternation | `cloxazolam` → `کلوکسازولام`, `mexazolam` → `مگزازولام`, `oxazepam` → `اکسازپام` |
| Trailing silent `-e` | Drop | Transliterate as `ا`/`ه` | `codeine` → `کدئین`, `morphine` → `مورفین` |

### What Stays in Latin Script

- **Acronyms & coded chemicals:** `LSD`, `DMT`, `MDMA`, `MDA`, `2C-B`, `2C-X`, `4-HO-DMT`, `4-AcO-DMT`, `5-MeO-DMT`, `GHB`, `GBL`, `DXM`, `PCP`, `THC`, `CBD`, `CBN`, `1P-LSD`, `25I-NBOMe`, `GPC` (as in `آلفا-GPC`).
- **Receptors & transporters:** `5-HT2A`, `5-HT1A`, `GABA`, `GABA-A`, `NMDA`, `D2`, `SERT`, `DAT`, `NET`, `MOR`, `CB1`.
- **Enzymes:** `CYP3A4`, `CYP2D6`, `CYP2C19`, `MAO-A`, `MAO-B`.
- **Identifiers, chemical formulas, IUPAC names, SMILES, InChIKey, CAS numbers, brand/statute names** (e.g. `Staccato® alprazolam`, `Xanax`, `C17H13ClN4`, `FDA`, `DEA`, `TripSit`, `PsychonautWiki`).
- **Do NOT mix** untouched English common substance names (`psilocin`, `psilocybin`, `alprazolam`) into Persian prose when a Persian name exists in this table — transliterate them consistently.

### Known Upstream Data Quirks

- In `dosewiki`'s `data/i18n/substance-names/fa.json`, the key `pseudoephrine` is spelled without `d` (should be `pseudoephedrine`), though its Persian value `سودوافدرین` is correct.
- For `psilocin` and `psilocybin` (`قارچ‌های سیلوسایبین` in the table), live `fa.dose.wiki/psilocin` currently mixes `پسیلوسین`/`پسیلوسیبین` (63x), `سیلوسین`/`سیلوسایبین`/`سیلوسیبین` (63x), and raw English `psilocin`/`psilocybin`. Always normalize **all** of them to `سیلوسین` and `سیلوسایبین` (note: `-y-` in `psilocybin` is `سیلوسایبین` to match `قارچ‌های سیلوسایبین` in the table, NOT `سیلوسیبین`!).
- Note `cannabis` is `کانابیس` (not `شاهدانه` or `ماری‌جوانا` unless the English explicitly says *hemp* or *marijuana*).
- Note `datura` uses the traditional Persian name `تاتوره`.

## Substance Name Table (`slug` → Persian)

| Slug | Persian name |
| --- | --- |
| `5-hydroxytryptophan` | 5-هیدروکسی‌تریپتوفان |
| `adrafinil` | آدرافینیل |
| `afloqualone` | آفلوکوالون |
| `alcohol` | الکل |
| `allobarbital` | آلوباربیتال |
| `alpha-gpc` | آلفا-GPC |
| `alprazolam` | آلپرازولام |
| `amfecloral` | آمفکلورال |
| `aminorex` | آمینورکس |
| `amobarbital` | آموباربیتال |
| `amphetamine` | آمفتامین |
| `aniracetam` | آنی‌راستام |
| `armodafinil` | آرمودافینیل |
| `ashwagandha` | آشواگاندا |
| `aspirin` | آسپرین |
| `atomoxetine` | آتوموکستین |
| `ayahuasca` | آیاهواسکا |
| `baclofen` | باکلوفن |
| `barbital` | باربیتال |
| `bentazepam` | بنتازپام |
| `benzydamine` | بنزیدامین |
| `bromantane` | برومانتان |
| `bromazepam` | برومازپام |
| `brotizolam` | بروتیزولام |
| `buprenorphine` | بوپرنورفین |
| `bupropion` | بوپروپیون |
| `buspirone` | بوسپیرون |
| `caffeine` | کافئین |
| `camazepam` | کامازپام |
| `cannabis` | کانابیس |
| `carisoprodol` | کاریسوپرودول |
| `cathinone` | کاتینون |
| `changa` | چانگا |
| `chloral-betaine` | کلرال بتائین |
| `chloral-hydrate` | کلرال هیدرات |
| `chloroform` | کلروفرم |
| `choline-bitartrate` | کولین بی‌تارترات |
| `cinolazepam` | سینولازپام |
| `citalopram` | سیتالوپرام |
| `citicoline` | سیتیکولین |
| `clobazam` | کلوبازام |
| `clomethiazole` | کلومتیازول |
| `clonazepam` | کلونازپام |
| `clonidine` | کلونیدین |
| `clorazepate` | کلورازپات |
| `clotiazepam` | کلوتیازپام |
| `cloxazolam` | کلوکسازولام |
| `cocaine` | کوکائین |
| `codeine` | کدئین |
| `creatine` | کراتین |
| `cyclizine` | سیکلایزین |
| `cyclobenzaprine` | سیکلوبنزاپرین |
| `datura` | تاتوره |
| `delorazepam` | دلورازپام |
| `desomorphine` | دزومورفین |
| `dexmethylphenidate` | دکس‌متیل‌فنیدات |
| `dextroamphetamine` | دکستروآمفتامین |
| `dextromethorphan` | دکسترومتورفان |
| `dextromoramide` | دکسترومورامید |
| `dextropropoxyphene` | دکستروپروپوکسی‌فن |
| `diazepam` | دیازپام |
| `diethyl-ether` | اتر دی‌اتیل |
| `dihydrocodeine` | دی‌هیدروکدئین |
| `dimenhydrinate` | دیمن‌هیدرینات |
| `diphenhydramine` | دیفن‌هیدرامین |
| `dipipanone` | دیپیپانون |
| `doxylamine` | داکسیلامین |
| `ephedrine` | افدرین |
| `estazolam` | استازولام |
| `eszopiclone` | اسزوپیکلون |
| `ethchlorvynol` | اتکلروینول |
| `ethylmorphine` | اتیل‌مورفین |
| `etizolam` | اتیزولام |
| `fenethylline` | فنتیلین |
| `fentanyl` | فنتانیل |
| `flunitrazepam` | فلونیترازپام |
| `flurazepam` | فلورازپام |
| `flutazolam` | فلوتازولام |
| `flutoprazepam` | فلوتوپرازپام |
| `gabapentin` | گاباپنتین |
| `glutethimide` | گلوتتیمید |
| `halazepam` | هالازپام |
| `haloperidol` | هالوپریدول |
| `heroin` | هروئین |
| `hexobarbital` | هگزوباربیتال |
| `huperzine-a` | هوپرزین-آ |
| `hydrocodone` | هیدروکدون |
| `hydromorphone` | هیدرومورفون |
| `hydroxyzine` | هیدروکسی‌زین |
| `ibogaine` | ایبوگائین |
| `ibuprofen` | ایبوپروفن |
| `kanna` | کانا |
| `kava` | کاوا |
| `ketamine` | کتامین |
| `ketazolam` | کتازولام |
| `ketobemidone` | کتوبمیدون |
| `khat` | قات |
| `kratom` | کراتوم |
| `lagochilus-inebrians` | لاگوکیلوس اینبرینس |
| `lean` | لین |
| `librium` | لیبریوم |
| `lisdexamfetamine` | لیسدکس‌آمفتامین |
| `lithium` | لیتیوم |
| `loprazolam` | لوپرازولام |
| `lorazepam` | لورازپام |
| `lormetazepam` | لورمتازپام |
| `marinol` | مارینول |
| `meclofenoxate` | مکلوفنوکسات |
| `medazepam` | مدازپام |
| `mefloquine` | مفلوکین |
| `melatonin` | ملاتونین |
| `memantine` | ممانتین |
| `mephedrone` | مفدرون |
| `mescaline` | مسکالین |
| `metaclazepam` | متاکلازپام |
| `metaxalone` | متاکسالون |
| `methadone` | متادون |
| `methamphetamine` | مت‌آمفتامین |
| `methaqualone` | متاکوالون |
| `methcathinone` | متکاتینون |
| `methylphenidate` | متیل‌فنیدات |
| `methyprylon` | متی‌پریلون |
| `mexazolam` | مگزازولام |
| `midazolam` | میدازولام |
| `moclobemide` | موکلوبمید |
| `modafinil` | مودافینیل |
| `morpheridine` | مورفردین |
| `morphine` | مورفین |
| `n-acetylcysteine` | ان-استیل‌سیستئین |
| `naloxone` | نالوکسون |
| `naproxen` | ناپروکسن |
| `nefiracetam` | نفیراستام |
| `nicomorphine` | نیکومورفین |
| `nicotine` | نیکوتین |
| `nimetazepam` | نیمتازپام |
| `nitemazepam` | نیتمازپام |
| `nitrazepam` | نیترازپام |
| `nitrous` | نیتروس اکسید |
| `noopept` | نوپپت |
| `nordazepam` | نوردازپام |
| `nutmeg` | جوز هندی |
| `opium` | تریاک |
| `oxazepam` | اکسازپام |
| `oxazolam` | اکسازولام |
| `oxiracetam` | اکسی‌راستام |
| `oxycodone` | اکسی‌کدون |
| `oxymorphone` | اکسی‌مورفون |
| `paracetamol` | پاراستامول |
| `pemoline` | پمولین |
| `pentazocine` | پنتازوسین |
| `pentobarbital` | پنتوباربیتال |
| `pethidine` | پتیدین |
| `phenazepam` | فنازپام |
| `phenethylamine` | فنتیل‌آمین |
| `phenibut` | فنی‌بوت |
| `phenmetrazine` | فن‌مترازین |
| `phenobarbital` | فنوباربیتال |
| `phentermine` | فنترمین |
| `phenylpiracetam` | فنیل‌پیراستام |
| `picamilon` | پیکامی‌لون |
| `pinazepam` | پینازپام |
| `pipradrol` | پیپرادرول |
| `piracetam` | پیراستام |
| `pramiracetam` | پرامیراستام |
| `prazepam` | پرازپام |
| `pregabalin` | پرگابالین |
| `prochlorperazine` | پروکلرپرازین |
| `progesterone` | پروژسترون |
| `prolintane` | پرولینتان |
| `promethazine` | پرومتازین |
| `propofol` | پروپوفول |
| `propoxyphene` | پروپوکسی‌فن |
| `propranolol` | پروپرانولول |
| `propylhexedrine` | پروپیل‌هگزدرین |
| `pseudoephrine` | سودوافدرین |
| `psilocin` | سیلوسین |
| `psilocybin-mushrooms` | قارچ‌های سیلوسایبین |
| `quazepam` | کوازپام |
| `quetiapine` | کوئتیاپین |
| `rilmazafone` | ریلمازافون |
| `risperidone` | ریسپریدون |
| `salvia` | سالویا |
| `scopolamine` | اسکوپولامین |
| `secobarbital` | سکوباربیتال |
| `sertraline` | سرترالین |
| `sildenafil` | سیلدنافیل |
| `sinicuichi` | سینیکوئیچی |
| `sufentanil` | سوفنتانیل |
| `sulbutiamine` | سولبوتیامین |
| `tadalafil` | تادالافیل |
| `tapentadol` | تاپنتادول |
| `temazepam` | تمازپام |
| `tetrazepam` | تترازپام |
| `theacrine` | تئاکرین |
| `theanine` | تئانین |
| `theobromine` | تئوبرومین |
| `thiopental` | تیوپنتال |
| `tianeptine` | تیانپتین |
| `tiletamine` | تیلتامین |
| `tilidine` | تیلیدین |
| `tizanidine` | تیزانیدین |
| `tobacco` | تنباکو |
| `tramadol` | ترامادول |
| `trazodone` | ترازودون |
| `triazolam` | تریازولام |
| `viloxazine` | ویلوکسازین |
| `yerba-mate` | یربا ماته |
| `yopo` | یوپو |
| `zaleplon` | زالپلون |
| `zolazepam` | زولازپام |
| `zolpidem` | زولپیدم |
| `zopiclone` | زوپیکلون |
