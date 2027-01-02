import { describe, expect, it } from "vitest";

import { applyReplacements, parseCorrectionPlan } from "./textCorrections";

describe("text corrections", () => {
  it("replaces only when the live text still holds the expected number of matches", () => {
    expect(applyReplacements("copy a", "old and old", [{ from: "old", to: "$& new", count: 2 }])).toBe("$& new and $& new");
    expect(() => applyReplacements("copy a", "old", [{ from: "old", to: "new", count: 2 }])).toThrow("expected 2 match(es), found 1");
    expect(() => applyReplacements("copy a", "edited", [{ from: "old", to: "new", count: 1 }])).toThrow("found 0");
  });

  it("refuses a plan that names a record twice or an unknown store", () => {
    const entry = { store: "copy", key: "a", replacements: [{ from: "old", to: "new", count: 1 }] };
    expect(() => parseCorrectionPlan([entry, entry])).toThrow("appears twice");
    expect(() => parseCorrectionPlan([{ ...entry, store: "substances" }])).toThrow("known store");
  });
});
