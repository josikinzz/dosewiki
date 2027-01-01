import { describe, expect, it } from "vitest";
import { REFERENCE_RUN_NODE, groupAdjacentReferences } from "./referenceRuns";
import type { VCodeNode } from "./types";

const ref = (to: string): VCodeNode => ({ name: "ref", properties: { to }, children: [] });

describe("groupAdjacentReferences", () => {
  it("joins a run of markers into one superscript", () => {
    const grouped = groupAdjacentReferences(["colours.", ref("1"), ref("2"), " ", ref("3"), " Next"]);

    expect(grouped).toEqual([
      "colours.",
      { name: REFERENCE_RUN_NODE, properties: {}, children: [ref("1"), ref("2"), ref("3")] },
      " Next",
    ]);
  });

  it("leaves a lone marker and the text around it untouched", () => {
    expect(groupAdjacentReferences(["a", ref("1"), " ", "b"])).toEqual(["a", ref("1"), " ", "b"]);
  });

  it("drops the space before a marker", () => {
    expect(groupAdjacentReferences(["a fact ", ref("1"), " next"])).toEqual(["a fact", ref("1"), " next"]);
  });

  it("keeps separate runs apart", () => {
    const grouped = groupAdjacentReferences([ref("1"), ref("2"), "text", ref("3")]);
    expect(grouped.map((node) => (typeof node === "string" ? node : node.name))).toEqual([
      REFERENCE_RUN_NODE,
      "text",
      "ref",
    ]);
  });
});
