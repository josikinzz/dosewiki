import assert from "node:assert/strict";
import test from "node:test";

import { DATE_REPAIR_OUTCOMES, dateRepairPlanDigest, judgeDateRepair, planDateRepairs } from "./date-repair-plan.mjs";

const legality = {
  hash: "a1",
  source: "Listed as a new psychoactive substance at 25 mg; the amendment took effect on 8 September 2022.",
  target: "以 25 mg 列为新精神活性物质；修正案于 8 月 2022 日生效。",
};

test("a scrambled legality date with one explaining English date is repaired and nothing else changes", () => {
  const verdict = judgeDateRepair({ locale: "zh-Hans", source: legality.source, target: legality.target });
  assert.equal(verdict.outcome, DATE_REPAIR_OUTCOMES.REPAIRED);
  assert.equal(verdict.to, "以 25 mg 列为新精神活性物质；修正案于 2022 年 9 月 8 日生效。");
  const ru = judgeDateRepair({ locale: "ru", source: "The measure took effect on 1 October 2015.", target: "Мера вступила в силу 2015 октября 1 года." });
  assert.equal(ru.to, "Мера вступила в силу 1 октября 2015 года.");
});

test("approved and locked paragraphs are never repaired", () => {
  const plan = planDateRepairs({
    locale: "zh-Hans",
    rows: [legality, { ...legality, hash: "b2" }, { ...legality, hash: "c3" }],
    held: new Map([["a1", "approved"], ["b2", "locked"]]),
  });
  assert.deepEqual(plan.repairs.map((repair) => repair.hash), ["c3"]);
  assert.equal(plan.counts[DATE_REPAIR_OUTCOMES.HELD_APPROVED], 1);
  assert.equal(plan.counts[DATE_REPAIR_OUTCOMES.HELD_LOCKED], 1);
});

test("a paragraph is left for retranslation unless every date repairs without another defect", () => {
  const ambiguous = judgeDateRepair({
    locale: "zh-Hans",
    source: "Listed on 8 September 2022 under rules dated 8 August 2022.",
    target: "于 8 月 2022 日列管。",
  });
  assert.equal(ambiguous.outcome, DATE_REPAIR_OUTCOMES.NO_SINGLE_DATE);
  const partial = judgeDateRepair({
    locale: "zh-Hans",
    source: "Decision of 26 March 2026, in force on 1 June 2026 or 1 July 2026.",
    target: "2026 年 26 月 26 日决定，于 1 年 2026 月生效。",
  });
  assert.equal(partial.outcome, DATE_REPAIR_OUTCOMES.PARTLY_REPAIRABLE);
  const dropsNumber = judgeDateRepair({
    locale: "zh-Hans",
    source: "Resolution No. 116 of 2026 took effect on 27 January 2026.",
    target: "第 116 号决议于 2026 年 27 月 2026 日生效。",
  });
  assert.equal(dropsNumber.outcome, DATE_REPAIR_OUTCOMES.NEW_DEFECT);
  assert.equal(judgeDateRepair({ locale: "zh-Hans", source: "Take 20 mg on 8 September 2022.", target: "于 2022 年 9 月 8 日服用 20 mg。" }), null);
});

test("the plan digest binds every planned text and the deployment", () => {
  const plan = planDateRepairs({ locale: "zh-Hans", rows: [legality] });
  const digest = dateRepairPlanDigest({ deployment: "127.0.0.1/a", plans: [plan] });
  assert.match(digest, /^[a-f0-9]{64}$/);
  assert.notEqual(dateRepairPlanDigest({ deployment: "127.0.0.1/b", plans: [plan] }), digest);
  const changed = planDateRepairs({ locale: "zh-Hans", rows: [{ ...legality, target: legality.target.replace("25 mg", "25 mg ") }] });
  assert.notEqual(dateRepairPlanDigest({ deployment: "127.0.0.1/a", plans: [changed] }), digest);
});

test("a month word that names different months in different languages is never rendered or repaired", async () => {
  const { protectModelTokens } = await import("./engine.mjs");
  for (const source of ["Zakaz od 1 listopada 2021.", "Yürürlük 3 Nisan 2020."]) {
    assert.doesNotMatch(protectModelTokens(source, { locale: { code: "zh-Hans" } }).source, /DWDATE/, source);
  }
  const verdict = judgeDateRepair({ locale: "zh-Hans", source: "Zakaz od 1 listopada 2021.", target: "自 11 年 2021 月 1 日起禁止。" });
  assert.notEqual(verdict?.outcome, DATE_REPAIR_OUTCOMES.REPAIRED);
});

test("a repair takes the stray day word after a scrambled date with it, and a repair that would leave a doubled unit is refused", () => {
  const fixed = judgeDateRepair({ locale: "zh-Hans", source: "Controlled from 1 October 2015.", target: "自 1 年 2015 月 日起列管。" });
  assert.equal(fixed.outcome, DATE_REPAIR_OUTCOMES.REPAIRED);
  assert.equal(fixed.to, "自 2015 年 10 月 1 日起列管。");
  const doubled = judgeDateRepair({ locale: "zh-Hans", source: "Controlled from 1 October 2015.", target: "自 2015 年 10 月 1 日日，列管。" });
  assert.notEqual(doubled?.outcome, DATE_REPAIR_OUTCOMES.REPAIRED);
});
