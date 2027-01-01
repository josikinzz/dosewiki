import assert from "node:assert/strict";
import test from "node:test";

import { repairDates } from "./dates.mjs";
import { retryNoteFor } from "./engine.mjs";
import { buildBatchPrompt, resolveLocale } from "./locales.mjs";
import { termMatcher, findTerm } from "./term-match.mjs";
import { carriesRendering, glossaryMatcher } from "./glossary-use.mjs";
import {
  DEFECT_CODES,
  compareHtmlMarkup,
  compareNumbers,
  extractNumbers,
  isBlocking,
  validateSegment,
} from "./validate.mjs";

const zh = resolveLocale("zh-Hans");

function defectsFor(source, target, locale = zh) {
  return validateSegment({ source, target, locale }).defects;
}

test("a changed dose is a blocking number mismatch", () => {
  const defects = defectsFor("A strong dose is 20 mg taken orally.", "强剂量为 200 mg 口服。");

  assert.ok(defects.includes(DEFECT_CODES.NUMBER_MISMATCH));
  assert.equal(isBlocking(defects), true);
});

test("a faithful translation of a dose passes every gate", () => {
  assert.deepEqual(defectsFor("A strong dose is 20-30 mg taken orally.", "强剂量为 20-30 mg 口服。"), []);
});

test("a number the source does not have blocks the translation", () => {
  const defects = defectsFor("A strong dose is 20 mg taken orally.", "强剂量为 20 mg 口服，每日 3 次。");

  assert.ok(defects.includes(DEFECT_CODES.NUMBER_ADDED));
  assert.equal(isBlocking(defects), true);
  assert.deepEqual(defectsFor("Controlled from 1 October 2015.", "自 2015 年 10 月 1 日起列管。"), []);
  assert.deepEqual(defectsFor("Controlled since October 1st, 2015.", "自 2015 年 10 月 1 日起列管。"), []);
  assert.ok(!defectsFor("2-Benzylpiperidine is a stimulant.", "2-苄基哌啶是一种兴奋剂。").includes(DEFECT_CODES.NUMBER_ADDED));
  assert.ok(defectsFor("2-Benzylpiperidine is a stimulant.", "2-苄基哌啶是一种兴奋剂，剂量为 3 mg。").includes(DEFECT_CODES.NUMBER_ADDED));
});

test("statutory Roman numerals allow one matching digit per reference", () => {
  for (const label of ["Schedule", "Annexe", "Annex", "Class", "Part", "Article", "Section", "Table", "List", "Category", "Group"]) {
    assert.ok(!ruDefects(`${label} I`, "Раздел 1").includes(DEFECT_CODES.NUMBER_ADDED), label);
  }
  assert.deepEqual(ruDefects("Annexe III and Annexe IV", "Приложение 3 и приложение 4"), []);
  assert.deepEqual(defectsFor("Schedule II and Schedule V", "附表2和附表5"), []);
  assert.ok(ruDefects("I agree.", "Я согласен 1.").includes(DEFECT_CODES.NUMBER_ADDED));
});

test("English cardinals and ordinals can be rendered as digits", () => {
  assert.deepEqual(defectsFor("Third Schedule", "جدول 3", resolveLocale("fa")), []);
  for (const words of [
    "one two three four five six seven eight nine ten eleven twelve",
    "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth",
  ]) {
    assert.ok(!defectsFor(words, "编号 1 2 3 4 5 6 7 8 9 10 11 12").includes(DEFECT_CODES.NUMBER_ADDED));
  }
});

test("Japanese legal citations preserve positional digits and unit-based numerals", () => {
  const source = "第二条第十五項、平成十九年厚生労働省令第十四号、第一条第百八十二号";
  const target = "Статья 2, пункт 15, приказ Министерства здравоохранения № 14 за 19 год Хэйсэй, статья 1, № 182";
  assert.ok(!ruDefects(source, target).includes(DEFECT_CODES.NUMBER_ADDED));
  assert.ok(!defectsFor("二〇二四年、一万二千零三号", "2024年，第12003号").includes(DEFECT_CODES.NUMBER_ADDED));
});

test("chemical locants survive comma localization and splitting", () => {
  for (const locants of ["1,4", "2,5", "3,4,5", "1,2,4", "2,2,3,3"]) {
    for (const separator of [",", "،"]) {
      const result = compareNumbers(`${locants}-benzodiazepines`, `${locants.replaceAll(",", separator)}-بنزودیازپین‌ها`);
      assert.deepEqual(result.dropped, []);
      assert.deepEqual(result.added, []);
    }
  }
  assert.ok(!defectsFor("1,4-benzodiazepines", "1、4-苯二氮䓬类").includes(DEFECT_CODES.NUMBER_ADDED));
});

test("source numeral allowances do not cover extra or changed quantities", () => {
  for (const [source, target] of [
    ["Schedule I", "Приложение 1, 50 мг"],
    ["Third Schedule", "Приложение 3, 100"],
    ["第二条", "Статья 2, 2 мг"],
    ["1,4-benzodiazepines", "1,4-бензодиазепины, 50 мг"],
    ["One dose", "1 доза по 1 мг"],
  ]) assert.ok(ruDefects(source, target).includes(DEFECT_CODES.NUMBER_ADDED), target);
  const defects = ruDefects("Schedule II, 20 mg", "Приложение 2, 200 мг");
  assert.ok(defects.includes(DEFECT_CODES.NUMBER_MISMATCH));
  assert.ok(defects.includes(DEFECT_CODES.NUMBER_ADDED));
});

test("swapped doses with the same unit block the translation", () => {
  for (const [source, target] of [
    ["Light doses are 5 mg, strong doses are 15 mg.", "轻剂量为 15 mg，强剂量为 5 mg。"],
    ["Light doses are 5 mg, strong doses are 15 mg.", "轻剂量为15毫克，强剂量为5毫克。"],
    ["A common dose is 10-20 mg.", "常见剂量为 20-10 mg。"],
    ["Threshold 1 µg, light 5-10 µg, strong 25-50 µg.", "阈值 1 微克，轻度 5-25 微克，强 10-50 微克。"],
    ["Onset takes 20 to 40 minutes.", "起效需要 40 到 20 分钟。"],
  ]) {
    const defects = defectsFor(source, target);
    assert.ok(defects.includes(DEFECT_CODES.NUMBER_ORDER), target);
    assert.equal(isBlocking(defects), true, target);
  }
  assert.ok(ruDefects("Light doses are 5 mg, strong doses are 15 mg.", "Лёгкая доза составляет 15 мг, сильная доза составляет 5 мг.").includes(DEFECT_CODES.NUMBER_ORDER));
});

