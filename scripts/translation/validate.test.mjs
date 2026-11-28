import assert from "node:assert/strict";
import test from "node:test";

import { buildBatchPrompt, resolveLocale } from "./locales.mjs";
import { nativeLocale } from "./native-prompts.mjs";
import {
  DEFECT_CODES,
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

test("the native zh-Hans prompt differs from the English one in language only", () => {
  const units = [
    { id: "s0", source: "A strong dose of 2C-B is {{DWPROTECTA}} mg. Tolerance builds quickly.", originalSource: "A strong dose of 2C-B is 20 mg. Tolerance builds quickly.", contextClass: "safety", markup: true },
  ];
  const options = { glossary: { tolerance: "耐受性", dose: "剂量" }, glosses: { tolerance: "reduced response" }, uses: { tolerance: { variants: ["耐受"], note: "常用于反复使用后" } }, styleGuide: { rules: ["少用被动句"], examples: [] }, retryNote: "the reply was empty or not valid JSON" };
  const english = buildBatchPrompt(zh, units, options);
  const native = buildBatchPrompt(nativeLocale("zh-Hans"), units, options);
  const termLines = (prompt) => prompt.split("\n").filter((line) => line.includes(" -> ")).map((line) => line.split(" -> ")[0]);
  assert.notEqual(native, english);
  assert.deepEqual(termLines(native), ["tolerance", "dose"]);
  assert.deepEqual(termLines(native), termLines(english));
  assert.match(native, /^dose -> 剂量$/m);
  assert.equal(native.split("\n\n").length, english.split("\n\n").length);
});
