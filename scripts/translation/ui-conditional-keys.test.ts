import { expect, it } from "vitest";
import { conditionalKeys } from "./ui-conditional-keys";

it("collects the messages named in the branches of a conditional", () => {
  expect(conditionalKeys('t(total === 1 ? "{{count}} result" : "{{count}} results", { count: "no" })'))
    .toEqual(["{{count}} result", "{{count}} results"]);
  expect(conditionalKeys('t(a ? "One (1)" : b ? "Two" : "Three")')).toEqual(["One (1)", "Two", "Three"]);
  expect(conditionalKeys('t("Plain"); other(a ? "x" : "y"); t(label, { kind: a ? "x" : "y" })')).toEqual([]);
});