test("dose prose that keeps each number with its unit passes the order check", () => {
  for (const [source, target] of [
    ["A common oral dose is 100 to 150 mg, and effects last 6 to 8 hours.", "常见口服剂量为 100 至 150 毫克，效果持续 6 至 8 小时。"],
    ["Effects last 6 to 8 hours after a 100 mg dose.", "服用 100 毫克后，效果持续 6 至 8 小时。"],
    ["Peak effects arrive after 30 minutes and last 2 to 3 hours.", "效果持续 2 至 3 小时，30 分钟后达到高峰。"],
    ["Light doses are 5 mg, strong doses are 15 mg.", "轻剂量为 5 mg，强剂量为 15 mg。"],
  ]) assert.ok(!defectsFor(source, target).includes(DEFECT_CODES.NUMBER_ORDER), target);
});

test("a scale word does not excuse a wrong quantity", () => {
  assert.deepEqual(compareNumbers("revenue of $3 billion", "收入为20亿美元").dropped, ["3"]);
});

test("chemical labels do not exempt a changed or dropped dose", () => {
  for (const target of ["异噁唑的剂量为200 mg。", "异噁唑的剂量。"])
    assert.ok(defectsFor("The isoxazole dose is 20 mg.", target).includes(DEFECT_CODES.NUMBER_MISMATCH));
});

test("receptor names do not count as measurements", () => {
  assert.deepEqual(extractNumbers("Binding at 5-HT2A and 5-HT2C receptors"), []);
  assert.deepEqual(extractNumbers("Doses of 330-650 mg"), ["330", "650"]);
});

const glossaryMisses = (source, target, glossary, glossaryUses) =>
  validateSegment({ source, target, locale: zh, glossary, glossaryUses }).details.glossaryMisses ?? [];

test("an accepted glossary variant satisfies the glossary check", () => {
  const glossary = { tolerance: "耐受性" };
  assert.deepEqual(glossaryMisses("Tolerance builds quickly.", "很快产生耐受。", glossary), ["tolerance"]);
  assert.deepEqual(glossaryMisses("Tolerance builds quickly.", "很快产生耐受。", glossary, { tolerance: { variants: ["耐受"] } }), []);
});

test("a label-only rendering is required only where the source is exactly the term", () => {
  const glossary = { negative: "阴性" };
  const uses = { negative: { labelOnly: true } };
  assert.deepEqual(glossaryMisses("Negative effects are rare.", "负面效应很少见。", glossary, uses), []);
  assert.deepEqual(glossaryMisses("Negative", "负面", glossary, uses), ["negative"]);
});

test("a prompt built without glossary details is unchanged", () => {
  const units = [
    { id: "s0", source: "Tolerance builds quickly.", contextClass: "prose" },
    { id: "s1", source: "No match here.", contextClass: "prose" },
  ];
  const prompt = buildBatchPrompt(zh, units, { glossary: { tolerance: "耐受性", dose: "剂量" }, glosses: { tolerance: "reduced response" } });
  assert.equal(prompt, [
    "Translate each value into Simplified Chinese (mainland).",
    "",
    "Input JSON:",
    '{\n "s0": "Tolerance builds quickly.",\n "s1": "No match here."\n}',
    "",
    "Return ONLY a JSON object with the same keys and translated values. No preamble, no notes, no markdown fences.",
    "",
    "Use these fixed equivalents, each only in the segment it is listed under:",
    "[s0]\ntolerance -> 耐受性  (reduced response)",
  ].join("\n"));
});

const ru = resolveLocale("ru");

test("a scrambled or impossible legality date is a blocking defect in zh-Hans and ru", () => {
  for (const [source, target, locale] of [
    ["The amendment entered into force on 8 September 2022.", "该修正案于 8 月 2022 日生效。", zh],
    ["Royal Decree of 6 September 2017", "《2017年6月6日王室法令》", zh],
    ["in force since 10 March 2026", "自 2026年10月 起生效", zh],
    ["listed since November 26, 2016", "自26年11月起受管制", zh],
    ["approved on 21 November 2003", "于 21 2003 日获批", zh],
    ["Decreto-Lei n.º 54/2013, de 17 de abril", "第 54/2013 号法令，17年4月17日发布", zh],
    ["in force from 1 October 2015", "вступил в силу 2015 октября 1", ru],
    ["Resolution of 2024-03-26", "2024 年 26 月 26 日的决议", zh],
  ]) {
    const defects = defectsFor(source, target, locale);
    assert.ok(defects.includes(DEFECT_CODES.DATE_MISMATCH), `${target} should be rejected`);
    assert.equal(isBlocking(defects), true);
  }
});

test("correct dates, durations and statute numbers pass the date check", () => {
  for (const [source, target, locale] of [
    ["The amendment entered into force on 8 September 2022.", "该修正案于 2022 年 9 月 8 日生效。", zh],
    ["Royal Decree of 6 September 2017", "《2017年9月6日王室法令》", zh],
    ["TİTCK's official 07.08.2024 red-prescription list", "TİTCK 官方 2024年8月7日红处方清单", zh],
    ["a fine of 1,000 to 20,000 day-fines", "处 1,000–20,000日司法罚金", zh],
    ["Effects last for 30 days and may persist for 18 months.", "效果持续 30 日，可能持续 18 个月。", zh],
    ["the list dated 27/12/2016", "附于 27/12/2016 日期的清单", zh],
    ["in force from 1 October 2015", "вступил в силу 1 октября 2015 года", ru],
    ["RCW 69.50.4013 prohibits possession.", "RCW 69.50.4013 запрещает хранение.", ru],
  ]) assert.ok(!defectsFor(source, target, locale).includes(DEFECT_CODES.DATE_MISMATCH), `${target} should pass`);
});

