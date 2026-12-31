# Confirmed Persian Glossary Snapshot (`fa`)

- **Source:** `https://dose.wiki/api/v1/glossary?locale=fa&limit=1000` (human-readable mirror: `https://dose.wiki/glossary.md?locale=fa`)
- **Snapshot date:** `2026-12-31` (latest row `updated_at`: `2026-12-31T07:40:36.103Z`)
- **Approved terms:** 694 (all `provenance: human_review`)
- **Kinds covered:** `chemical-class`, `chemical-class-alias`, `effect-category`, `effect-name`, `effect-subcategory`, `enum:carcinogenicity-level`, `enum:dose-tier`, `enum:duration-stage`, `enum:evidence-level`, `enum:interaction-tier`, `enum:legal-status`, `enum:risk-level`, `frequency`, `index-name`, `psychoactive-class`, `reagent-name`, `register`, `replication`, `route`, `section-heading`, `site-name`

## Authority & Usage Rules

- Every row in this file is **authoritative**. Do **not** silently override an approved rendering during audit/rewrite.
- Use the **Rendering** column as the standard form in headings, labels, tables, and lists.
- In running prose, prefer **Rendering**, and accept **Also accepted** variants if a sentence reads more naturally (flagging the switch only if the text mixes forms inconsistently on the same page).
- **Known internal tensions to flag (not silently override) in Section 3 (Glossary & style proposals):**
  - `Near universal` (`frequency`) is approved as `تقریباً همگانی` (variant `تقریباً عمومی`), which contains tanwin (`ً`). Keep verbatim in exact frequency/UI labels; avoid tanwin in free prose and propose `نزدیک به همگانی` in Section 3.
  - `Come Up` (`enum:duration-stage`) has rendering `اوج‌گیری اثر`, while `come-up` (`register`) has rendering `شدت گرفتن اثر` (with `اوج‌گیری اثر` as a variant). Match the exact kind for labels/tables vs prose.
  - Stiff/formal approved terms (e.g. `Dissociation` → `منفک‌شدگی`, `dissociative` → `منفک‌کننده`, `Insufflated` → `استنشاق از راه بینی`) must stay authoritative where matched; list friendlier alternatives only as proposals in Section 3.
  - **Missing from this snapshot:** `depressant`, `central nervous system`, `overdose`, `agonist`, `antagonist`, `metabolite`, `half-life`, `bioavailability`, `potency`, `dependence`, `reuptake inhibitor`, `SSRI`/`SNRI`/`MAOI`. See [supplement-terms.md](supplement-terms.md) for how to handle them.

## Refreshing This Snapshot (Manual Sync)

When network access is available, fetch the latest approved glossary before auditing:

```bash
curl -sS --fail-with-body -L "https://dose.wiki/glossary.md?locale=fa"
curl -sS --fail-with-body -L "https://dose.wiki/api/v1/glossary?locale=fa&limit=1000"
```

If `curl` exits non-zero (for example HTTP 503), surface the failure and status/body in Section 4 before falling back to this snapshot. Check `meta.total` and `meta.next_offset`; if `next_offset` is not `null`, fetch subsequent pages with `&offset=<next_offset>`.

## Terms

