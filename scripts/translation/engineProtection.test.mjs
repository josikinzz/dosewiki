import assert from "node:assert/strict";
import test from "node:test";

import { markupTokens, validateMarkupStructure } from "./markup.mjs";
import { checkDates } from "./dates.mjs";
import { protectModelTokens, retryNoteFor } from "./engine.mjs";
import { compareNumbers, validateSegment } from "./validate.mjs";

test("model protection restores numbers, citations, links, placeholders, and inline tags", () => {
  const source = "Article 84 keeps 25I-NBOMe at 2.5 mg [cite:law-2026-84] with [b]care[/b], [guide](https://example.test/v2), and {{count_2}}.";
  const protectedValue = protectModelTokens(source, { markup: true });

  assert.doesNotMatch(protectedValue.source, /\d/);
  assert.doesNotMatch(protectedValue.source, /\[cite:/);
  assert.doesNotMatch(protectedValue.source, /https:\/\//);
  assert.doesNotMatch(protectedValue.source, /\[\/?b\]/);
  assert.equal(protectedValue.restore(protectedValue.source), source);
});

test("restoration preserves unexpected digits and accepts harmless token variants", () => {
  const source = "Ambien 1 and experiment 2";
  const protectedValue = protectModelTokens(source);

  assert.equal(
    protectedValue.restore("安必恩 ｛｛ dwprotecta ｝｝ 与实验 {{dwprotectb}} 3"),
    "安必恩 1 与实验 2 3",
  );
});

const ZH = { code: "zh-Hans", scriptGate: "simplified", lengthBand: [0.12, 1.2] };
const RU = { code: "ru", scriptGate: "none", lengthBand: [0.6, 1.8] };
const tokensOf = (text, family) => [...text.matchAll(new RegExp(`\\{\\{(${family}[A-Z]+)\\}\\}`, "g"))].map((match) => match[1]);

test("digit-only masking hides which number is the day and which the year", () => {
  const source = "Arrêté du 22 février 1990, consolidated 3 July 2026.";
  const masked = protectModelTokens(source);
  const [day, year] = tokensOf(masked.source, "DWPROTECT");
  assert.match(masked.source, /\{\{DWPROTECT[A-Z]+\}\} février \{\{DWPROTECT[A-Z]+\}\}/);
  const scrambled = masked.restore(`{{${day}}}年{{${year}}}月法令`);
  assert.equal(scrambled, "22年1990月法令");
  assert.deepEqual(checkDates({ source, target: scrambled, locale: "zh-Hans" }).impossible, ["22年1990月"]);
});

test("a recognised date reaches the model as one unit and comes back in the target date format", () => {
  const source = "The measure took effect on 8 September 2022 and was amended on November 8, 2004, as of July 2017.";
  const protectedValue = protectModelTokens(source, { locale: ZH });
  assert.doesNotMatch(protectedValue.source, /\d|September|November|July/);
  const [first, second, third] = tokensOf(protectedValue.source, "DWDATE");
  const target = protectedValue.restore(`该措施于{{${first}}}生效，并于{{${second}}}修订，截至{{${third}}}。`);
  assert.equal(target, "该措施于2022年9月8日生效，并于2004年11月8日修订，截至2017年7月。");
  const verdict = validateSegment({ source, target, locale: ZH });
  assert.equal(verdict.defects.includes("DATE_MISMATCH"), false);
  assert.equal(verdict.defects.includes("NUMBER_MISMATCH"), false);
});

test("a day-month-year date written with hyphens reaches the model as one unit and repairs deterministically", () => {
  const source = "Decreto 867 is dated 16-Sep-2023 and was published 30-Jan-2016.";
  const protectedValue = protectModelTokens(source, { locale: ZH });
  const [dated, published] = tokensOf(protectedValue.source, "DWDATE");
  assert.match(protectedValue.source, /^Decreto \{\{DWPROTECT[A-Z]+\}\} is dated \{\{DWDATE[A-Z]+\}\} and was published \{\{DWDATE[A-Z]+\}\}\.$/);
  assert.equal(protectedValue.restore(`法令于{{${dated}}}，并于{{${published}}}公布。`), "法令于2023年9月16日，并于2016年1月30日公布。");
  assert.deepEqual(checkDates({ source, target: "于 16 年 9 月 2023 日", locale: "zh-Hans" }).impossible.length > 0, true);
});

test("a date follows the paragraph's digit spacing and keeps its source spelling inside a Latin title", () => {
  const source = "Arrêté du 22 février 1990 fixant la liste, consolidated 26 June 2026 at 25 mg.";
  const protectedValue = protectModelTokens(source, { locale: ZH });
  const [title, consolidated] = tokensOf(protectedValue.source, "DWDATE");
  const [dose] = tokensOf(protectedValue.source, "DWPROTECT");
  const target = protectedValue.restore(`{{${title}}}法令（Arrêté du {{${title}}} fixant la liste）于 {{${consolidated}}} 合并，剂量 {{${dose}}} mg。`);
  assert.equal(target, "1990 年 2 月 22 日法令（Arrêté du 22 février 1990 fixant la liste）于 2026 年 6 月 26 日 合并，剂量 25 mg。");
});

test("Russian dates render in the genitive with the day first and never double the year word", () => {
  const source = "Prohibited as of January 26, 2016, and listed since 1 October 2015.";
  const protectedValue = protectModelTokens(source, { locale: RU });
  const [first, second] = tokensOf(protectedValue.source, "DWDATE");
  assert.equal(
    protectedValue.restore(`Запрещён с {{${first}}} и внесён в список с {{${second}}} года.`),
    "Запрещён с 26 января 2016 года и внесён в список с 1 октября 2015 года.",
  );
  const monthYear = protectModelTokens("Not scheduled as of July 2017.", { locale: RU });
  assert.match(monthYear.source, /^Not scheduled as of July \{\{DWPROTECT[A-Z]+\}\}\.$/);
});

test("doses, ranges and units stay digit-protected and exact next to dates", () => {
  const source = "Take 20-30 mg, or 1.5 g, then 10 mg on 8 September 2022; doses of 20 May cause nausea, and 5 mart is not a date.";
  const protectedValue = protectModelTokens(source, { locale: ZH });
  assert.doesNotMatch(protectedValue.source, /\d/);
  assert.match(protectedValue.source, / mg/);
  assert.equal(tokensOf(protectedValue.source, "DWDATE").length, 1);
  assert.match(protectedValue.source, /doses of \{\{DWPROTECT[A-Z]+\}\} May cause/);
  assert.match(protectedValue.source, /and \{\{DWPROTECT[A-Z]+\}\} mart is/);
  assert.equal(protectedValue.restore(protectedValue.source), source);
  const translated = protectedValue.restore(protectedValue.source.replace("on {{", "于{{"));
  assert.match(translated, /于2022年9月8日/);
  assert.deepEqual(compareNumbers(source, translated).dropped, []);
});

test("languages without a date renderer keep the digit-only masking", () => {
  const source = "In force since 8 September 2022 at 25 mg.";
  assert.equal(protectModelTokens(source, { locale: { code: "de" } }).source, protectModelTokens(source).source);
  assert.doesNotMatch(protectModelTokens(source, { locale: { code: "de" } }).source, /DWDATE/);
});

const restoreWith = (source, locale, write) => {
  const protectedValue = protectModelTokens(source, { locale });
  return protectedValue.restore(write(tokensOf(protectedValue.source, "DWDATE")));
};
const dateBlocked = (source, target, locale) => validateSegment({ source, target, locale }).defects.includes("DATE_MISMATCH");

test("a stray date unit the model writes beside a date token is absorbed or rejected", () => {
  const source = "In force on 22 March 1990.";
  for (const write of [
    ([date]) => `于{{${date}}}日生效。`,
    ([date]) => `于{{${date}}}号生效。`,
    ([date]) => `于{{${date}}}年起生效。`,
    ([date]) => `于1990年{{${date}}}生效。`,
    ([date]) => `于22{{${date}}}生效。`,
  ]) {
    const target = restoreWith(source, ZH, write);
    assert.match(target, /^于1990年3月22日(?:起)?生效。$/);
    assert.equal(dateBlocked(source, target, ZH), false);
  }
  assert.equal(restoreWith(source, ZH, ([date]) => `{{${date}}}日本政府决定。`), "1990年3月22日日本政府决定。");
  for (const target of ["于1990年3月22日日，生效。", "于1990年3月22日号生效。", "于1989年1990年3月22日生效。", "于 22 1990 年 3 月 22 日生效。"]) {
    assert.equal(dateBlocked(source, target, ZH), true, target);
  }
  assert.equal(dateBlocked("on 22 March", "每年3月22日", ZH), false);

  assert.equal(restoreWith(source, RU, ([date]) => `Вступил в силу {{${date}}} году.`), "Вступил в силу 22 марта 1990 года.");
  assert.equal(restoreWith(source, RU, ([date]) => `Вступил в силу {{${date}}} года года.`), "Вступил в силу 22 марта 1990 года.");
  assert.equal(restoreWith(source, RU, ([date]) => `Вступил в силу {{${date}}} г. года.`), "Вступил в силу 22 марта 1990 года.");
  assert.equal(dateBlocked(source, "Вступил в силу 22 марта 1990 года года.", RU), true);
  assert.equal(dateBlocked(source, "Вступил в силу 22 марта 1990 г. года.", RU), true);
  assert.equal(dateBlocked(source, "Вступил в силу 22 марта 1990 года.", RU), false);
});

test("an English date after a kept Latin word is written in the target language", () => {
  const source = "The FDA approved it on 22 March 1990 and MDMA was listed on 1 July 1985.";
  assert.equal(
    restoreWith(source, ZH, ([approved, listed]) => `FDA {{${approved}}} 批准，MDMA {{${listed}}} 列管。`),
    "FDA 1990 年 3 月 22 日 批准，MDMA 1985 年 7 月 1 日 列管。",
  );
  assert.equal(restoreWith(source, RU, ([approved]) => `FDA {{${approved}}} одобрило.`), "FDA 22 марта 1990 года одобрило.");
  assert.equal(restoreWith("Rules post-July 1, 2025 apply.", ZH, ([date]) => `post-{{${date}}} 规则适用。`), "post-July 1, 2025 规则适用。");
  assert.equal(restoreWith("Arrêté du 22 février 1990", ZH, ([date]) => `Arrêté du {{${date}}}`), "Arrêté du 22 février 1990");
});

test("a day range keeps the digit masking so no day is left outside a date", () => {
  for (const source of ["Banned from 1 to 14 March 2025.", "Listed 5–7 June 2021.", "Held March 1–14, 2025.", "Valid between 3 and 9 May 2020.", "Closed 2-4 July 2019."]) {
    const protectedValue = protectModelTokens(source, { locale: ZH });
    assert.doesNotMatch(protectedValue.source, /DWDATE/, source);
    assert.doesNotMatch(protectedValue.source, /\d/, source);
    assert.equal(protectedValue.restore(protectedValue.source), source);
  }
  const twoDates = protectModelTokens("From 1 March to 14 March 2025.", { locale: ZH });
  assert.equal(tokensOf(twoDates.source, "DWDATE").length, 2);
});

test("with two or more dates, each must appear exactly once", () => {
  const source = "Listed on 1 March 2021 and removed on 2 April 2022.";
  const twice = restoreWith(source, ZH, ([listed]) => `于{{${listed}}}列入，于{{${listed}}}移除。`);
  assert.equal(twice, "于2021年3月1日列入，于2021年3月1日移除。");
  assert.equal(dateBlocked(source, twice, ZH), true);
  assert.equal(dateBlocked(source, restoreWith(source, ZH, ([listed]) => `于{{${listed}}}列入并移除。`), ZH), true);
  assert.equal(dateBlocked(source, restoreWith(source, ZH, ([listed, removed]) => `于{{${listed}}}列入，于{{${removed}}}移除。`), ZH), false);
  assert.equal(dateBlocked(source, restoreWith(source, RU, ([listed]) => `Внесён {{${listed}}} и исключён {{${listed}}}.`), RU), true);
  assert.equal(dateBlocked(source, restoreWith(source, RU, ([listed, removed]) => `Внесён {{${listed}}} и исключён {{${removed}}}.`), RU), false);
});

test("warnings, Markdown anchors and frequency labels remain translatable", () => {
  const prose = "[NOTE: overdose] [SEIZURE WARNING] [fourth plateau]";
  assert.deepEqual(markupTokens(prose), []);
  assert.equal(protectModelTokens(prose + " [b]").source, prose + " [b]");
  const source = prose + '(/guide) [sup](common)[/sup] [int-link  to="/x"]text[/int-link]';
  const masked = protectModelTokens(source, { markup: true });
  assert.ok(masked.source.startsWith(prose));
  assert.ok(masked.source.includes("(common)"));
  assert.doesNotMatch(masked.source, /guide|sup|int-link/);
  assert.equal(masked.restore(masked.source), source);
});

test("identifiers and timestamps stay whole while ordinals and decades remain readable", () => {
  for (const source of "2C-B 2CB 5-HT2A 4-AcO-DMT 1P-LSD 25I-NBOMe 1080p 2D 3D 4K v8 T+0:30 T0:00 T-1:00 T~7:00".split(" ")) {
    const masked = protectModelTokens(source);
    assert.equal(masked.source, "{{DWPROTECTA}}");
    assert.equal(masked.restore(masked.source), source);
  }
  const prose = "1st 2nd 3rd 4th 20th 1960s 1990s 2010s";
  assert.equal(protectModelTokens(prose).source, prose);
});

test("markup requires nested tags and visible link labels", () => {
  for (const name of ["b", "i", "int-link", "ext-link"]) {
    const source = `[${name}]text[/${name}]`;
    assert.equal(validateMarkupStructure(source, `[/${name}]text[${name}]`), false);
    if (name.endsWith("link")) {
      for (const label of ["", "  ", "[b]。![/b]"]) {
        assert.equal(validateMarkupStructure(source, source.replace("text", label)), false);
      }
      assert.equal(validateMarkupStructure(source, source.replace("text", "[b]文字[/b]")), true);
    }
  }
  assert.equal(validateMarkupStructure("[b][i]one[/i][/b]", "[b][i]uno[/b][/i]"), false);
});

test("full-width punctuation examples apply only to CJK retries", () => {
  for (const locale of ["zh-Hans", "ja", "ko", "ru", "fa", "ar", "es"]) {
    assert.equal(retryNoteFor(["REPEATED_PUNCTUATION"], { locale }).includes("，，"), ["zh-Hans", "ja", "ko"].includes(locale));
  }
});

test("locales.mjs bundles reviewed substance names statically for serverless workers", async () => {
  const { readFileSync } = await import("node:fs");
  const { LOCALES, buildBatchPrompt } = await import("./locales.mjs");
  const source = readFileSync(new URL("./locales.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /node:fs/, "locales.mjs must not read substance-name JSON via fs at runtime");
  for (const locale of Object.values(LOCALES)) {
    const prompt = buildBatchPrompt(locale, [{ id: "s0", source: "Psilocin and alcohol effects.", originalSource: "Psilocin and alcohol effects." }]);
    assert.match(prompt, /Reviewed substance names/, `missing reviewed substance names in ${locale.code} prompt`);
  }
});