test("an unambiguous source date repairs the scrambled target date and nothing else", () => {
  assert.deepEqual(
    repairDates({ source: "The amendment entered into force on 8 September 2022.", target: "第 2022 号修正案于 8 月 2022 日生效。", locale: zh }).target,
    "第 2022 号修正案于 2022 年 9 月 8 日生效。",
  );
  assert.equal(repairDates({ source: "in force from 27 January 2026", target: "自 27 月 2026 起生效", locale: zh }).target, "自 2026 年 1 月 27 日 起生效");
  assert.equal(repairDates({ source: "in force from 1 October 2015", target: "вступил в силу 2015 октября 1 года", locale: ru }).target, "вступил в силу 1 октября 2015 года");
  const ambiguous = { source: "listed on 1 March 2015 and amended on 1 March 2016", target: "于 1 年 3 月列入", locale: zh };
  assert.equal(repairDates(ambiguous).target, ambiguous.target);
  const correct = { source: "on 8 September 2022", target: "于 2022 年 9 月 8 日", locale: zh };
  assert.equal(repairDates(correct).target, correct.target);
});

test("the retry note names a scrambled date", () => {
  assert.match(retryNoteFor([DEFECT_CODES.DATE_MISMATCH]), /date was scrambled/);
});

const ruDefects = (source, target, extra = {}) => validateSegment({ source, target, locale: ru, ...extra }).defects;

test("a Russian legality citation that keeps statute names and citation markers in Latin script is not untranslated", () => {
  const markers = "[cite:legislation-gov-uk-misuse-of-drugs-act-1971-schedule-2-part-i][cite:legislation-gov-uk-misuse-of-drugs-act-1971-schedule-2-part-i-294d20]";
  for (const [source, target] of [
    [`Misuse of Drugs Act 1971 Schedule 2 Part I ${markers}`, `Misuse of Drugs Act 1971, приложение 2, часть I ${markers}`],
    [`Misuse of Drugs Act 1971 Schedule 2 Part I ${markers}`, `Misuse of Drugs Act 1971 Schedule 2 Part I ${markers}`],
    [
      "Controlled Drugs and Substances Act, Schedule I, as amended by the Regulations Amending the Food and Drug Regulations [cite:laws-lois-justice-gc-ca-controlled-drugs-and-substances-act]",
      "Controlled Drugs and Substances Act, Schedule I, с изменениями, внесёнными Regulations Amending the Food and Drug Regulations [cite:laws-lois-justice-gc-ca-controlled-drugs-and-substances-act]",
    ],
  ]) assert.ok(!ruDefects(source, target).includes(DEFECT_CODES.UNTRANSLATED), target);
});

test("English prose copied into a Russian translation is still untranslated", () => {
  for (const source of [
    "Contraindicated in patients with cerebral hemorrhage. Caution advised when combining with pharmaceutical blood thinners such as Warfarin.[citation-needed]",
    "Prohibited under the Suchtmittelgesetz since June 26, 2019.[cite:url-checkit-wien-methoxetamin-mxe] Possession, production, and sale are criminal offenses.",
    "Controlled Drugs and Substances Act, Schedule I, as amended by the Regulations Amending the Food and Drug Regulations [cite:laws-lois-justice-gc-ca-controlled-drugs-and-substances-act]",
  ]) {
    const defects = ruDefects(source, source);
    assert.ok(defects.includes(DEFECT_CODES.UNTRANSLATED), source);
    assert.equal(isBlocking(defects), true);
  }
});

test("Russian translations stay strict about doses, units and dates", () => {
  assert.ok(ruDefects("A strong dose is 20-30 mg taken orally.", "Сильная доза составляет 20-300 mg перорально.").includes(DEFECT_CODES.NUMBER_MISMATCH));
  assert.ok(ruDefects("A strong dose is 20 mg taken orally.", "Сильная доза составляет 20 mg перорально, до 3 раз.").includes(DEFECT_CODES.NUMBER_ADDED));
  assert.ok(ruDefects("in force from 1 October 2015", "вступил в силу 2015 октября 1").includes(DEFECT_CODES.DATE_MISMATCH));
  assert.deepEqual(ruDefects("A strong dose is 20-30 mg taken orally.", "Сильная доза составляет 20-30 mg перорально."), []);
});

test("an inflected Russian form of an approved rendering satisfies the glossary check", () => {
  const misses = (source, target, glossary) => validateSegment({ source, target, locale: ru, glossary }).details.glossaryMisses ?? [];
  const glossary = { Tolerance: "Толерантность", Headache: "Головная боль", "Serotonin syndrome": "Серотониновый синдром" };
  assert.deepEqual(misses("Tolerance builds quickly.", "Толерантность развивается быстро.", glossary), []);
  assert.deepEqual(misses("Rapid development of tolerance.", "Быстрое развитие толерантности.", glossary), []);
  assert.deepEqual(misses("It can cause a headache.", "Может вызывать головную боль.", glossary), []);
  assert.deepEqual(misses("Risk of serotonin syndrome.", "Риск серотонинового синдрома.", glossary), []);
  assert.deepEqual(misses("It can cause a headache.", "Может вызывать мигрень.", glossary), ["Headache"]);
  assert.deepEqual(misses("Tolerance builds quickly.", "Привыкание развивается быстро.", glossary), ["Tolerance"]);
  assert.deepEqual(glossaryMisses("Tolerance builds quickly.", "很快产生耐受。", { tolerance: "耐受性" }), ["tolerance"]);
});

test("the Russian retry note asks for inflected glossary renderings", () => {
  assert.match(retryNoteFor([DEFECT_CODES.GLOSSARY_MISS], { inflects: true }), /inflected for case and number/);
  assert.match(retryNoteFor([DEFECT_CODES.GLOSSARY_MISS]), /exactly as provided/);
});

