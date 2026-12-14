import { describe, expect, it } from "vitest";
import {
  getEffectReferenceTarget,
  hasEffectResearchCitations,
  projectEffectCitations,
  projectSubstanceCitations,
} from "./citationProjection";

const papers = [
  { text: "Klüver, H. Mescal and mechanisms of hallucinations.", url: "https://example.org/kluver", from: "1" },
  { text: "Abraham, H. D. Visual phenomenology of the LSD flashback.", url: "https://example.org/abraham", from: "2" },
  { text: "Bressloff, P. C. Geometric visual hallucinations.", url: "https://example.org/bressloff", from: "3" },
];

const wikipedia = [
  { title: "Form constant", url: "https://en.wikipedia.org/wiki/Form_constant" },
  { title: "Phosphene", url: "https://en.wikipedia.org/wiki/Phosphene" },
  { title: "Fractal", url: "https://en.wikipedia.org/wiki/Fractal" },
];

describe("projectEffectCitations", () => {
  it("reserves cite-* anchors for research citations", () => {
    const projection = projectEffectCitations({ citations: papers, externalLinks: wikipedia });
    const ids = [...projection.references.items, ...projection.externalLinks.items].map((item) => item.anchorId);

    expect(projection.references.items.map((item) => item.anchorId)).toEqual(["cite-1", "cite-2", "cite-3"]);
    expect(projection.externalLinks.items.every((item) => !item.anchorId.startsWith("cite-"))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("sends an inline marker to the matching paper", () => {
    const target = getEffectReferenceTarget("2", papers);
    expect(target).toMatchObject({ anchorId: "cite-2", number: 2, referenceId: "2" });
    expect(target.label).toContain("Abraham");
  });

  it("keeps a marker for a duplicate URL on the row that is shown", () => {
    const citations = [papers[0], { ...papers[0], from: "b" }, papers[1]];
    const projection = projectEffectCitations({ citations });

    expect(projection.references.items.map((item) => [item.number, item.anchorId])).toEqual([
      [1, "cite-1"],
      [2, "cite-2"],
    ]);
    expect(getEffectReferenceTarget("b", citations).anchorId).toBe("cite-1");
    expect(getEffectReferenceTarget("2", citations).anchorId).toBe("cite-2");
  });

  it("gives every paper a distinct anchor when keys collide", () => {
    const citations = [
      { text: "Position one", url: "https://example.org/a" },
      { text: "Keyed one", url: "https://example.org/b", from: "1" },
    ];
    const ids = projectEffectCitations({ citations }).references.items.map((item) => item.anchorId);

    expect(ids).toEqual(["cite-1", "cite-1-2"]);
    expect(getEffectReferenceTarget("1", citations).anchorId).toBe("cite-1-2");
  });

  it("reports whether an article cites any paper", () => {
    expect(hasEffectResearchCitations(papers)).toBe(true);
    expect(hasEffectResearchCitations([])).toBe(false);
    expect(hasEffectResearchCitations([{ text: " ", url: "javascript:alert(1)" }])).toBe(false);
  });
});

describe("projectSubstanceCitations", () => {
  it("keeps source and reading lists off citation anchors", () => {
    const projection = projectSubstanceCitations({
      sourceCitations: [{ name: "Source", url: "https://example.org/source" }],
      citations: [{ name: "Reading", url: "https://example.org/reading" }],
    });

    expect(projection.primarySources.items[0].anchorId).toBe("source-1");
    expect(projection.furtherReading.items[0].anchorId).toBe("reading-1");
  });
});
