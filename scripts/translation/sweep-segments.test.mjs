import assert from "node:assert/strict";
import test from "node:test";
import { applySweepRules, compileSweepRules, validateSweepResults } from "./sweep-segments.mjs";

const base = { name: "rename", pattern: "(old)", flags: "gi", replacement: "$1 new" };

test("source filters and captures are repeatable across rows", () => {
  const rules = compileSweepRules([{ ...base, sourcePattern: "^example", sourceFlags: "gi" }]);
  const row = { source: "Example", target: "old OLD" };
  for (let i = 0; i < 2; i++) assert.equal(applySweepRules(row, rules), "old new OLD new");
  assert.equal(applySweepRules({ ...row, source: "other" }, rules), row.target);
  assert.equal(row.target, "old OLD");
});

test("rules compose in order and honor non-global replacement", () => {
  const rules = compileSweepRules([{ ...base, flags: "", replacement: "first" }, { name: "second", pattern: "first", replacement: "آخر" }]);
  assert.equal(applySweepRules({ target: "old old" }, rules), "آخر old");
  assert.equal(applySweepRules({ target: "unchanged" }, rules), "unchanged");
});

test("forbidden results catch collisions caused by later rules", () => {
  const rules = compileSweepRules([{ ...base, forbiddenResultPattern: "new\\s+new" }, { name: "expand", pattern: "extra", replacement: "new" }]);
  const after = applySweepRules({ target: "old extra" }, rules);
  assert.throws(() => validateSweepResults([{ hash: "abc", after }], rules), /abc.*rename/);
  assert.throws(() => validateSweepResults([{ hash: "abc", after: "  " }], rules), /Empty/);
  assert.doesNotThrow(() => validateSweepResults([{ hash: "abc", after: "old new" }], rules));
  assert.doesNotThrow(() => validateSweepResults([], rules));
});

test("malformed rules fail before any sweep", () => {
  for (const input of [null, [], [base, base], [null], [{ ...base, pattern: "[" }], [{ ...base, flags: "gg" }],
    [{ ...base, replacement: null }], [{ ...base, sourcePatern: "typo" }], [{ ...base, forbiddenResultPattern: "(" }]]) {
    assert.throws(() => compileSweepRules(input));
  }
});