const COPIED_ENGLISH = [
  "Controlled under Schedule I of the Controlled Substances Act in the United States. [cite:dea-csa-schedules]",
  "Methiopropamine is prohibited in Thailand.",
  "Naloxone is considered non-habit-forming.",
  "Serotonin Syndrome Risk With MAOIs And SSRIs In Combination",
  "Listed in Lijst I of the Opiumwet (Opium Act) as of April 27, 2018.",
  "Similar to MDMA[cite:p2-f2b1fe3caff08c0b]",
  "Class A in the United Kingdom.",
  "Schedule I in the United States.",
  "Schedule 9 in Australia (Poisons Standard). [cite:tga-poisons-standard]",
  "Schedule III Controlled Substance in the United States.",
  "[b][int-link to=\"/effectsnausea\"]Nausea[/int-link][/b] [sup](common)[/sup]",
];

test("English copied unchanged into any non-Chinese locale is untranslated, whatever its script", () => {
  for (const code of ["ru", "ar", "hi", "ja", "ko", "es", "nl", "de"]) {
    const locale = resolveLocale(code);
    for (const source of COPIED_ENGLISH) {
      const defects = validateSegment({ source, target: source, locale }).defects;
      assert.ok(defects.includes(DEFECT_CODES.UNTRANSLATED), `${code}: ${source}`);
      assert.equal(isBlocking(defects), true);
    }
  }
});

test("an English Markdown link label copied unchanged is untranslated, while its target stays exempt", () => {
  const source = "[Possession and sale are prohibited under this law](/law)";
  for (const code of ["ru", "es"]) {
    const locale = resolveLocale(code);
    assert.ok(validateSegment({ source, target: source, locale }).defects.includes(DEFECT_CODES.UNTRANSLATED), code);
  }
  assert.ok(!ruDefects(source, "[Хранение и продажа запрещены этим законом](/law)").includes(DEFECT_CODES.UNTRANSLATED));
  assert.ok(!ruDefects("See [cite:dea-csa-schedules](https://www.dea.gov/drug-scheduling)", "См. [cite:dea-csa-schedules](https://www.dea.gov/drug-scheduling)").includes(DEFECT_CODES.UNTRANSLATED));
});

test("one added Cyrillic word does not exempt copied English prose", () => {
  const source = "This substance is prohibited under the law because possession and sale are criminal offenses.";
  assert.ok(ruDefects(source, `${source} Да.`).includes(DEFECT_CODES.UNTRANSLATED));
  assert.ok(!ruDefects(source, "Это вещество запрещено законом, поскольку хранение и продажа являются уголовными преступлениями.").includes(DEFECT_CODES.UNTRANSLATED));
});

test("a Russian output that only repeats the source's own Cyrillic words is untranslated", () => {
  const source = "Метаквалон is named in Ukraine's list of narcotic drugs, psychotropic substances and precursors.";
  assert.ok(ruDefects(source, source).includes(DEFECT_CODES.UNTRANSLATED));
  assert.ok(!ruDefects(source, "Метаквалон включён в украинский перечень наркотических средств, психотропных веществ и прекурсоров.").includes(DEFECT_CODES.UNTRANSLATED));
});

test("a statute title, citation, drug name or number that stays in Latin script is not untranslated", () => {
  for (const code of ["ru", "es"]) {
    const locale = resolveLocale(code);
    for (const source of [
      "Misuse of Drugs Act 1971, Schedule 2, Part I [cite:legislation-gov-uk-mda-1971-sch2]",
      "UN Convention on Psychotropic Substances 1971 (Schedule I)",
      "Class A (Misuse of Drugs Act)",
      "Opiumwet, lijst I [cite:wetten-overheid-nl-opiumwet-lijst-i]",
      "Schedule I",
      "LSD",
      "25 mg",
      "100 mcg (oral)",
    ]) assert.ok(!validateSegment({ source, target: source, locale }).defects.includes(DEFECT_CODES.UNTRANSLATED), `${code}: ${source}`);
  }
});

test("Russian legality and harm text translated into Cyrillic passes the untranslated gate", () => {
  for (const [source, target] of [
    ["Methiopropamine is prohibited in Thailand.", "Метиопропамин запрещён в Таиланде."],
    ["Naloxone is considered non-habit-forming.", "Налоксон не считается вызывающим привыкание."],
    ["Controlled under Schedule I of the Controlled Substances Act in the United States. [cite:dea-csa-schedules]", "В США контролируется по Schedule I Controlled Substances Act. [cite:dea-csa-schedules]"],
  ]) assert.ok(!ruDefects(source, target).includes(DEFECT_CODES.UNTRANSLATED), target);
});

test("a Russian inflection must keep the stem and Latin case of the approved rendering", () => {
  const holds = (text, rendering, foldCase = false) => carriesRendering(text, rendering, undefined, { locale: "ru", foldCase });
  assert.equal(holds("Солнце светит.", "соль", true), false);
  assert.equal(holds("Он стоял в дозоре.", "доза", true), false);
  assert.equal(holds("Не превышайте дозы.", "доза"), true);
  assert.equal(holds("Доза зависит от веса.", "доза"), true);
  assert.equal(holds("дОза", "доза"), false);
  assert.equal(holds("дОза", "доза", true), true);
  assert.equal(holds("агонист 5-HT2A-рецепторов", "5-HT2A-рецептор"), true);
  assert.equal(holds("агонист 5-ht2a-рецепторов", "5-HT2A-рецептор"), false);
  assert.equal(holds("Изменения восприятия", "восприятие"), true);
  assert.equal(holds("Изменения восприятию", "восприятие"), true);
  assert.equal(holds("Изменения восприятием", "восприятие"), true);
  assert.equal(holds("Изменения восприятии", "восприятие"), true);
});

