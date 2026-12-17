import { expect, it } from "vitest";
import { doseRangeTransformer, parseRangeString } from "@/data/schema/transformers";
import { invalidRange, rangeInput, rangeText } from "./RangeInputs";

it("edits the unit without changing small or large exponential bounds", () => {
  const bounds = { min: 5e-7, max: 1.23e21, unit: "old" };
  const parts = rangeInput(bounds);
  expect(parts).toEqual({ min: "0.0000005", max: "1230000000000000000000", unit: "old" });
  expect(invalidRange(parts)).toBe(false);
  expect(parseRangeString(doseRangeTransformer.toForm(bounds))).toEqual(bounds);
  expect(parseRangeString(rangeText({ ...parts, unit: "new" }))).toEqual({ ...bounds, unit: "new" });
});
