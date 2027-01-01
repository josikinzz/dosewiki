import { describe, expect, it } from "vitest";
import { describeChange } from "./articleRecentChanges";

describe("describeChange", () => {
  it("keeps reference ids from repair runs out of the public change log", () => {
    const change = describeChange(
      "Reference repair (patch prose claim, update url): summary; mhlw-go-jp-narcotics to url-narcotic-293dc023...",
      "",
    );
    expect(change).toMatchObject({ message: "Repaired references", detail: null });
  });
});