test("UI HTML parity keeps the source tag structure and rejects injected markup", () => {
  const html = (source, target) => validateSegment({ source, target, locale: zh, html: true }).defects;

  assert.ok(!html("<b>Deliriants</b> are a class of hallucinogen.", "<b>谵妄剂</b>是一类致幻剂。").includes(DEFECT_CODES.MARKUP_LOSS));
  assert.ok(!html("Set `DATA_ADMIN_TOKEN_<INTENT>` first.", "先设置 `DATA_ADMIN_TOKEN_<INTENT>`。").includes(DEFECT_CODES.MARKUP_LOSS));
  for (const [source, target] of [
    ["Plain label", "<img src=x onerror=alert(1)>普通标签"],
    ["Plain label", "普通标签<img src=x onerror=alert(1)"],
    ["Plain label", "普通标签<!-- x -->"],
    ["<b>Bold</b> text", "<b onclick=\"steal()\">粗体</b>文本"],
    ["<b>Bold</b> text", "<b>粗体文本"],
    ["See <a href=\"/about\">about</a>.", "见<a href=\"javascript:alert(1)\">关于</a>。"],
    ["See <a href=\"/about\">about</a>.", "见<a href=\"/about\" target=\"_blank\">关于</a>。"],
  ]) {
    const defects = html(source, target);
    assert.ok(defects.includes(DEFECT_CODES.MARKUP_LOSS), `${target} should be rejected`);
    assert.equal(isBlocking(defects), true);
  }
  assert.equal(compareHtmlMarkup("<a href=\"javascript:x\">a</a>", "<a href=\"javascript:x\">a</a>").ok, false);
});

test("Persian prose rejects Arabic variants, suspect terms and repeated phrases", () => {
  const check = (text) => defectsFor("These are common effects.", text, resolveLocale("fa")).includes(DEFECT_CODES.ORTHOGRAPHY);
  for (const term of ["ي", "ك", "پسیلوسین", "پسیلوسایبین", "پسیلوسیبین", "پسودوافدرین", "مضعف", "مضعّف", "مهلّه", "دستگاه عصبی مرکزی دستگاه عصبی مرکزی"]) {
    assert.ok(check(term), term);
  }
  assert.equal(check("دستگاه عصبی مرکزی"), false);
  assert.equal(check("این یک نمونه است."), false);
});

test("Arabic allows Persian letters only in quoted text", () => {
  const check = (text) => defectsFor("These are common effects.", text, resolveLocale("ar")).includes(DEFECT_CODES.ORTHOGRAPHY);
  for (const letter of "پچژگیک") assert.ok(check("مثال " + letter), letter);
  assert.equal(check('هذه أمثلة «پچژ» و"گیک".'), false);
  assert.equal(check("هذه آثار شائعة."), false);
});

test("translated prose requires the locale script while identifiers may stay Latin", () => {
  for (const [code, text] of Object.entries({ hi: "ये आम प्रभाव हैं।", ru: "Это обычные эффекты.", ko: "일반적인 효과입니다.", ja: "一般的な作用です。" })) {
    const locale = resolveLocale(code);
    const missing = (source, target) => defectsFor(source, target, locale).includes(DEFECT_CODES.UNTRANSLATED);
    assert.ok(missing("These are common effects.", "Son efectos comunes."), code);
    assert.equal(missing("These are common effects.", text), false, code);
    assert.equal(missing("LSD", "LSD"), false, code);
  }
});

test("VCode nesting and visible link labels survive translation", () => {
  const tag = '[int-link to="/effects/decreased-libido"]';
  const source = `[b]${tag}Decreased libido[/int-link][/b]`;
  const check = (target) => validateSegment({ source, target, locale: resolveLocale("es"), markup: true }).defects;
  for (const target of [`[b][/int-link]texto${tag}[/b]`, `[b]${tag}texto[/b][/int-link]`, `[b]${tag} .,;[/int-link][/b]`]) {
    assert.ok(check(target).includes("MARKUP_LOSS"));
  }
  assert.deepEqual(check(`[b]${tag}Libido disminuida[/int-link][/b]`), []);
  assert.ok(check(source).includes("UNTRANSLATED"));
});

test("foreign script and split words block while receptor and drug affixes survive", () => {
  for (const [code, target] of [["de", "schön中"], ["ja", "例я"], ["hi", "लargely"], ["ar", "استpite"], ["fa", "مفedron"], ["ru", "дерeализация"], ["ko", "해arm"], ["nl", "ver\u00adkeerd"]]) {
    assert.ok(defectsFor("example", target, resolveLocale(code)).includes("SCRIPT_LEAK"), target);
  }
  for (const [code, target] of [["ko", "GABA성 MDMA는 5-HT2A는"], ["ar", "وLSD"], ["de", "5-HT2A-Rezeptor"], ["fr", "GABAergiques"], ["ru", "ГАМКергические"], ["es", "中 я"]]) {
    assert.ok(!defectsFor("中 я", target, resolveLocale(code)).includes("SCRIPT_LEAK"), target);
  }
});

test("social identifiers and substance codes retain their identity", () => {
  for (const [source, target] of [["r/replications", "r/再现作品"], ["u/test-1", "u/test"], ["@a.b", "@a"], ["LSD", "LDS"], ["DMT", "DMI"], ["DXM", "DWT"], ["1cP-LSD", "11cP-LSD"], ["HPPD", "HPPT"]]) {
    assert.ok(defectsFor(source, target).includes("TOKEN_CORRUPTION"), target);
  }
  assert.ok(!ruDefects("LSD", "ЛСД").includes("TOKEN_CORRUPTION"));
  assert.ok(isBlocking(["TOKEN_CORRUPTION"]));
});

test("clinical false friends depend on source meaning", () => {
  for (const [code, source, target, exception] of [
    ["de", "CNS depression", "depressive", "depression"],
    ["ar", "respiratory depression", "اكتئاب", "antidepressant"],
    ["cs", "depressants", "depresivní", "depression"],
    ["ru", "redosing", "передозировка", "overdose"],
    ["ja", "psilocin", "シロシビン", "psilocybin"],
    ["pl", "anterograde", "wsteczna", "retrograde"],
  ]) {
    const locale = resolveLocale(code);
    assert.ok(defectsFor(source, target, locale).includes("CLINICAL_MISMATCH"), target);
    assert.ok(!defectsFor(source + " and " + exception, target, locale).includes("CLINICAL_MISMATCH"));
  }
  assert.ok(isBlocking(["CLINICAL_MISMATCH"]));
});