| English term | Kind | Rendering | Also accepted | English aliases | Provenance |
| --- | --- | --- | --- | --- | --- |
| 1,2-Diarylethylamine (diarylethylamines) | chemical-class | 1,2-دی‌آریل‌اتیل‌آمین (دی‌آریل‌اتیل‌آمین‌ها) |  | Diarylethylamine; Diarylethylamine (substituted) | human_review |
| 1,3-Propanediol dicarbamate | chemical-class-alias | 1,3-پروپان‌دی‌ال دی‌کاربامات |  | Carbamate | human_review |
| 1,4-Benzodiazepine (benzodiazepines) | chemical-class | 1,4-بنزودیازپین (بنزودیازپین‌ها) |  | 1,4-Benzodiazepine; Benzodiazepine; Benzodiazepine (N-trifluoroethyl substituted); Benzodiazepine (prodrug); Imidazobenzodiazepine | human_review |
| 1,5-Benzodiazepine | chemical-class | 1,5-بنزودیازپین |  | 1,5-benzodiazepine; 1,5-Benzodiazepine; Benzodiazepine (1,5-benzodiazepine) | human_review |
| 1. Taking Off | effect-subcategory | 1. برخاستن | 1. اوج‌گیری |  | human_review |
| 2,5-dimethoxyamphetamine | chemical-class-alias | 2,5-دی‌متوکسی‌آمفتامین |  | 2,5-Dimethoxyamphetamine (DOx) | human_review |
| 2,5-Dimethoxyamphetamine (DOx) | chemical-class | 2,5-دی‌متوکسی‌آمفتامین (DOx) |  | 2,5-dimethoxyamphetamine; Amphetamine (psychedelic); DOx | human_review |
| 2,5-Dimethoxyphenethylamine (2C-x) | chemical-class | 2,5-دی‌متوکسی‌فنتیل‌آمین (2C-x) |  | 2C-X; Benzodifuran | human_review |
| 25x-NB3OMe | chemical-class-alias | 25x-NB3OMe |  | N-(3-Methoxybenzyl)phenethylamine (x-NB3OMe) | human_review |
| 25x-NB4OMe | chemical-class-alias | 25x-NB4OMe |  | N-(4-Methoxybenzyl)phenethylamine (x-NB4OMe) | human_review |
| 25x-NBF | chemical-class-alias | 25x-NBF |  | N-(2-Fluorobenzyl)phenethylamine (x-NBF) | human_review |
| 25x-NBOH | chemical-class-alias | 25x-NBOH |  | N-(2-Hydroxybenzyl)phenethylamine (x-NBOH) | human_review |
| 25x-NBOMe | chemical-class-alias | 25x-NBOMe |  | N-(2-Methoxybenzyl)phenethylamine (x-NBOMe) | human_review |
| 2-amino-5-aryloxazoline | chemical-class-alias | 2-آمینو-5-آریل‌اکسازولین |  | 2-Amino-5-aryloxazoline (aminorexes) | human_review |
| 2-Amino-5-aryloxazoline (aminorexes) | chemical-class | 2-آمینو-5-آریل‌اکسازولین (آمینورکس‌ها) |  | 2-amino-5-aryloxazoline; Aminorex; Oxazolinone; Substituted aminorex | human_review |
| 2-Aminoindane (aminoindanes) | chemical-class | 2-آمینوایندان (آمینوایندان‌ها) |  | Aminoindane | human_review |
| 2-Benzylbenzimidazole (nitazenes) | chemical-class | 2-بنزیل‌بنزیمیدازول (نیتازن‌ها) |  | Benzimidazole (nitazene); Benzimidazole opioid; Nitazene | human_review |
| 2-Benzylpiperidine | chemical-class | 2-بنزیل‌پیپریدین |  | 2-benzylpiperidine; 2-Benzylpiperidine; Benzylpiperidine | human_review |
| 2C-X | index-name | 2C-X |  | 2,5-Dimethoxyphenethylamine (2C-x) | human_review |
| 2-Phenylmorpholine (phenylmorpholines) | chemical-class | 2-فنیل‌مورفولین (فنیل‌مورفولین‌ها) |  | Phenylmorpholine; Phenylmorpholine (substituted) | human_review |
| 2-Pyrrolidinone (racetams) | chemical-class | 2-پیرولیدینون (راستام‌ها) |  | Racetam | human_review |
| 2. The Waiting Room | effect-subcategory | 2. اتاق انتظار |  |  | human_review |
| 3,5-dimethoxyamphetamine | chemical-class-alias | 3,5-دی‌متوکسی‌آمفتامین |  | 3,5-Dimethoxyamphetamine (3C-x) | human_review |
| 3,5-Dimethoxyamphetamine (3C-x) | chemical-class | 3,5-دی‌متوکسی‌آمفتامین (3C-x) |  | 3,5-dimethoxyamphetamine; 3C-x; 3C-X | human_review |
| 3,5-dimethoxyphenethylamine | chemical-class-alias | 3,5-دی‌متوکسی‌فنتیل‌آمین |  | 3,5-Dimethoxyphenethylamine (scalines) | human_review |
| 3,5-Dimethoxyphenethylamine (scalines) | chemical-class | 3,5-دی‌متوکسی‌فنتیل‌آمین (اسکالین‌ها) |  | 3,5-dimethoxyphenethylamine; Scaline | human_review |
| 3C-x | chemical-class-alias | 3C-x |  | 3,5-Dimethoxyamphetamine (3C-x) | human_review |
| 3. The Other Side | effect-subcategory | 3. سوی دیگر | 3. آن‌سو |  | human_review |
| 4. Coming Down | effect-subcategory | 4. پایین آمدن | 4. فرود آمدن |  | human_review |
| Abnormal heartbeat | effect-name | نامنظمی ضربان قلب | ضربان قلب غیرطبیعی; آریتمی |  | human_review |
| Adamantane | chemical-class | آدامانتان |  | Adamantane derivative | human_review |
| Adamantane derivative | chemical-class-alias | مشتق آدامانتان |  | Adamantane | human_review |
| Addiction suppression | effect-name | سرکوب اعتیاد | سرکوب میل به مصرف; کاهش ولع مصرف |  | human_review |
| After Effects | enum:duration-stage | اثرات پسین | اثرات باقیمانده |  | human_review |
| After images | effect-name | پس‌تصویرها | پس‌تصویر بینایی |  | human_review |
| Alcohol | chemical-class | الکل |  | Diol (alkanediol); Tertiary alcohol | human_review |
| Alkaloid (indole) | chemical-class-alias | آلکالوئید (ایندول) |  | Indole | human_review |
| Alkaloid (mesembrine) | chemical-class-alias | آلکالوئید (مزمبرین) |  | Mesembrine alkaloid | human_review |
| Alkaloid (phenethylamine) | chemical-class-alias | آلکالوئید (فنتیل‌آمین) |  | Phenethylamine | human_review |
| Alkaloid (pyridine) | chemical-class-alias | آلکالوئید (پیریدین) |  | Pyridine alkaloid | human_review |
| Alkaloid (tropane) | index-name | آلکالوئید (تروپان) | آلکالوئید تروپانی | Tropane | human_review |
| Alkyl amine | chemical-class-alias | آلکیل‌آمین |  | Amine | human_review |
| All Effects | index-name | همه اثرات |  |  | human_review |
| All media | replication | همه رسانه‌ها |  |  | human_review |
| Alterations | effect-subcategory | تغییرات |  |  | human_review |
| Amine | chemical-class | آمین |  | Alkyl amine; Substituted amine | human_review |
| Aminoindane | chemical-class-alias | آمینوایندان |  | 2-Aminoindane (aminoindanes) | human_review |
| Aminorex | chemical-class-alias | آمینورکس |  | 2-Amino-5-aryloxazoline (aminorexes) | human_review |
| Amnesia | effect-name | فراموشی | آمنزی |  | human_review |
| Amphetamine | index-name | آمفتامین |  | α-Methylphenethylamine (amphetamines) | human_review |
| Amphetamine (psychedelic) | chemical-class-alias | آمفتامین (روان‌گردان) |  | 2,5-Dimethoxyamphetamine (DOx) | human_review |
| Amphetamines | index-name | آمفتامین‌ها |  |  | human_review |
| Amphetamine (substituted) | chemical-class-alias | آمفتامین (استخلاف‌شده) |  | α-Methylphenethylamine (amphetamines) | human_review |
| Amplifications | effect-subcategory | تشدیدها |  |  | human_review |
| Analysis | section-heading | تحلیل |  |  | human_review |
| Analysis enhancement | effect-name | تقویت تحلیل | تقویت قدرت تحلیل |  | human_review |
| Analysis suppression | effect-name | سرکوب تحلیل | تضعیف قدرت تحلیل |  | human_review |
| Analytical | effect-subcategory | تحلیلی |  |  | human_review |
| Anilidopiperidine | chemical-class-alias | آنیلیدوپیپریدین |  | Anilidopiperidine (fentanyls) | human_review |
| Anilidopiperidine (fentanyls) | chemical-class | آنیلیدوپیپریدین (فنتانیل‌ها) |  | Anilidopiperidine; Anilidopiperidine (opioid); Anilinopiperidine; Anilinopiperidine (opioid) | human_review |
| Anilidopiperidine (opioid) | chemical-class-alias | آنیلیدوپیپریدین (اپیوئید) |  | Anilidopiperidine (fentanyls) | human_review |
| Anilinopiperidine | chemical-class-alias | آنیلینوپیپریدین |  | Anilidopiperidine (fentanyls) | human_review |
| Anilinopiperidine (opioid) | chemical-class-alias | آنیلینوپیپریدین (اپیوئید) |  | Anilidopiperidine (fentanyls) | human_review |
| Anticipatory response | effect-name | پاسخ انتظاری | واکنش انتظاری |  | human_review |
| Antidepressant | psychoactive-class | ضدافسردگی | داروی ضدافسردگی |  | human_review |
| Antihistamines | index-name | آنتی‌هیستامین‌ها |  |  | human_review |
| Antipsychotic | psychoactive-class | ضدروان‌پریشی | آنتی‌سایکوتیک; داروی ضدروان‌پریشی |  | human_review |
| Anxiety | effect-name | اضطراب |  |  | human_review |
| Anxiety suppression | effect-name | سرکوب اضطراب | کاهش اضطراب |  | human_review |
| Appetite enhancement | effect-name | افزایش اشتها | تقویت اشتها |  | human_review |
| Appetite suppression | effect-name | سرکوب اشتها | کاهش اشتها |  | human_review |
| Approved replicator | replication | بازساز تأییدشده تجربه | سازنده تأییدشده بازسازی تجربه |  | human_review |
| Artist | replication | هنرمند | آفرینشگر |  | human_review |
| Artist practice | replication | شیوه فعالیت هنری | سبک فعالیت هنرمند |  | human_review |
| Artists | replication | هنرمندان |  |  | human_review |
| Arylalkylamine | chemical-class | آریل‌آلکیل‌آمین |  | Naphthylaminopropane; Naphthylaminopropane (substituted) | human_review |
| Arylcyclohexylamine | chemical-class | آریل‌سیکلوهگزیل‌آمین |  | Arylcyclohexyl-related NMDA antagonist; Diarycycloheptene | human_review |
| Arylcyclohexyl-related NMDA antagonist | chemical-class-alias | آنتاگونیست NMDA مرتبط با آریل‌سیکلوهگزیل |  | Arylcyclohexylamine | human_review |
| A-typical Hallucinogen | psychoactive-class | توهم‌زای غیرمتعارف | توهم‌زای آتیپیک |  | human_review |
| Audio | replication | صوتی | صدا |  | human_review |
| Audio Replications | section-heading | بازسازی‌های صوتی تجربه | بازسازی‌های صوتی |  | human_review |
| Auditory | effect-subcategory | شنوایی |  |  | human_review |
| Auditory distortion | effect-name | تحریف شنوایی |  |  | human_review |
| Auditory Effects | effect-category | اثرات شنوایی |  |  | human_review |
| Auditory enhancement | effect-name | تقویت شنوایی |  |  | human_review |
| Auditory hallucination | effect-name | توهم شنوایی |  |  | human_review |
| Auditory misinterpretation | effect-name | تفسیر نادرست شنوایی | برداشت نادرست شنوایی |  | human_review |
| Auditory suppression | effect-name | سرکوب شنوایی |  |  | human_review |
| Autonomic | effect-subcategory | عصبی خودمختار | اتونوم |  | human_review |
| Autonomous entity | effect-name | موجودیت مستقل | موجود مستقل |  | human_review |
| Autonomous voice communication | effect-name | ارتباط با صدای درونی مستقل | گفت‌وگو با صدای درونی مستقل |  | human_review |
| Back pain | effect-name | کمردرد | پشت‌درد |  | human_review |
| Barbiturate | chemical-class | باربیتورات |  | Thiobarbituric acid derivative | human_review |
| Barbiturates | index-name | باربیتورات‌ها |  |  | human_review |
| Benzamide | chemical-class | بنزامید |  |  | human_review |
| Benzeneacetamide | chemical-class-alias | بنزن‌استامید |  | Benzeneacetamide (U-compounds) | human_review |
| Benzeneacetamide (U-compounds) | chemical-class | بنزن‌استامید (ترکیبات U) |  | Benzeneacetamide; U-compound | human_review |
| Benzhydrol | chemical-class-alias | بنزهیدرول |  | Diphenylmethanol (benzhydrols) | human_review |
| Benzhydryl | chemical-class-alias | بنزهیدریل |  | Diphenylmethanol (benzhydrols) | human_review |
| Benzimidazole | chemical-class | بنزیمیدازول |  |  | human_review |
| Benzimidazole (nitazene) | chemical-class-alias | بنزیمیدازول (نیتازن) |  | 2-Benzylbenzimidazole (nitazenes) | human_review |
| Benzimidazole opioid | chemical-class-alias | اپیوئید بنزیمیدازولی |  | 2-Benzylbenzimidazole (nitazenes) | human_review |
| Benzochromene | chemical-class-alias | بنزوکرومن |  | Dibenzopyran | human_review |
| Benzodiazepine | chemical-class-alias | بنزودیازپین |  | 1,4-Benzodiazepine (benzodiazepines) | human_review |
| Benzodiazepine (1,5-benzodiazepine) | chemical-class-alias | بنزودیازپین (1,5-بنزودیازپین) |  | 1,5-Benzodiazepine | human_review |
| Benzodiazepine (N-trifluoroethyl substituted) | chemical-class-alias | بنزودیازپین (استخلاف‌شده با N-تری‌فلوئورواتیل) |  | 1,4-Benzodiazepine (benzodiazepines) | human_review |
| Benzodiazepine (prodrug) | chemical-class-alias | بنزودیازپین (پیش‌دارو) |  | 1,4-Benzodiazepine (benzodiazepines) | human_review |
| Benzodiazepines | index-name | بنزودیازپین‌ها |  |  | human_review |
| Benzodiazepine (triazolobenzodiazepine) | chemical-class-alias | بنزودیازپین (تریازولوبنزودیازپین) |  | Triazolobenzodiazepine | human_review |
| Benzodifuran | chemical-class-alias | بنزودی‌فوران |  | 2,5-Dimethoxyphenethylamine (2C-x) | human_review |
| Benzofuran | index-name | بنزوفوران |  | Benzofuranethylamine (benzofurans) | human_review |
| Benzofuran (benzodihydrodifuran) | chemical-class-alias | بنزوفوران (بنزودی‌هیدرودی‌فوران) |  | Benzofuranethylamine (benzofurans) | human_review |
| Benzofuran (dihydrobenzofuran) | chemical-class-alias | بنزوفوران (دی‌هیدروبنزوفوران) |  | Benzofuranethylamine (benzofurans) | human_review |
| Benzofuranethylamine (benzofurans) | chemical-class | بنزوفوران‌اتیل‌آمین (بنزوفوران‌ها) |  | Benzofuran; Benzofuran (benzodihydrodifuran); Benzofuran (dihydrobenzofuran); Benzofuran (psychedelic); Benzofuran (substituted) | human_review |
| Benzofuran (psychedelic) | chemical-class-alias | بنزوفوران (روان‌گردان) |  | Benzofuranethylamine (benzofurans) | human_review |
| Benzofuran (substituted) | chemical-class-alias | بنزوفوران (استخلاف‌شده) |  | Benzofuranethylamine (benzofurans) | human_review |
| Benzoylindole | chemical-class-alias | بنزوئیل‌ایندول |  | Cannabinoid | human_review |
| Benzylamine | chemical-class | بنزیل‌آمین |  |  | human_review |
| Benzylpiperazine (piperazines) | chemical-class | بنزیل‌پیپرازین (پیپرازین‌ها) |  | Phenylpiperazine; Piperazine | human_review |
| Benzylpiperidine | chemical-class-alias | بنزیل‌پیپریدین |  | 2-Benzylpiperidine | human_review |
| Beta-carboline | chemical-class-alias | بتا-کاربولین |  | β-Carboline | human_review |
| Bodily | effect-subcategory | بدنی |  |  | human_review |
| Bodily control enhancement | effect-name | تقویت کنترل بدن | تقویت کنترل بدنی |  | human_review |
| Bodily pressures | effect-name | احساس فشار در بدن | فشارهای بدنی |  | human_review |
| Body odour alteration | effect-name | تغییر بوی بدن |  |  | human_review |
| Brain zaps | effect-name | احساس شوک الکتریکی در سر | شوک‌های الکتریکی مغزی; برین‌زپ |  | human_review |
| Brightness alteration | effect-name | تغییر روشنایی | تغییر درخشندگی |  | human_review |
| Brominated indole alkaloid | chemical-class-alias | آلکالوئید ایندولی برم‌دار |  | Tryptamine | human_review |
| Bronchodilation | effect-name | گشادی برونش‌ها | اتساع نایژه‌ها; برونکودیلاتاسیون |  | human_review |
| Buccal | route | جذب از راه مخاط گونه | بوکال; مخاط گونه |  | human_review |
| Cannabinoid | psychoactive-class | کانابینوئید |  | Benzoylindole; Cannabinoid (phytocannabinoid); Cannabinoid (synthetic); Indazolecarboxamide (synthetic cannabinoid); Naphthoylindole (synthetic cannabinoid) | human_review |
| Cannabinoid (phytocannabinoid) | chemical-class-alias | کانابینوئید (فیتوکانابینوئید) |  | Cannabinoid | human_review |
| Cannabinoid (synthetic) | chemical-class-alias | کانابینوئید (سنتتیک) |  | Cannabinoid | human_review |
| Carbamate | chemical-class | کاربامات |  | 1,3-Propanediol dicarbamate | human_review |
| Cardiovascular | effect-subcategory | قلبی‌عروقی | قلبی و عروقی |  | human_review |
| Cardiovascular Effects | effect-category | اثرات قلبی‌عروقی | اثرات قلبی و عروقی |  | human_review |
| Catharsis | effect-name | پالایش هیجانی | کاتارسیس; تخلیه هیجانی |  | human_review |
| Cathinone | index-name | کاتینون |  | β-Ketoamphetamine (cathinones) | human_review |
| Cathinone (substituted) | chemical-class-alias | کاتینون (استخلاف‌شده) |  | β-Ketoamphetamine (cathinones) | human_review |
| Caution | enum:interaction-tier | احتیاط |  |  | human_review |
| Changes in felt bodily form | effect-name | تغییر در ادراک شکل بدن | تغییر در حس شکل بدن |  | human_review |
| Changes in felt gravity | effect-name | تغییر در ادراک گرانش | تغییر در حس جاذبه; تغییر در احساس گرانش |  | human_review |
| Chromatic aberration | effect-name | ابیراهی رنگی | حاشیه‌دار شدن رنگی |  | human_review |
| Citations | section-heading | ارجاعات |  |  | human_review |
| Classification | section-heading | رده‌بندی | طبقه‌بندی |  | human_review |
| Closed-eye | replication | با چشمان بسته |  |  | human_review |
| Cognitive | index-name | شناختی |  |  | human_review |
| Cognitive Amplifications | effect-category | تشدیدهای شناختی |  |  | human_review |
| Cognitive disconnection | effect-name | قطع ارتباط شناختی |  |  | human_review |
| Cognitive dysphoria | effect-name | ناخوشی شناختی | ملالت شناختی; دیسفوری شناختی |  | human_review |
| Cognitive Effects | effect-category | اثرات شناختی |  |  | human_review |
| Cognitive euphoria | effect-name | سرخوشی شناختی |  |  | human_review |
| Cognitive fatigue | effect-name | خستگی شناختی | خستگی ذهنی |  | human_review |
| Cognitive Suppressions | effect-category | سرکوب‌های شناختی |  |  | human_review |
| Colour enhancement | effect-name | تقویت رنگ‌ها |  |  | human_review |
| Colour replacement | effect-name | جایگزینی رنگ‌ها | جایگزینی ثابت رنگ‌ها |  | human_review |
| Colour shifting | effect-name | تغییر پیوسته رنگ‌ها | چرخش رنگ‌ها |  | human_review |
| Colour suppression | effect-name | سرکوب رنگ‌ها | کم‌رنگ شدن رنگ‌ها |  | human_review |
| comedown | register | فروکش کردن اثر | افت اثر |  | human_review |
| come-up | register | شدت گرفتن اثر | اوج‌گیری اثر; صعود اثر |  | human_review |
| Come Up | enum:duration-stage | اوج‌گیری اثر | صعود اثر |  | human_review |
| Comfortable | effect-subcategory | خوشایند | آسوده |  | human_review |
| Common | frequency | رایج | شایع |  | human_review |
| Component controllability | effect-name | کنترل‌پذیری مؤلفه‌ها | کنترل ارادی اجزای تجربه |  | human_review |
| Compulsive redosing | effect-name | تکرار اجباری دوز | مصرف مجدد وسواسی; تکرار وسواسی دوز |  | human_review |
| Conceptual thinking | effect-name | تفکر مفهومی |  |  | human_review |
| Confirmed | enum:carcinogenicity-level | تأییدشده |  |  | human_review |
| Confusion | effect-name | سردرگمی | گیجی ذهنی |  | human_review |
| Constipation | effect-name | یبوست |  |  | human_review |
| Content family | replication | دسته محتوا | خانواده محتوا |  | human_review |
| Contributors | section-heading | مشارکت‌کنندگان |  |  | human_review |
| Controlled precursor | enum:legal-status | پیش‌ساز تحت کنترل قانونی |  |  | human_review |
| Coordination | effect-subcategory | هماهنگی | هماهنگی حرکتی |  | human_review |
| Cough suppression | effect-name | سرکوب سرفه | مهار سرفه |  | human_review |
| Creativity enhancement | effect-name | تقویت خلاقیت |  |  | human_review |
| Creativity suppression | effect-name | سرکوب خلاقیت |  |  | human_review |
| Cycloalkylamine | chemical-class | سیکلوآلکیل‌آمین |  |  | human_review |
| Cyclopyrrolone | chemical-class | سیکلوپیرولون |  |  | human_review |
| Dangerous | enum:interaction-tier | خطرناک |  |  | human_review |
| Dark surrealism | replication | سوررئالیسم تاریک |  |  | human_review |
| Decreased blood pressure | effect-name | کاهش فشار خون | افت فشار خون |  | human_review |
| Decreased heart rate | effect-name | کاهش ضربان قلب | برادی‌کاردی; کندی ضربان قلب |  | human_review |
| Decreased libido | effect-name | کاهش میل جنسی | کاهش لیبیدو |  | human_review |
| Decriminalized | enum:legal-status | جرم‌زدایی‌شده |  |  | human_review |
| Dehydration | effect-name | کم‌آبی بدن | دهیدراتاسیون |  | human_review |
| Deja vu | effect-name | دژاوو | آشناپنداری |  | human_review |
| deliriant | register | هذیان‌آور |  |  | human_review |
| Deliriants | replication | هذیان‌آورها |  |  | human_review |
| Delirium | effect-name | هذیان | روان‌آشفتگی حاد |  | human_review |
| Delusion | effect-name | باور هذیانی |  |  | human_review |
| Depersonalization | effect-name | مسخ شخصیت | خودبیگانگی |  | human_review |
| Dephenylmethane | chemical-class-alias | دی‌فنیل‌متان |  | Diphenylmethanol (benzhydrols) | human_review |
| Depicted effect | replication | اثر بازنمایی‌شده | اثر به تصویر کشیده‌شده |  | human_review |
| Depression | effect-name | افسردگی |  |  | human_review |
| Depression reduction | effect-name | کاهش افسردگی | تسکین افسردگی |  | human_review |
| Depth perception distortions | effect-name | تحریف درک عمق | تحریف‌های درک عمق |  | human_review |
| Derealization | effect-name | مسخ واقعیت |  |  | human_review |
| Diarrhea | effect-name | اسهال |  |  | human_review |
| Diarycycloheptene | chemical-class-alias | دی‌آریل‌سیکلوهپتن |  | Arylcyclohexylamine | human_review |
| Diarylethylamine | chemical-class-alias | دی‌آریل‌اتیل‌آمین |  | 1,2-Diarylethylamine (diarylethylamines) | human_review |
| Diarylethylamine (substituted) | index-name | دی‌آریل‌اتیل‌آمین (استخلافی) | دی‌آریل‌اتیل‌آمین جایگزین‌شده | 1,2-Diarylethylamine (diarylethylamines) | human_review |
| Dibenzopyran | chemical-class | دی‌بنزوپیران |  | Benzochromene | human_review |
| Difficulty urinating | effect-name | دشواری در ادرار کردن | احتباس ادرار; سختی ادرار |  | human_review |
| Diffraction | effect-name | پراش نور | پراش |  | human_review |
| Diol (alkanediol) | chemical-class-alias | دی‌ال (آلکان‌دی‌ال) |  | Alcohol | human_review |
| Diphenylheptane (opioid) | chemical-class-alias | دی‌فنیل‌هپتان (اپیوئید) |  | Diphenylpropylamine | human_review |
| Diphenylmethanethiol | chemical-class-alias | دی‌فنیل‌متان‌تیول |  | Diphenylmethanethiol (modafinils) | human_review |
| Diphenylmethanethiol (modafinils) | chemical-class | دی‌فنیل‌متان‌تیول (مدافینیل‌ها) |  | Diphenylmethanethiol; Diphenylmethylsulfinylacetamide (modafinil analogue) | human_review |
| Diphenylmethanol | chemical-class-alias | دی‌فنیل‌متانول |  | Diphenylmethanol (benzhydrols) | human_review |
| Diphenylmethanol (benzhydrols) | chemical-class | دی‌فنیل‌متانول (بنزهیدرول‌ها) |  | Benzhydrol; Benzhydryl; Dephenylmethane; Diphenylmethanol; Ethanolamine; Ethanolamine derivative (antihistamine) | human_review |
| Diphenylmethylsulfinylacetamide (modafinil analogue) | chemical-class-alias | دی‌فنیل‌متیل‌سولفینیل‌استامید (آنالوگ مدافینیل) |  | Diphenylmethanethiol (modafinils) | human_review |
| Diphenylpropylamine | chemical-class | دی‌فنیل‌پروپیل‌آمین |  | Diphenylheptane (opioid) | human_review |
| Disconnection | register | جدایی |  |  | human_review |
| Disconnective | effect-subcategory | قطع ارتباط | حس قطع ارتباط |  | human_review |
| Disconnective Effects | effect-category | اثرات گسست‌زا |  |  | human_review |
| Disinhibition | effect-name | مهارگسیختگی | کاهش بازداری; بازداری‌زدایی |  | human_review |
| Disregard Everything I Say | site-name | Disregard Everything I Say |  |  | human_review |
| Dissociation | register | منفک‌شدگی |  |  | human_review |
| dissociative | register | منفک‌کننده | تجزیه‌کننده; دیسوسیتیو |  | human_review |
| Dissociatives | replication | گسست‌آورها | تجزیه‌کننده‌ها |  | human_review |
| Distortions | effect-subcategory | تحریف‌ها |  |  | human_review |
| Dizziness | effect-name | سرگیجه |  |  | human_review |
| dosage | register | دوز مصرفی | مقدار مصرف; دوز |  | human_review |
| Dosage & Duration | section-heading | دوز مصرفی و مدت‌زمان اثر | دوز و مدت‌زمان |  | human_review |
| Dosage independent intensity | effect-name | شدت مستقل از دوز |  |  | human_review |
| dose.wiki | site-name | dose.wiki |  |  | human_review |
| Double vision | effect-name | دوبینی |  |  | human_review |
| DOx | chemical-class-alias | DOx |  | 2,5-Dimethoxyamphetamine (DOx) | human_review |
| Dream potentiation | effect-name | تقویت رویاها | تشدید رویاها; تقویت خواب‌دیدن |  | human_review |
| Dream suppression | effect-name | سرکوب رویاها | کاهش رویاها |  | human_review |
| Drifting | effect-name | شناوری بینایی | موج‌دار شدن تصویر |  | human_review |
| Drug | replication | ماده | ماده روان‌فعال |  | human_review |
| Drug class | replication | رده ماده | رده مواد |  | human_review |
| Drug class in title | replication | رده ماده در عنوان |  |  | human_review |
| Drug in title | replication | نام ماده در عنوان |  |  | human_review |
| Dry mouth | effect-name | خشکی دهان |  |  | human_review |
| Duration | section-heading | مدت‌زمان اثر | مدت‌زمان |  | human_review |
| Editorial Review | section-heading | بازبینی تحریریه |  |  | human_review |
| Effect illustrations | replication | تصویرسازی‌های اثر | تصویرسازی اثرات |  | human_review |
| Effect Index | site-name | Effect Index |  |  | human_review |
| Ego death | effect-name | مرگ ایگو | انحلال ایگو; فنای نفس |  | human_review |
| Ego inflation | effect-name | تورم ایگو | بزرگ‌شدن ایگو; خودبزرگ‌بینی |  | human_review |
| Ego replacement | effect-name | جایگزینی ایگو | جایگزینی هویت |  | human_review |
| Ehrlich | reagent-name | ارلیخ |  |  | human_review |
| Emotional | effect-subcategory | هیجانی | عاطفی |  | human_review |
| Emotion intensification | effect-name | تشدید احساسات | تشدید هیجانات; تقویت احساسات |  | human_review |
| Emotion suppression | effect-name | سرکوب احساسات | تخت‌شدن عاطفی; کندی هیجانی |  | human_review |
| empathogenic | register | عاطفه‌گشا | انتاکتوژن |  | human_review |
| Empathy, affection, and sociability enhancement | effect-name | تقویت همدلی، عاطفه و معاشرت‌پذیری |  |  | human_review |
| Enhancement and suppression cycles | effect-name | چرخه‌های تقویت و سرکوب |  |  | human_review |
| Enhancements | effect-subcategory | تقویت‌ها |  |  | human_review |
| Entactogen | psychoactive-class | انتاکتوژن | همدلی‌زا |  | human_review |
| entactogenic | register | عاطفه‌گشا | انتاکتوژن |  | human_review |
| Environmental cubism | effect-name | کوبیسم محیطی | مکعبی شدن محیط |  | human_review |
| Environmental patterning | effect-name | الگودار شدن محیط | شکل‌گیری الگو در محیط |  | human_review |
| Ethanolamine | chemical-class-alias | اتانول‌آمین |  | Diphenylmethanol (benzhydrols) | human_review |
| Ethanolamine derivative (antihistamine) | chemical-class-alias | مشتق اتانول‌آمین (آنتی‌هیستامین) |  | Diphenylmethanol (benzhydrols) | human_review |
| Ether | chemical-class | اتر |  |  | human_review |
| Euphoria | effect-subcategory | سرخوشی |  |  | human_review |
| Excessive yawning | effect-name | خمیازه بیش‌ازحد | خمیازه مفرط |  | human_review |
| Existential self-realization | effect-name | خودآگاهی وجودی | درک وجودی خویشتن; خودتحقق‌یابی وجودی |  | human_review |
| Experiential replications | replication | بازسازی‌های تجربی | آثار بازسازی تجربه |  | human_review |
| Explanatory figures | replication | شکل‌ها و نمودارهای توضیحی | نمودارهای توضیحی |  | human_review |
| External hallucination | effect-name | توهم بیرونی | توهم خارجی |  | human_review |
| Extremely High | enum:risk-level | بسیار بالا | بسیار زیاد |  | human_review |
| Extremely Low | enum:risk-level | بسیار پایین | بسیار کم |  | human_review |
| Feelings of impending doom | effect-name | احساس فاجعه قریب‌الوقوع | احساس خطر قریب‌الوقوع |  | human_review |
| Fentanyl analogues | index-name | آنالوگ‌های فنتانیل | هم‌ساخت‌های فنتانیل |  | human_review |
| Field of view alteration | effect-name | تغییر میدان دید |  |  | human_review |
| Focus enhancement | effect-name | تقویت تمرکز |  |  | human_review |
| Focus suppression | effect-name | سرکوب تمرکز | کاهش تمرکز |  | human_review |
| Folin | reagent-name | فولین |  |  | human_review |
| Frame rate suppression | effect-name | کاهش نرخ فریم بینایی | دید مقطع |  | human_review |
| Frequent | frequency | پرتکرار | بسیار رایج |  | human_review |
| Frequent urination | effect-name | تکرر ادرار |  |  | human_review |
| Froehde | reagent-name | فروده |  |  | human_review |
| Furanolactone | chemical-class | فورانولاکتون |  | Neoclerodane diterpenoid | human_review |
| GABA analogue | chemical-class-alias | آنالوگ GABA |  | γ-Aminobutyric acid analogue (gabapentinoids) | human_review |
| GABA analogue (gabapentinoid) | chemical-class-alias | آنالوگ GABA (گاباپنتینوئید) |  | γ-Aminobutyric acid analogue (gabapentinoids) | human_review |
| GABA analogue (prodrug) | chemical-class-alias | آنالوگ GABA (پیش‌دارو) |  | γ-Aminobutyric acid analogue (gabapentinoids) | human_review |
| GABA analogues | index-name | آنالوگ‌های GABA | هم‌ساخت‌های GABA |  | human_review |
| Gabapentinoid | chemical-class-alias | گاباپنتینوئید |  | γ-Aminobutyric acid analogue (gabapentinoids) | human_review |
| Gait alteration | effect-name | تغییر نحوه راه‌رفتن | تغییر گام‌برداری; اختلال گام‌برداری |  | human_review |
| Gallic | reagent-name | گالیک | اسید گالیک |  | human_review |
| Generative abstract art | replication | هنر انتزاعی مولد | هنر انتزاعی زایا |  | human_review |
| Geometric Patterns | effect-category | الگوهای هندسی |  |  | human_review |
| Geometry | effect-name | هندسه بینایی | هندسه |  | human_review |
| Geometry Video Script | effect-name | متن ویدیوی هندسه | فیلم‌نامه ویدیوی هندسه |  | human_review |
| Glossolalia | effect-name | گلوسولالیا | زبان‌گویی بی‌معنا; زبان‌گویی ناخودآگاه |  | human_review |
| Gustatory | effect-subcategory | چشایی |  |  | human_review |
| Gustatory Effects | effect-subcategory | اثرات چشایی |  |  | human_review |
| Gustatory enhancement | effect-name | تقویت چشایی | تقویت حس چشایی |  | human_review |
| Gustatory hallucination | effect-name | توهم چشایی |  |  | human_review |
| Gustatory suppression | effect-name | سرکوب چشایی | کاهش حس چشایی |  | human_review |
| Hallucinatory Effects | effect-category | اثرات توهمی |  |  | human_review |
| Hallucinatory States | effect-subcategory | حالات توهمی |  |  | human_review |
| hallucinogen | register | توهم‌زا |  |  | human_review |
| Harmala alkaloid | chemical-class-alias | آلکالوئید هارمالا |  | β-Carboline | human_review |
| Harm Potential | section-heading | پتانسیل آسیب | ظرفیت آسیب‌زایی |  | human_review |
| harm reduction | register | کاهش آسیب |  |  | human_review |
| Headache | effect-name | سردرد |  |  | human_review |
| Heavy | enum:dose-tier | سنگین | بسیار زیاد |  | human_review |
| Hexahydroazepinoindole | chemical-class-alias | هگزاهیدروآزپینوایندول |  | Hexahydroazepinoindole (ibogalogs) | human_review |
| Hexahydroazepinoindole (ibogalogs) | chemical-class | هگزاهیدروآزپینوایندول (ایبوگالوگ‌ها) |  | Hexahydroazepinoindole; Iboga alkaloid; Ibogalog | human_review |
| High | enum:risk-level | بالا | زیاد |  | human_review |
| History & Culture | section-heading | تاریخچه و فرهنگ |  |  | human_review |
| Hofmann | reagent-name | هافمن |  |  | human_review |
| Iboga alkaloid | chemical-class-alias | آلکالوئید ایبوگا |  | Hexahydroazepinoindole (ibogalogs) | human_review |
| Ibogalog | chemical-class-alias | ایبوگالوگ |  | Hexahydroazepinoindole (ibogalogs) | human_review |
| Identification | section-heading | مشخصات شیمیایی | شناسه شیمیایی |  | human_review |
| Identity alteration | effect-name | دگرگونی هویت | تغییر در حس هویت |  | human_review |
| Illegal | enum:legal-status | غیرقانونی |  |  | human_review |
| Illegal (analog/blanket ban) | enum:legal-status | غیرقانونی (ممنوعیت آنالوگ یا گروهی) |  |  | human_review |
| IM | route | تزریق عضلانی |  |  | human_review |
| Images | replication | تصاویر |  |  | human_review |
| Imidazobenzodiazepine | chemical-class-alias | ایمیدازوبنزودیازپین |  | 1,4-Benzodiazepine (benzodiazepines) | human_review |
| Imidazopyridine | chemical-class | ایمیدازوپیریدین |  |  | human_review |
| Immersion enhancement | effect-name | تقویت غوطه‌وری |  |  | human_review |
| Impairment | effect-subcategory | اختلال عملکرد | افت شناختی |  | human_review |
| Increased blood pressure | effect-name | افزایش فشار خون |  |  | human_review |
| Increased bodily temperature | effect-name | افزایش دمای بدن | بالا رفتن دمای بدن |  | human_review |
| Increased heart rate | effect-name | افزایش ضربان قلب | تاکیکاردی; تندی ضربان قلب |  | human_review |
| Increased libido | effect-name | افزایش میل جنسی | افزایش لیبیدو |  | human_review |
| Increased music appreciation | effect-name | افزایش لذت از موسیقی | تقویت درک و لذت موسیقی |  | human_review |
| Increased pareidolia | effect-name | افزایش پاریدولیا | تشدید پاریدولیا |  | human_review |
| Increased perspiration | effect-name | افزایش تعریق | تعریق بیش‌ازحد |  | human_review |
| Increased phlegm production | effect-name | افزایش تولید خلط | افزایش ترشح خلط |  | human_review |
| Increased salivation | effect-name | افزایش ترشح بزاق | افزایش بزاق دهان |  | human_review |
| Increased sense of humor | effect-name | افزایش حس شوخ‌طبعی | تقویت حس شوخ‌طبعی |  | human_review |
| Increased suggestibility | effect-name | افزایش تلقین‌پذیری |  |  | human_review |
| Indazole | chemical-class | ایندازول |  |  | human_review |
| Indazolecarboxamide (synthetic cannabinoid) | chemical-class-alias | ایندازول‌کربوکسامید (کانابینوئید سنتتیک) |  | Cannabinoid | human_review |
| Indole | chemical-class | ایندول |  | Alkaloid (indole); Indole alkaloid | human_review |
| Indole alkaloid | chemical-class-alias | آلکالوئید ایندولی |  | Indole | human_review |
| Inhaled | route | استنشاقی |  |  | human_review |
| Injected | route | تزریقی |  |  | human_review |
| Insufflated | route | استنشاق از راه بینی | بینی |  | human_review |
| Interactions | section-heading | تداخل‌ها | تداخل‌های دارویی |  | human_review |
| Internal hallucination | effect-name | توهم درونی | توهم داخلی |  | human_review |
| Intramuscular | route | تزریق عضلانی | عضلانی |  | human_review |
| Intranasal | route | داخل‌بینی |  |  | human_review |
| Intravenous | route | تزریق وریدی | وریدی |  | human_review |
| Introspection | effect-name | درون‌نگری |  |  | human_review |
| Irritability | effect-name | تحریک‌پذیری | زودرنجی |  | human_review |
| Isoxazole | chemical-class | ایزوکسازول |  |  | human_review |
| Itchiness | effect-name | خارش | خارش پوست |  | human_review |
| IV | route | تزریق وریدی |  |  | human_review |
| IV/IM | route | تزریق وریدی یا عضلانی |  |  | human_review |
| Jamais vu | effect-name | ژامه‌وو | ناآشناپنداری |  | human_review |
| Language suppression | effect-name | سرکوب توانایی زبانی | تضعیف کارکرد زبانی; سرکوب گفتار و زبان |  | human_review |
| Laughter fits | effect-name | حملات خنده | خنده‌های غیرقابل‌کنترل |  | human_review |
| Legality | section-heading | وضعیت قانونی |  |  | human_review |
| Legal (regulated) | enum:legal-status | قانونی (تحت مقررات) |  |  | human_review |
| Library | index-name | کتابخانه | مجموعه منابع |  | human_review |
| Liebermann | reagent-name | لیبرمن |  |  | human_review |
| Light | enum:dose-tier | سبک | کم |  | human_review |
| Limited | enum:evidence-level | محدود |  |  | human_review |
| Low | enum:risk-level | پایین | کم |  | human_review |
| Lysergamide | chemical-class | لیزرگامید |  |  | human_review |
| Machinescapes | effect-name | چشم‌اندازهای مکانیکی | مناظر مکانیکی |  | human_review |
| Magnification | effect-name | بزرگ‌نمایی بینایی | بزرگ‌نمایی |  | human_review |
| Mandelin | reagent-name | ماندلین |  |  | human_review |
| Mania | effect-name | شیدایی | مانیا |  | human_review |
| Marquis | reagent-name | مارکی |  |  | human_review |
| MDxx | chemical-class-alias | MDxx |  | Methylenedioxyphenethylamine (MDxx) | human_review |
| Mecke | reagent-name | مکه |  |  | human_review |
| Media | replication | رسانه |  |  | human_review |
| Memory enhancement | effect-name | تقویت حافظه |  |  | human_review |
| Memory replays | effect-name | بازپخش خاطرات | بازآفرینی خاطرات |  | human_review |
| Memory suppression | effect-name | سرکوب حافظه | تضعیف حافظه |  | human_review |
| Mesembrine alkaloid | chemical-class | آلکالوئید مزمبرین |  | Alkaloid (mesembrine); Sceletium alkaloid | human_review |
| Meta | section-heading | اطلاعات صفحه | فراداده |  | human_review |
| Methylenedioxyphenethylamine (MDxx) | chemical-class | متیلن‌دی‌اکسی‌فنتیل‌آمین (MDxx) |  | MDxx | human_review |
| Mindfulness | effect-name | ذهن‌آگاهی | حضور ذهن |  | human_review |
| Miscellaneous | psychoactive-class | متفرقه |  |  | human_review |
| Mixed emotions | effect-name | احساسات آمیخته | احساسات ترکیبی; احساسات درهم‌آمیخته |  | human_review |
| Modafinil-like | index-name | شبه مدافینیل | مواد مشابه مدافینیل |  | human_review |
| Moderate | enum:dose-tier | متوسط |  |  | human_review |
| More Info | index-name | اطلاعات بیشتر |  |  | human_review |
| Morphinan | chemical-class | مورفینان |  | Morphinan (opioid); Morphinan (substituted) | human_review |
| Morphinan (opioid) | chemical-class-alias | مورفینان (اپیوئید) |  | Morphinan | human_review |
| Morphinan (substituted) | chemical-class-alias | مورفینان (استخلاف‌شده) |  | Morphinan | human_review |
| Motivation enhancement | effect-name | تقویت انگیزه |  |  | human_review |
| Motivation suppression | effect-name | سرکوب انگیزه | کاهش انگیزه; بی‌انگیزگی |  | human_review |
| Motor control loss | effect-name | از دست رفتن کنترل حرکتی | فقدان کنترل حرکتی; اختلال کنترل حرکتی |  | human_review |
| Mouth numbing | effect-name | بی‌حسی دهان |  |  | human_review |
| Multiple thought streams | effect-name | جریان‌های فکری متعدد | چندجریانی فکر |  | human_review |
| Multisensory | effect-subcategory | چندحسی |  |  | human_review |
| Multisensory Effects | effect-category | اثرات چندحسی |  |  | human_review |
| Muscle cramp | effect-name | گرفتگی عضلانی | اسپاسم عضلانی; کرامپ عضلانی |  | human_review |
| Muscle relaxation | effect-name | شل‌شدگی عضلانی | آرامش عضلانی; انبساط عضلانی |  | human_review |
| Muscle tension | effect-name | تنش عضلانی | سفتی عضلانی |  | human_review |
| Muscle twitching | effect-name | پرش عضلانی | فاسیکولاسیون عضلانی |  | human_review |
| N-(2-fluorobenzyl)phenethylamine | chemical-class-alias | N-(2-فلوئوروبنزیل)فنتیل‌آمین |  | N-(2-Fluorobenzyl)phenethylamine (x-NBF) | human_review |
| N-(2-Fluorobenzyl)phenethylamine (x-NBF) | chemical-class | N-(2-فلوئوروبنزیل)فنتیل‌آمین (x-NBF) |  | 25x-NBF; N-(2-fluorobenzyl)phenethylamine; NBF | human_review |
| N-(2-hydroxybenzyl)phenethylamine | chemical-class-alias | N-(2-هیدروکسی‌بنزیل)فنتیل‌آمین |  | N-(2-Hydroxybenzyl)phenethylamine (x-NBOH) | human_review |
| N-(2-Hydroxybenzyl)phenethylamine (x-NBOH) | chemical-class | N-(2-هیدروکسی‌بنزیل)فنتیل‌آمین (x-NBOH) |  | 25x-NBOH; N-(2-hydroxybenzyl)phenethylamine; NBOH | human_review |
| N-(2-Methoxybenzyl)phenethylamine (x-NBOMe) | chemical-class | N-(2-متوکسی‌بنزیل)فنتیل‌آمین (x-NBOMe) |  | 25x-NBOMe; NBOMe | human_review |
| N-(3-methoxybenzyl)phenethylamine | chemical-class-alias | N-(3-متوکسی‌بنزیل)فنتیل‌آمین |  | N-(3-Methoxybenzyl)phenethylamine (x-NB3OMe) | human_review |
| N-(3-Methoxybenzyl)phenethylamine (x-NB3OMe) | chemical-class | N-(3-متوکسی‌بنزیل)فنتیل‌آمین (x-NB3OMe) |  | 25x-NB3OMe; N-(3-methoxybenzyl)phenethylamine; NB3OMe | human_review |
| N-(4-methoxybenzyl)phenethylamine | chemical-class-alias | N-(4-متوکسی‌بنزیل)فنتیل‌آمین |  | N-(4-Methoxybenzyl)phenethylamine (x-NB4OMe) | human_review |
| N-(4-Methoxybenzyl)phenethylamine (x-NB4OMe) | chemical-class | N-(4-متوکسی‌بنزیل)فنتیل‌آمین (x-NB4OMe) |  | 25x-NB4OMe; N-(4-methoxybenzyl)phenethylamine; NB4OMe | human_review |
| Naphthoylindole (synthetic cannabinoid) | chemical-class-alias | نفتوئیل‌ایندول (کانابینوئید سنتتیک) |  | Cannabinoid | human_review |
| Naphthylaminopropane | chemical-class-alias | نفتیل‌آمینوپروپان |  | Arylalkylamine | human_review |
| Naphthylaminopropane (substituted) | chemical-class-alias | نفتیل‌آمینوپروپان (استخلاف‌شده) |  | Arylalkylamine | human_review |
| Natural | index-name | طبیعی |  |  | human_review |
| Nausea | effect-name | تهوع | حالت تهوع |  | human_review |
| Nausea suppression | effect-name | سرکوب تهوع | کاهش تهوع |  | human_review |
| NB3OMe | chemical-class-alias | NB3OMe |  | N-(3-Methoxybenzyl)phenethylamine (x-NB3OMe) | human_review |
| NB4OMe | chemical-class-alias | NB4OMe |  | N-(4-Methoxybenzyl)phenethylamine (x-NB4OMe) | human_review |
| N-benzylphenethylamine | chemical-class-alias | N-بنزیل‌فنتیل‌آمین |  | N-Benzylphenethylamine (x-NBx) | human_review |
| N-Benzylphenethylamine (x-NBx) | chemical-class | N-بنزیل‌فنتیل‌آمین (x-NBx) |  | N-benzylphenethylamine; NBx; Phenethylamine (N-benzylated) | human_review |
| NBF | chemical-class-alias | NBF |  | N-(2-Fluorobenzyl)phenethylamine (x-NBF) | human_review |
| NBOH | chemical-class-alias | NBOH |  | N-(2-Hydroxybenzyl)phenethylamine (x-NBOH) | human_review |
| NBOMe | chemical-class-alias | NBOMe |  | N-(2-Methoxybenzyl)phenethylamine (x-NBOMe) | human_review |
| NBOMes | index-name | NBOMes |  |  | human_review |
| NBx | chemical-class-alias | NBx |  | N-Benzylphenethylamine (x-NBx) | human_review |
| Near universal | frequency | تقریباً همگانی | تقریباً عمومی |  | human_review |
| Negative | enum:evidence-level | ردکننده | منفی |  | human_review |
| Neoclerodane diterpenoid | chemical-class-alias | دی‌ترپنوئید نئوکلرودان |  | Furanolactone | human_review |
| Neurological | effect-subcategory | نورولوژیک | عصبی |  | human_review |
| Neurological Effects | effect-category | اثرات نورولوژیک | اثرات عصبی |  | human_review |
| Nicotinic alkaloid | chemical-class-alias | آلکالوئید نیکوتینی |  | Pyridine alkaloid | human_review |
| Nitazene | chemical-class-alias | نیتازن |  | 2-Benzylbenzimidazole (nitazenes) | human_review |
| Nitazepipne | chemical-class | نیتازپیپن | Nitazepipne |  | human_review |
| Nitazepyne | chemical-class | نیتازپین | Nitazepyne |  | human_review |
| Nitrogen oxide | chemical-class-alias | اکسید نیتروژن |  | Non-metal nitride | human_review |
| Noble gas | chemical-class | گاز نجیب |  |  | human_review |
| No Evidence | enum:carcinogenicity-level | فاقد شواهد | بدون شواهد |  | human_review |
| None | enum:evidence-level | بدون شواهد | هیچ |  | human_review |
| Non-metal nitride | chemical-class | نیترید نافلزی |  | Nitrogen oxide | human_review |
| Nootropic | psychoactive-class | نوتروپیک | تقویت‌کننده شناختی |  | human_review |
| Not scheduled | enum:legal-status | خارج از فهرست مواد کنترل‌شده | فهرست‌نشده |  | human_review |
| Novel Cognitive States | effect-category | حالات شناختی بدیع | حالات شناختی غیرمعمول |  | human_review |
| Novel States | effect-subcategory | حالات بدیع | حالات غیرمعمول |  | human_review |
| Novelty enhancement | effect-name | تقویت حس تازگی | تقویت حس تازگی و شگفتی |  | human_review |
| Object activation | effect-name | جان گرفتن اشیا | تحرک خودبه‌خودی اشیا |  | human_review |
| Object alteration | effect-name | تغییر شکل اشیا | دگرگونی اشیا |  | human_review |
| Offset | enum:duration-stage | کاهش اثر |  |  | human_review |
| Olfactory | effect-subcategory | بویایی |  |  | human_review |
| Olfactory Effects | effect-subcategory | اثرات بویایی |  |  | human_review |
| Olfactory enhancement | effect-name | تقویت بویایی | تقویت حس بویایی |  | human_review |
| Olfactory hallucination | effect-name | توهم بویایی |  |  | human_review |
| Olfactory suppression | effect-name | سرکوب بویایی | کاهش حس بویایی |  | human_review |
| Onset | enum:duration-stage | آغاز اثر |  |  | human_review |
| Open-eye | replication | با چشمان باز |  |  | human_review |
| Opioid | psychoactive-class | اپیوئید | مواد افیونی |  | human_review |
| Optical and perceptual art | replication | هنر دیداری و ادراکی | آپ‌آرت و هنر ادراکی |  | human_review |
| Optical sliding | effect-name | لغزش دید | لغزش میدان بینایی |  | human_review |
| Oral | route | خوراکی |  |  | human_review |
| Orgasm suppression | effect-name | سرکوب ارگاسم | مهار ارگاسم; آنورگاسمی |  | human_review |
| Other | replication | سایر |  |  | human_review |
| Other antidepressants | index-name | سایر ضدافسردگی‌ها |  |  | human_review |
| Other deliriants | index-name | سایر هذیان‌آورها |  |  | human_review |
| Other dissociatives | index-name | سایر گسست‌آورها |  |  | human_review |
| Other entactogens | index-name | سایر انتاکتوژن‌ها |  |  | human_review |
| Other GABAergics | index-name | سایر ترکیبات GABA‌ارژیک | سایر ترکیبات گاباارژیک |  | human_review |
| Other opioids | index-name | سایر اپیوئیدها |  |  | human_review |
| Other stimulants | index-name | سایر محرک‌ها |  |  | human_review |
| Overview | section-heading | نمای کلی |  |  | human_review |
| Oxazolinone | chemical-class-alias | اکسازولینون |  | 2-Amino-5-aryloxazoline (aminorexes) | human_review |
| Pain relief | effect-name | تسکین درد | کاهش درد; بی‌دردی |  | human_review |
| Panic attack | effect-name | حمله پانیک | حمله هراس |  | human_review |
| Paranoia | effect-name | پارانویا | بدگمانی مفرط; سوءظن هذیانی |  | human_review |
| Peak | enum:duration-stage | اوج اثر | اوج |  | human_review |
| Perception | effect-subcategory | ادراک |  |  | human_review |
| Perception of bodily heaviness | effect-name | ادراک سنگینی بدن | احساس سنگینی بدن |  | human_review |
| Perception of bodily lightness | effect-name | ادراک سبکی بدن | احساس سبکی بدن |  | human_review |
| Perception of eternalism | effect-name | ادراک جاودانه‌گرایی | ادراک ابدیت; احساس وجود هم‌زمان گذشته، حال و آینده |  | human_review |
| Perception of interdependent opposites | effect-name | ادراک اضداد وابسته‌به‌هم | ادراک وحدت اضداد; ادراک وابستگی متقابل اضداد |  | human_review |
| Perception of predeterminism | effect-name | ادراک تقدیرگرایی | ادراک ازپیش‌تعیین‌شدگی; احساس جبرگرایی |  | human_review |
| Perception of self-design | effect-name | ادراک خودطراحی واقعیت | ادراک خودطراحی; احساس خالق‌بودن نسبت به واقعیت |  | human_review |
| Peripheral information misinterpretation | effect-name | تفسیر نادرست اطلاعات پیرامونی | برداشت نادرست دید پیرامونی |  | human_review |
| Personal bias suppression | effect-name | سرکوب سوگیری‌های شخصی | کاهش سوگیری شخصی; تضعیف پیش‌داوری‌های شخصی |  | human_review |
| Personal Commentary | section-heading | یادداشت شخصی نویسنده | توضیحات شخصی |  | human_review |
| Personality regression | effect-name | واپس‌روی شخصیت | رگرسیون شخصیتی |  | human_review |
| Personal meaning enhancement | effect-name | تقویت معناداری شخصی | تقویت معنای شخصی; افزایش برجستگی معنایی |  | human_review |
| Perspective distortion | effect-name | تحریف پرسپکتیو | تحریف ژرفانمایی |  | human_review |
| Perspective hallucination | effect-name | توهم زاویه دید | توهم پرسپکتیو |  | human_review |
| Pharmacology | section-heading | فارماکولوژی | داروشناسی |  | human_review |
| Phenethylamine | chemical-class | فنتیل‌آمین |  | Alkaloid (phenethylamine); Phenethylamine (substituted); Substituted phenethylamine; β-keto phenethylamine | human_review |
| Phenethylamine (N-benzylated) | chemical-class-alias | فنتیل‌آمین (N-بنزیله‌شده) |  | N-Benzylphenethylamine (x-NBx) | human_review |
| Phenethylamine (substituted) | chemical-class-alias | فنتیل‌آمین (استخلاف‌شده) |  | Phenethylamine | human_review |
| Phenidate | chemical-class | فنیدات |  | Pipradrol homologue | human_review |
| Phenylalkylpyrrolidine | chemical-class-alias | فنیل‌آلکیل‌پیرولیدین |  | α-Pyrrolidinophenone (pyrrolidinophenones) | human_review |
| Phenylmorpholine | chemical-class-alias | فنیل‌مورفولین |  | 2-Phenylmorpholine (phenylmorpholines) | human_review |
| Phenylmorpholine (substituted) | chemical-class-alias | فنیل‌مورفولین (استخلاف‌شده) |  | 2-Phenylmorpholine (phenylmorpholines) | human_review |
| Phenylpiperazine | chemical-class-alias | فنیل‌پیپرازین |  | Benzylpiperazine (piperazines) | human_review |
| Phenylpropylamine | chemical-class | فنیل‌پروپیل‌آمین |  | Phenylpropylaminopentane | human_review |
| Phenylpropylaminopentane | chemical-class-alias | فنیل‌پروپیل‌آمینوپنتان |  | Phenylpropylamine | human_review |
| Phenyltropane | chemical-class-alias | فنیل‌تروپان |  | Tropane | human_review |
| Photophobia | effect-name | نورهراسی | حساسیت به نور; فتوفوبیا |  | human_review |
| Physical | index-name | جسمی | بدنی |  | human_review |
| Physical Alterations | effect-category | تغییرات جسمی |  |  | human_review |
| Physical Amplifications | effect-category | تشدیدهای جسمی |  |  | human_review |
| Physical autonomy | effect-name | خودمختاری جسمی | خودگردانی جسمی; حرکت خودکار بدن |  | human_review |
| Physical disconnection | effect-name | قطع ارتباط جسمی |  |  | human_review |
| Physical Effects | effect-category | اثرات جسمی |  |  | human_review |
| Physical euphoria | effect-name | سرخوشی جسمی |  |  | human_review |
| Physical fatigue | effect-name | خستگی جسمی | خستگی بدنی |  | human_review |
| Physical Suppressions | effect-category | سرکوب‌های جسمی |  |  | human_review |
| Piperazine | chemical-class-alias | پیپرازین |  | Benzylpiperazine (piperazines) | human_review |
| Piperidine | chemical-class | پیپریدین |  |  | human_review |
| Pipradrol homologue | chemical-class-alias | همولوگ پیپرادرول |  | Phenidate | human_review |
| Plateau | register | پایداری اثر | مرحله فلات |  | human_review |
| Positive | enum:evidence-level | تأییدکننده | مثبت |  | human_review |
| Possible | enum:carcinogenicity-level | ممکن | احتمالی |  | human_review |
| Prescription only | enum:legal-status | فقط با نسخه پزشک |  |  | human_review |
| Probable | enum:carcinogenicity-level | محتمل | به‌احتمال زیاد |  | human_review |
| psychedelic | register | روان‌گردان | سایکدلیک |  | human_review |
| Psychedelics | replication | روان‌گردان‌ها | سایکدلیک‌ها |  | human_review |
| Psychological States | effect-category | حالات روان‌شناختی |  |  | human_review |
| PsychonautWiki | site-name | PsychonautWiki |  |  | human_review |
| Psychosis | effect-name | روان‌پریشی | سایکوز |  | human_review |
| Pupil constriction | effect-name | تنگی مردمک | میوز; کوچک‌شدن مردمک |  | human_review |
| Pupil dilation | effect-name | گشادی مردمک | میدریازیس; بزرگ‌شدن مردمک |  | human_review |
| Purine alkaloid | chemical-class-alias | آلکالوئید پورینی |  | Xanthine | human_review |
| Pyrazolopyrimidine | chemical-class | پیرازولوپیریمیدین |  |  | human_review |
| Pyridine alkaloid | chemical-class | آلکالوئید پیریدینی |  | Alkaloid (pyridine); Nicotinic alkaloid | human_review |
| Pyrrolidine | chemical-class | پیرولیدین |  | Pyrrolidine (substituted) | human_review |
| Pyrrolidine (substituted) | chemical-class-alias | پیرولیدین (استخلاف‌شده) |  | Pyrrolidine | human_review |
| Pyrrolidinophenone | chemical-class-alias | پیرولیدینوفنون |  | α-Pyrrolidinophenone (pyrrolidinophenones) | human_review |
| Quinazolinone | chemical-class | کینازولینون |  |  | human_review |
| Racetam | chemical-class-alias | راستام |  | 2-Pyrrolidinone (racetams) | human_review |
| Racetam and peptide-like | index-name | راستام‌ها و ترکیبات شبه‌پپتیدی | راستام و شبه‌پپتیدها |  | human_review |
| Rare | frequency | نادر |  |  | human_review |
| Reagent Testing | section-heading | آزمایش با معرف‌های شیمیایی | تست معرف |  | human_review |
| Rectal | route | مقعدی |  |  | human_review |
| Recursion | effect-name | تکرار بازگشتی | تودرتویی بازگشتی |  | human_review |
| References | section-heading | مراجع |  |  | human_review |
| Rejuvenation | effect-name | تجدید قوای ذهنی | احساس نوشدن ذهنی; شادابی ذهنی |  | human_review |
| Related Substances | section-heading | مواد مرتبط |  |  | human_review |
| Relaxation | effect-subcategory | آرامش | آرام‌سازی |  | human_review |
| Replicates | replication | بازسازی می‌کند |  |  | human_review |
| Replication | replication | بازسازی تجربه | بازآفرینی تجربه |  | human_review |
| Replications | replication | بازسازی‌های تجربه | بازآفرینی‌های تجربه |  | human_review |
| Replicator | replication | بازساز تجربه | سازنده بازسازی تجربه |  | human_review |
| Replicators | replication | بازسازان تجربه | سازندگان بازسازی تجربه |  | human_review |
| Respiratory | effect-subcategory | تنفسی |  |  | human_review |
| Respiratory depression | effect-name | سرکوب تنفسی | دپرسیون تنفسی |  | human_review |
| Restless legs | effect-name | بی‌قراری پاها | سندرم پای بی‌قرار |  | human_review |
| Restricted | enum:legal-status | دارای محدودیت | محدودشده |  | human_review |
| Robadope | reagent-name | روبادوپ | Robadope |  | human_review |
| Runny nose | effect-name | آبریزش بینی | رینوره |  | human_review |
| Scaline | chemical-class-alias | اسکالین |  | 3,5-Dimethoxyphenethylamine (scalines) | human_review |
| Scalines | index-name | اسکالین‌ها |  |  | human_review |
| Sceletium alkaloid | chemical-class-alias | آلکالوئید Sceletium |  | Mesembrine alkaloid | human_review |
| Scenarios and plots | effect-name | روایت‌ها و ماجراها | موقعیت‌ها و داستان‌پردازی‌ها |  | human_review |
| Scenery slicing | effect-name | برش‌خوردگی منظره | تکه‌تکه شدن منظره |  | human_review |
| Scott | reagent-name | اسکات |  |  | human_review |
| Sedation | effect-name | آرام‌بخشی | تسکین; سداسیون |  | human_review |
| Sedative-hypnotics | psychoactive-class | آرام‌بخش‌ها و خواب‌آورها | سداتیو-هیپنوتیک‌ها |  | human_review |
| SEI | site-name | SEI |  |  | human_review |
| Seizure | effect-name | تشنج | حمله تشنجی |  | human_review |
| Seizure suppression | effect-name | سرکوب تشنج | مهار تشنج; پیشگیری از تشنج |  | human_review |
| Sensed presence | effect-name | احساس حضور دیگری | احساس حضور یک موجود |  | human_review |
| Sensory | index-name | حسی |  |  | human_review |
| Sensory overload | effect-name | اضافه‌بار حسی | فشار بیش‌ازحد حسی |  | human_review |
| Serotonin syndrome | effect-name | سندرم سروتونین |  |  | human_review |
| set and setting | register | ذهنیت و محیط | حالت ذهنی و محیط |  | human_review |
| Settings, sceneries, and landscapes | effect-name | محیط‌ها، مناظر و چشم‌اندازها |  |  | human_review |
| Shadow people | effect-name | افراد سایه‌ای | سایه‌انسان‌ها; موجودات سایه‌ای |  | human_review |
| Shakiness | effect-name | لرزش | لرزش بدن; ترمور |  | human_review |
| Simon | reagent-name | سایمون |  |  | human_review |
| Skin flushing | effect-name | برافروختگی پوست | قرمزی پوست; فلاشینگ پوست |  | human_review |
| Sleep | effect-subcategory | خواب |  |  | human_review |
| Sleepiness | effect-name | خواب‌آلودگی |  |  | human_review |
| Smell & Taste | effect-subcategory | بویایی و چشایی |  |  | human_review |
| Smell & Taste Effects | effect-category | اثرات بویایی و چشایی |  |  | human_review |
| Smoked | route | تدخینی | دودی |  | human_review |
| Social | effect-subcategory | اجتماعی |  |  | human_review |
| Sources | section-heading | منابع | منابع اطلاعاتی |  | human_review |
| Spatial disorientation | effect-name | اختلال جهت‌یابی فضایی | سرگشتگی فضایی |  | human_review |
| Spirituality enhancement | effect-name | تقویت معنویت | تقویت حس معنویت |  | human_review |
| Spontaneous physical movements | effect-name | حرکات جسمی خودبه‌خودی | حرکات بدنی خودبه‌خودی |  | human_review |
| Spontaneous tactile sensations | effect-name | حس‌های لامسه خودبه‌خودی | احساس‌های لامسه خودبه‌خودی |  | human_review |
| Stamina enhancement | effect-name | تقویت استقامت بدنی | افزایش استقامت |  | human_review |
| stimulant | register | محرک |  |  | human_review |
| Stimulation | effect-name | تحریک انرژی | تحریک بدنی; برانگیختگی جسمی |  | human_review |
| Stomach bloating | effect-name | نفخ معده | نفخ شکم; اتساع معده |  | human_review |
| Stomach cramp | effect-name | گرفتگی معده | اسپاسم معده |  | human_review |
| Strong | enum:dose-tier | قوی | زیاد |  | human_review |
| Style Variations | section-heading | تنوع سبک‌های هنری | گونه‌های سبکی |  | human_review |
| Subcutaneous | route | تزریق زیرجلدی | زیرجلدی |  | human_review |
| Subjective Effect Index | site-name | نمایه اثرات ذهنی |  |  | human_review |
| Subjective Effects | section-heading | اثرات ذهنی |  |  | human_review |
| Sublingual | route | زیرزبانی |  |  | human_review |
| Substituted amine | chemical-class-alias | آمین استخلاف‌شده |  | Amine | human_review |
| Substituted aminorex | chemical-class-alias | آمینورکس استخلاف‌شده |  | 2-Amino-5-aryloxazoline (aminorexes) | human_review |
| Substituted amphetamine | chemical-class-alias | آمفتامین استخلاف‌شده |  | α-Methylphenethylamine (amphetamines) | human_review |
| Substituted cathinone | chemical-class-alias | کاتینون استخلاف‌شده |  | β-Ketoamphetamine (cathinones) | human_review |
| Substituted phenethylamine | chemical-class-alias | فنتیل‌آمین استخلاف‌شده |  | Phenethylamine | human_review |
| Suggestibility suppression | effect-name | سرکوب تلقین‌پذیری | کاهش تلقین‌پذیری |  | human_review |
| Suicidal ideation | effect-name | افکار خودکشی | ایده‌پردازی خودکشی |  | human_review |
| Summary | section-heading | خلاصه |  |  | human_review |
| Supplements and oneirogens | index-name | مکمل‌ها و رؤیازاها | مکمل‌ها و اونیروژن‌ها |  | human_review |
| Suppressions | effect-subcategory | سرکوب‌ها |  |  | human_review |
| Symmetrical texture repetition | effect-name | تکرار متقارن بافت‌ها |  |  | human_review |
| Synaesthesia | effect-name | حس‌آمیزی | سینستزی |  | human_review |
| Synthetic | index-name | صنعتی | مصنوعی; صناعی |  | human_review |
| Tactile | effect-subcategory | لامسه |  |  | human_review |
| Tactile distortion | effect-name | تحریف لامسه |  |  | human_review |
| Tactile Effects | effect-category | اثرات لامسه |  |  | human_review |
| Tactile enhancement | effect-name | تقویت لامسه |  |  | human_review |
| Tactile hallucination | effect-name | توهم لامسه |  |  | human_review |
| Tactile suppression | effect-name | سرکوب لامسه | کاهش حس لامسه |  | human_review |
| Teeth chattering | effect-name | به‌هم‌خوردن دندان‌ها | لرزش فک و دندان‌ها |  | human_review |
| Teeth grinding | effect-name | دندان‌قروچه | براکسیسم |  | human_review |
| Temperature | effect-subcategory | دمای بدن | دما |  | human_review |
| Temperature regulation suppression | effect-name | سرکوب تنظیم دمای بدن | اختلال در تنظیم دمای بدن |  | human_review |
| Temporary erectile dysfunction | effect-name | اختلال نعوظ موقت |  |  | human_review |
| Tertiary alcohol | chemical-class-alias | الکل نوع سوم |  | Alcohol | human_review |
| Texture liquidation | effect-name | محوشدگی بافت‌ها | ساده‌شدگی بافت‌ها |  | human_review |
| Thienodiazepine | chemical-class | تیئنودیازپین |  |  | human_review |
| Thienotriazolodiazepine | chemical-class | تیئنوتریازولودیازپین |  |  | human_review |
| Thiobarbituric acid derivative | chemical-class-alias | مشتق تیوباربیتوریک اسید |  | Barbiturate | human_review |
| Thiophene | chemical-class-alias | تیوفن |  | Thiopropamine | human_review |
| Thiopropamine | chemical-class | تیوپروپامین |  | Thiophene | human_review |
| Thought acceleration | effect-name | شتاب افکار | تندشدن افکار; تسریع تفکر |  | human_review |
| Thought connectivity | effect-name | پیوندپذیری افکار | تداعی سیال افکار; اتصال‌پذیری افکار |  | human_review |
| Thought deceleration | effect-name | کندی افکار | کندشدن افکار; کاهش سرعت تفکر |  | human_review |
| Thought disorganization | effect-name | آشفتگی افکار | بی‌نظمی افکار |  | human_review |
| Thought loops | effect-name | چرخه‌های فکری | چرخه‌های فکری تکراری |  | human_review |
| Thought organization | effect-name | سازمان‌یافتگی افکار | نظم‌یافتگی تفکر |  | human_review |
| Threshold | enum:dose-tier | دوز آستانه |  |  | human_review |
| Time distortion | effect-name | تحریف زمان |  |  | human_review |
| Tinnitus | effect-name | وزوز گوش | تینیتوس |  | human_review |
| tolerance | register | تحمل دارویی | تحمل |  | human_review |
| Total | enum:duration-stage | مدت کل |  |  | human_review |
| Tracers | effect-name | دنباله‌های بینایی | ردهای بینایی |  | human_review |
| Traditional cultural art | replication | هنر فرهنگی سنتی |  |  | human_review |
| Traditional psychedelic artists | replication | هنرمندان سنتی هنر روان‌گردان | هنرمندان سبک سنتی روان‌گردان |  | human_review |
| Transdermal | route | تراپوستی | پوستی; ترانس‌درمال |  | human_review |
| Transformations | effect-name | دگردیسی‌ها | دگرشکلی‌های بینایی; تبدیل اشیا |  | human_review |
| Transpersonal | effect-subcategory | فراشخصی |  |  | human_review |
| Transpersonal Effects | effect-category | حالات فراشخصی |  |  | human_review |
| Transpersonal States | effect-category | حالات فراشخصی |  |  | human_review |
| Triazolobenzodiazepine | chemical-class | تریازولوبنزودیازپین |  | Benzodiazepine (triazolobenzodiazepine); Benzodiazepine (Triazolobenzodiazepine) | human_review |
| trip report | register | گزارش تجربه |  |  | human_review |
| Trip Reports | section-heading | گزارش‌های تجربه |  |  | human_review |
| TripSit | site-name | TripSit |  |  | human_review |
| Tropane | chemical-class | تروپان |  | Alkaloid (tropane); Phenyltropane | human_review |
| Tryptamine | chemical-class | تریپتامین |  | Brominated indole alkaloid; Tryptamine (derivative); Tryptamine (plant-derived) | human_review |
| Tryptamine (derivative) | chemical-class-alias | تریپتامین (مشتق) |  | Tryptamine | human_review |
| Tryptamine (plant-derived) | chemical-class-alias | تریپتامین (با منشأ گیاهی) |  | Tryptamine | human_review |
| U-compound | chemical-class-alias | ترکیب U |  | Benzeneacetamide (U-compounds) | human_review |
| Unattributed | replication | بدون ذکر نام | بی‌نام |  | human_review |
| Unclassified content | replication | محتوای دسته‌بندی‌نشده |  |  | human_review |
| Uncomfortable | effect-subcategory | ناخوشایند |  |  | human_review |
| Uncomfortable Bodily Effects | effect-category | اثرات بدنی ناخوشایند |  |  | human_review |
| Uncomfortable Physical Effects | effect-category | اثرات جسمی ناخوشایند |  |  | human_review |
| Uncommon | frequency | غیررایج | کم‌وقوع |  | human_review |
| Unity and interconnectedness | effect-name | وحدت و به‌هم‌پیوستگی | احساس یگانگی و پیوستگی |  | human_review |
| Unknown | enum:carcinogenicity-level | نامشخص |  |  | human_review |
| Unsafe | enum:interaction-tier | ناایمن | غیرایمن |  | human_review |
| Unspeakable horrors | effect-name | وحشت‌های توصیف‌ناپذیر | هراس‌های بیان‌ناپذیر |  | human_review |
| Vaporized | route | تبخیری | بخاردهی |  | human_review |
| Vasoconstriction | effect-name | تنگی عروق | انقباض عروق |  | human_review |
| Vasodilation | effect-name | گشادی عروق | اتساع عروق |  | human_review |
| Verified replicator | replication | بازساز احرازهویت‌شده تجربه | سازنده احرازهویت‌شده بازسازی تجربه |  | human_review |
| Vibrating vision | effect-name | لرزش دید | نیستاگموس; لرزش بینایی |  | human_review |
| Videos | replication | ویدیوها |  |  | human_review |
| Viewing mode | replication | حالت مشاهده | شرایط دیداری |  | human_review |
| Visionary psychedelic art | replication | هنر روان‌گردان شهودی | هنر روان‌گردان مکاشفه‌ای |  | human_review |
| Visual | effect-subcategory | بینایی |  |  | human_review |
| Visual acuity enhancement | effect-name | تقویت وضوح بینایی | تقویت حدت بینایی |  | human_review |
| Visual acuity suppression | effect-name | سرکوب وضوح بینایی | تاری دید; کاهش حدت بینایی |  | human_review |
| Visual agnosia | effect-name | آگنوزی بینایی | ادراک‌پریشی بینایی |  | human_review |
| Visual Amplifications | effect-category | تشدیدهای بینایی |  |  | human_review |
| Visual auras | effect-name | هاله‌های بینایی |  |  | human_review |
| Visual disconnection | effect-name | قطع ارتباط بینایی |  |  | human_review |
| Visual Distortions | effect-category | تحریف‌های بینایی |  |  | human_review |
| Visual Effects | effect-category | اثرات بینایی |  |  | human_review |
| Visual exposure to inner mechanics of consciousness | effect-name | نمایش بینایی سازوکار درونی آگاهی |  |  | human_review |
| Visual exposure to semantic concept network | effect-name | نمایش بینایی شبکه مفاهیم معنایی |  |  | human_review |
| Visual flipping | effect-name | وارونگی بینایی | وارونه شدن تصویر |  | human_review |
| Visual hallucination | register | توهم بینایی |  |  | human_review |
| Visual haze | effect-name | مه‌آلودگی بینایی | غبارآلودگی دید |  | human_review |
| Visual processing acceleration | effect-name | تسریع پردازش بینایی |  |  | human_review |
| Visual stretching | effect-name | کشیدگی بینایی | کشیده شدن تصویر |  | human_review |
| Visual strobing | effect-name | چشمک‌زنی استروبوسکوپی | چشمک‌زنی سریع بینایی |  | human_review |
| Visual Suppressions | effect-category | سرکوب‌های بینایی |  |  | human_review |
| Visual twisting | effect-name | پیچش بینایی | پیچش مارپیچی تصویر |  | human_review |
| Wakefulness | effect-name | بیداری | هوشیاری و بیداری |  | human_review |
| Watery eyes | effect-name | آبریزش چشم | اشک‌ریزش |  | human_review |
| withdrawal | register | علائم ترک | سندرم ترک |  | human_review |
| Xanthine | chemical-class | گزانتین |  | Purine alkaloid | human_review |
| Z-drugs | index-name | داروهای گروه Z |  |  | human_review |
| α-Methylphenethylamine (amphetamines) | chemical-class | α-متیل‌فنتیل‌آمین (آمفتامین‌ها) |  | Amphetamine; Amphetamine (substituted); Substituted amphetamine | human_review |
| α-Pyrrolidinophenone (pyrrolidinophenones) | chemical-class | α-پیرولیدینوفنون (پیرولیدینوفنون‌ها) |  | Phenylalkylpyrrolidine; Pyrrolidinophenone | human_review |
| β-Carboline | chemical-class | β-کاربولین |  | Beta-carboline; Harmala alkaloid; β-carboline; β-Carboline | human_review |
| β-Ketoamphetamine (cathinones) | chemical-class | β-کتوآمفتامین (کاتینون‌ها) |  | Cathinone; Cathinone (substituted); Substituted cathinone | human_review |
| β-keto phenethylamine | chemical-class-alias | β-کتوفنتیل‌آمین |  | Phenethylamine | human_review |
| γ-Aminobutyric acid analogue (gabapentinoids) | chemical-class | آنالوگ γ-آمینوبوتیریک اسید (گاباپنتینوئیدها) |  | GABA analogue; GABA analogue (gabapentinoid); GABA analogue (prodrug); Gabapentinoid | human_review |
