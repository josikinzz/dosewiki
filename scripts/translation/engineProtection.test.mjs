import assert from "node:assert/strict";
import test from "node:test";

import { checkDates } from "./dates.mjs";
import { protectModelTokens } from "./engine.mjs";
import { compareNumbers, validateSegment } from "./validate.mjs";

test("model protection restores numbers, citations, links, placeholders, and inline tags", () => {
  const source = "Article 84 keeps 25I-NBOMe at 2.5 mg [cite:law-2026-84] with [b]care[/b], [guide](https://example.test/v2), and {{count_2}}.";
  const protectedValue = protectModelTokens(source);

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