test("spoken fractions retain dosage values and bullet hyphens are neutral", () => {
  for (const [source, target] of [["1/4", "четверть"], ["1/4", "四分之一"], ["1/2", "半分"], ["3/4", "0.75"], ["1/3", "third"], ["-10 mL\n-200 mg", "10 mL\n200 mg"]]) {
    const { dropped, added } = compareNumbers(source, target);
    assert.deepEqual([dropped, added], [[], []]);
  }
  assert.ok(compareNumbers("1/4 g", "0.5 g").dropped.length);
});

test("Latin prose and ordinal leaks exclude citations, names and titles", () => {
  for (const code of ["ar", "fa", "hi", "ja", "ko", "ru", "zh-Hans"]) {
    const locale = resolveLocale(code);
    assert.ok(defectsFor("example", "例 particular unlikely aspiration potency smoked exciting sedation", locale).includes("LEFTOVER_LATIN"));
    const source = 'Hofmann LSD [cite:smoked] https://example.org/1990s “21st Century”';
    const { defects } = validateSegment({ source, target: source, locale });
    assert.ok(!defects.includes("LEFTOVER_LATIN") && !defects.includes("TOKEN_CORRUPTION"));
    assert.ok(defectsFor("year", "1990s 21st", locale).includes("TOKEN_CORRUPTION"));
  }
});

test("glossary ignores identifiers and preserves visible offsets", () => {
  const find = glossaryMatcher({ replication: "再现作品" });
  const hidden = "r/replications u/replication @replication https://example.org/replication [cite:replication]";
  assert.deepEqual(find(hidden), []);
  assert.equal(termMatcher("replication").test(hidden), false);
  assert.deepEqual(find(hidden + " replication"), ["replication"]);
  assert.equal(findTerm(hidden + " replication", "replication").index, hidden.length + 1);
});

test("localized glossary forms respect case, endings and Arabic proclitics", () => {
  for (const [locale, target, text] of [["cs", "dávka", "dávkou"], ["pl", "dawka", "dawkami"], ["de", "starke", "Starken"], ["ar", "الجرعة", "وللجرعة"], ["es", "activo", "Activas"], ["fr", "active", "Actives"], ["pt", "ativo", "Ativas"], ["nl", "sterk", "Sterke"]]) {
    assert.ok(carriesRendering(text, target, undefined, { locale }), text);
  }
  assert.equal(carriesRendering("inactiva", "activo", undefined, { locale: "es" }), false);
  assert.equal(carriesRendering("lsd", "LSD", { matchCase: "exact" }, { locale: "de" }), false);
});

test("Korean particles attached to source Latin names do not trigger script leaks", () => {
  const ko = resolveLocale("ko");
  assert.deepEqual(
    validateSegment({ source: "25N-NBOMe and MoDem are listed in Group B.", target: "25N-NBOMe의 효과와 MoDem에서 Group B의 규정이 적용된다.", locale: ko }).defects,
    [],
  );
  assert.ok(
    validateSegment({ source: "Effects of zolpidem.", target: "졸피뎀의 한a글 효과와 xyz의 결과.", locale: ko }).defects.includes(DEFECT_CODES.SCRIPT_LEAK),
  );
});

test("glossary validation respects contextKind just like prompt injection", () => {
  const es = resolveLocale("es");
  const glossary = { Drug: "Sustancia", Media: "Medios" };
  const glossaryKinds = { Drug: "replication", Media: "replication" };
  assert.deepEqual(
    validateSegment({
      source: "The drug received wide media coverage.",
      target: "El fármaco recibió una amplia cobertura mediática.",
      locale: es,
      glossary,
      glossaryKinds,
      contextKind: "article",
    }).defects,
    [],
  );
  assert.ok(
    validateSegment({
      source: "Drug media example",
      target: "Ejemplo de fármaco",
      locale: es,
      glossary,
      glossaryKinds,
      contextKind: "replication",
    }).defects.includes(DEFECT_CODES.GLOSSARY_MISS),
  );
});

test("SCRIPT_LEAK retry note mentions Traditional/Simplified only for zh-Hans", () => {
  assert.match(retryNoteFor([DEFECT_CODES.SCRIPT_LEAK], { locale: "zh-Hans" }), /Simplified/);
  assert.doesNotMatch(retryNoteFor([DEFECT_CODES.SCRIPT_LEAK], { locale: "ko" }), /Simplified|Traditional/);
});

test("Arabic proclitics on source Latin names do not trigger script leaks", () => {
  const ar = resolveLocale("ar");
  assert.deepEqual(
    validateSegment({ source: "Products such as Darvon and Darvocet were withdrawn.", target: "تم سحب منتجات مثل Darvon وDarvocet من السوق.", locale: ar }).defects,
    [],
  );
  assert.ok(
    validateSegment({ source: "Mephedrone effects.", target: "تأثيرات مفedron القوية.", locale: ar }).defects.includes(DEFECT_CODES.SCRIPT_LEAK),
  );
});

test("European decimal commas, dot thousands, and multiplier suffixes preserve numeric parity", () => {
  const de = resolveLocale("de");
  const nl = resolveLocale("nl");
  const pl = resolveLocale("pl");
  assert.deepEqual(
    validateSegment({ source: "Up to a $2,000 fine and 1.5 mg dose with 10-fold selectivity.", target: "Bis zu 2.000 $ Geldstrafe und 1,5 mg Dosis mit 10-facher Selektivität.", locale: de }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "Roughly 10-fold selective over dopamine.", target: "Ongeveer 10-voudig selectief ten opzichte van dopamine.", locale: nl }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "Throughout the 1970s and 1980s, use expanded.", target: "W latach 70. i 80. używanie się rozszerzyło.", locale: pl }).defects,
    [],
  );
  assert.ok(
    validateSegment({ source: "Up to a $2,000 fine.", target: "Bis zu 3.000 $ Geldstrafe.", locale: de }).defects.includes(DEFECT_CODES.NUMBER_MISMATCH),
  );
});

