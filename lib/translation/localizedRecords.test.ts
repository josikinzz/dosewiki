import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { computeLocalizedLeavesRevision } from "./localizedRecords";

describe("computeLocalizedLeavesRevision", () => {
  it("returns empty when there are no matching translations", () => {
    expect(computeLocalizedLeavesRevision([])).toBe("empty");
  });

  it("matches Postgres md5(string_agg(hash || E'\\x1f' || target, E'\\x1e' ORDER BY hash COLLATE \"C\")) regardless of input order", () => {
    const a: readonly [string, string] = ["00ab", "致幻视觉"];
    const b: readonly [string, string] = ["ff01", "Эйфория"];
    const expected = createHash("md5")
      .update(`${a[0]}\x1f${a[1]}\x1e${b[0]}\x1f${b[1]}`, "utf8")
      .digest("hex");

    expect(computeLocalizedLeavesRevision([b, a])).toBe(expected);
    expect(computeLocalizedLeavesRevision([a, b])).toBe(expected);
    expect(computeLocalizedLeavesRevision([a, b])).not.toContain("snapshot:");
  });
});