test("pure foreign legal citations are not rejected as untranslated while English clauses still are", () => {
  const fr = resolveLocale("fr");
  const pt = resolveLocale("pt");
  assert.deepEqual(
    validateSegment({
      source: "Arrêté du 4 novembre 2016 modifiant l’arrêté du 22 février 1990 fixant la liste des substances psychotropes [cite:ansm-2016]",
      target: "Arrêté du 4 novembre 2016 modifiant l’arrêté du 22 février 1990 fixant la liste des substances psychotropes [cite:ansm-2016]",
      locale: fr,
    }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({
      source: "Decreto-Lei n.º 15/93, de 22 de janeiro, Tabela II-C; Lei n.º 30/2000, de 29 de novembro, artigo 2.º [cite:dr-pt]",
      target: "Decreto-Lei n.º 15/93, de 22 de janeiro, Tabela II-C; Lei n.º 30/2000, de 29 de novembro, artigo 2.º [cite:dr-pt]",
      locale: pt,
    }).defects,
    [],
  );
  assert.ok(
    validateSegment({
      source: "Listed as a controlled substance under Decree 6-99 and banned for possession.",
      target: "Listed as a controlled substance under Decree 6-99 and banned for possession.",
      locale: fr,
    }).defects.includes(DEFECT_CODES.UNTRANSLATED),
  );
  assert.ok(
    validateSegment({
      source: "Users report strong visual effects following law changes.",
      target: "Users report strong visual effects following law changes.",
      locale: fr,
    }).defects.includes(DEFECT_CODES.UNTRANSLATED),
  );
});

test("review hardening: CJK attached units, swapped localized doses, compound numbers, and whole-token Arabic/Korean names", () => {
  const zh = resolveLocale("zh-Hans");
  const de = resolveLocale("de");
  const ar = resolveLocale("ar");
  assert.deepEqual(
    validateSegment({ source: "A dose is 10 mg taken orally.", target: "剂量为10mg口服。", locale: zh }).defects,
    [],
  );
  assert.ok(
    validateSegment({ source: "Light 1.5 mg, strong 3.5 mg.", target: "Leicht 3,5 mg, stark 1,5 mg.", locale: de }).defects.includes(DEFECT_CODES.NUMBER_ORDER),
  );
  assert.ok(
    validateSegment({ source: "A dose of two hundred mg.", target: "Eine Dosis von 100 mg.", locale: de }).defects.includes(DEFECT_CODES.NUMBER_ADDED),
  );
  assert.deepEqual(
    validateSegment({ source: "A dose of two hundred mg.", target: "Eine Dosis von 200 mg.", locale: de }).defects,
    [],
  );
  assert.ok(
    validateSegment({ source: "Products such as Darvon and Darvocet were withdrawn.", target: "تم سحب منتجات مثل Darvon وdarv من السوق.", locale: ar }).defects.includes(DEFECT_CODES.SCRIPT_LEAK),
  );
});

test("year compounds, Czech multipliers, chemical locants, and currency prefixes preserve numeric parity", () => {
  const nl = resolveLocale("nl");
  const cs = resolveLocale("cs");
  const de = resolveLocale("de");
  const zh = resolveLocale("zh-Hans");
  const ko = resolveLocale("ko");
  const ru = resolveLocale("ru");

  assert.deepEqual(
    validateSegment({ source: "Controlled under the 1971 Convention and the 2026 Decree.", target: "Gecontroleerd onder het 1971-Verdrag en het 2026-besluit.", locale: nl }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "Possessing 100 times that amount is a felony, and 25 times is an offence.", target: "Držení 100násobku tohoto množství je zločin a 25krát je přestupek.", locale: cs }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "Metabolized at the 4 position as the 3,4,5 isomer.", target: "Wird an der 4-Position als das 3,4,5-Isomer metabolisiert.", locale: de }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "Similar to mephedrone, developed in the 1970s.", target: "与4-甲基甲卡西酮相似，开发于20世纪70年代。", locale: zh }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "Carries a K2,000 fine up to K12,000 and is not in Tables I and II.", target: "2,000키나에서 최대 12,000키나의 벌금이 부과되며 표 1 및 표 2에 포함되지 않는다.", locale: ko }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "Any substituted dihydro-1,4- or 1,5-benzodiazepine in an 8,000-patient study.", target: "Любой замещённый дигидро-1,4- или 1,5-бензодиазепин в исследовании на 8 000 пациентов.".replace("8 000", "8\u00a0000"), locale: ru }).defects,
    [],
  );
  assert.ok(
    validateSegment({ source: "A dose of 50 mg is standard.", target: "标准剂量为50毫克，另加20毫克。", locale: zh }).defects.includes(DEFECT_CODES.NUMBER_ADDED),
  );
});

test("CJK standalone months, per-unit counters, and accented/Greek affixes avoid false positives", () => {
  const ja = resolveLocale("ja");
  const ko = resolveLocale("ko");
  const ar = resolveLocale("ar");
  assert.deepEqual(
    validateSegment({ source: "On a rainy November day, take up to 25 mg per dose.", target: "雨の11月の日に、1回あたり最大25mgを服用する。", locale: ja }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "Inhibition at 10 µM and 1 μM under SÚKL and Arrêté.", target: "SÚKL의 규정과 Arrêté의 지침에 따라 10 μM에서 및 1 µM의 억제가 관찰된다.", locale: ko }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "Its Guaraní name and CaMKIIα pathway.", target: "اسمه بـGuaraní ومسار وCaMKIIα.", locale: ar }).defects,
    [],
  );
});

test("bracketed social handles, verbatim court ordinals, foreign statutes, and compound clinical terms", () => {
  const ko = resolveLocale("ko");
  const de = resolveLocale("de");
  const es = resolveLocale("es");
  const fr = resolveLocale("fr");
  const pl = resolveLocale("pl");
  const zh = resolveLocale("zh-Hans");

  assert.deepEqual(
    validateSegment({ source: "This skull is breathing [pic by u/ValueOk4054]", target: "이 두개골이 숨을 쉬고 있다 [u/ValueOk4054의 사진]", locale: ko }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "Prosecuted in United States v. McKinney (8th Cir. 1996).", target: "Strafverfolgt in United States v. McKinney (8th Cir. 1996).", locale: de }).defects,
    [],
  );
  assert.ok(
    validateSegment({ source: "A first-person trip report.", target: "Ein 1st-Person-Bericht.", locale: de }).defects.includes(DEFECT_CODES.TOKEN_CORRUPTION),
  );
  assert.deepEqual(
    validateSegment({ source: "Anhang V.1; psilocin-/psilotin-/psilocybinhältige Pilze under § 27 SMG", target: "Anhang V.1; psilocin-/psilotin-/psilocybinhältige Pilze gemäß § 27 SMG", locale: de }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "I did not feel an anti depressant effect.", target: "Ich spürte keine antidepressive Wirkung.", locale: de }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "Repeated redosing was described as excessive.", target: "重复补服被描述为过量。", locale: zh }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "W.S. 35-7-1014(e)(iii); W.S. 35-7-1018(c)(xiv) [cite:wyoleg]", target: "W.S. 35-7-1014(e)(iii); W.S. 35-7-1018(c)(xiv) [cite:wyoleg]", locale: es }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "SRS Listado de sustancias 2026 (Acuerdo SI.2026.03.20-01); Ley Reguladora de las Actividades Relativas a las Drogas (D.L. 153/2003)", target: "SRS Listado de sustancias 2026 (Acuerdo SI.2026.03.20-01); Ley Reguladora de las Actividades Relativas a las Drogas (D.L. 153/2003)", locale: es }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "RGD du 6 février 1997 relatif aux substances des tableaux III et IV, art. 1-3, annexe Partie B", target: "RGD du 6 février 1997 relatif aux substances des tableaux III et IV, art. 1-3, annexe Partie B", locale: fr }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "Rozporządzenie Ministra Zdrowia z 17 sierpnia 2018 r. (wykaz substancji kontrolowanych)", target: "Rozporządzenie Ministra Zdrowia z 17 sierpnia 2018 r. (wykaz substancji kontrolowanych)", locale: pl }).defects,
    [],
  );
});

test("PR #246 review hardening: locants, 百万, hidden Arabic commas, ReDoS, centuries, dates, counters, and redose excess", () => {
  const zh = resolveLocale("zh-Hans");
  const ja = resolveLocale("ja");

  assert.ok(
    validateSegment({ source: "4-methylmethcathinone is a stimulant.", target: "5-甲基甲卡西酮是一种兴奋剂。", locale: zh }).defects.includes(DEFECT_CODES.NUMBER_ADDED),
  );
  assert.deepEqual(
    validateSegment({ source: "4-methylmethcathinone is a stimulant.", target: "4-甲基甲卡西酮是一种兴奋剂。", locale: zh }).defects,
    [],
  );
  assert.ok(
    validateSegment({ source: "The dose is 1000000 units.", target: "剂量为两百万单位。", locale: zh }).defects.includes(DEFECT_CODES.NUMBER_MISMATCH),
  );
  assert.deepEqual(
    validateSegment({ source: "The dose is 1000000 units.", target: "剂量为一百万单位。", locale: zh }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "The fine is 1,000,000 CFA.", target: "罰金は百万CFAである。", locale: ja }).defects,
    [],
  );
  assert.ok(
    validateSegment({ source: "The amount was 1،000 mg.", target: "剂量为1،000毫克，另加1000毫克。", locale: zh }).defects.includes(DEFECT_CODES.NUMBER_ADDED),
  );
  const start = performance.now();
  validateSegment({ source: `Schedule ${"I".repeat(24)}z`, target: "附表，剂量为25毫克。", locale: zh });
  assert.ok(performance.now() - start < 200, "LEGAL_NUMERAL should not backtrack exponentially");
  assert.ok(
    validateSegment({ source: "Since the 1970s, the standard dose is 50 mg.", target: "自二十世纪七十年代以来，标准剂量为50毫克，另加20毫克。", locale: zh }).defects.includes(DEFECT_CODES.NUMBER_ADDED),
  );
  assert.ok(
    validateSegment({ source: "On November 1, 2020, take 25 mg.", target: "2020年11月1日服用25毫克，另加11毫克。", locale: zh }).defects.includes(DEFECT_CODES.NUMBER_ADDED),
  );
  assert.ok(
    validateSegment({ source: "Take 1 tablet each morning.", target: "每天早晨服用1片，另加1毫克。", locale: zh }).defects.includes(DEFECT_CODES.NUMBER_ADDED),
  );
  assert.ok(
    validateSegment({ source: "Excess sweating was reported after redosing.", target: "过量服用后出现多汗。", locale: zh }).defects.includes(DEFECT_CODES.CLINICAL_MISMATCH),
  );
});

test("PR #247 polish: multi-char Cuadro/Res citations, Anlage/World War II, Rand currency, and Dutch/German/Czech compounds", () => {
  const es = resolveLocale("es");
  const ja = resolveLocale("ja");
  const ko = resolveLocale("ko");
  const nl = resolveLocale("nl");
  const de = resolveLocale("de");
  const cs = resolveLocale("cs");

  assert.deepEqual(
    validateSegment({ source: "Cuadro III del anexo de la Ley 285", target: "Cuadro III del anexo de la Ley 285", locale: es }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "Efecto similar (Res. 25/2022)", target: "Efecto similar (Res. 25/2022)", locale: es }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "Listed in Anlage III; preparations up to 15 mg per dose unit are exempt.", target: "付表3に収載されており、1投与単位あたり15mg以下の製剤は免除される。", locale: ja }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "Military Use in World War II up to 25 mg per dose unit.", target: "제2차 세계대전 당시 군사적 사용, 1회 투여 단위당 최대 25mg.", locale: ko }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "Dealing carries up to R20 000.", target: "密売には最大20,000ランドの罰金が科される。", locale: ja }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "Listed as a Schedule 5 substance, a type 5 inhibitor at the 4 position.", target: "Vermeld als een Schedule 5-stof, een type 5-remmer op de 4-positie.", locale: nl }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "A 22-year-old watched a 3 hour long 2 dimensional film.", target: "Ein 22-Jähriger sah einen 3-stündigen 2-dimensionalen Film.", locale: de }).defects,
    [],
  );
  assert.deepEqual(
    validateSegment({ source: "A 22-year-old man was admitted.", target: "Byl přijat 22letý muž.", locale: cs }).defects,
    [],
  );
});
