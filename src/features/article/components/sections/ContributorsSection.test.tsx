import { describe, expect, it } from "vitest";
import {
  assemblePublicChangelogSummaries,
  projectPublicChangelogEntrySummary,
} from "../../../../../lib/changelog/publicChangelogSummary";
import type { ArticleRecentChange } from "@/data/changelog/articleRecentChanges";
import { filterRecentChangeCitationNumbers } from "./ContributorsSection";

function makeChange(
  overrides: Partial<ArticleRecentChange> = {},
): ArticleRecentChange {
  return {
    id: "change-1",
    createdAt: "2026-04-01T12:00:00.000Z",
    kind: "bulk",
    message: "Updated the article",
    detail: null,
    section: null,
    field: null,
    contributor: null,
    hasDiff: true,
    articles: [{ id: 1, title: "Cannabis", slug: "cannabis" }],
    subjectSlug: "cannabis",
    ...overrides,
  };
}

describe("ContributorsSection recent changes citation-number filtering", () => {
  const fullNumbers = new Map<string, number>([
    ["ref-alpha", 1],
    ["ref-beta", 2],
    ["ref-gamma", 3],
    ["ref-delta", 4],
  ]);

  it("omits all citation numbers when recent changes contain only bulk or source rows", () => {
    const filtered = filterRecentChangeCitationNumbers(fullNumbers, [
      makeChange({ id: "b1", kind: "bulk", hasDiff: true }),
      makeChange({ id: "s1", kind: "source", hasDiff: false }),
      makeChange({ id: "p0", kind: "prose", hasDiff: false }),
    ]);
    expect(filtered).toEqual({});
  });

  it("keeps only citation IDs referenced by prose diffs with exact number parity", () => {
    const summary = projectPublicChangelogEntrySummary({
      entryId: "e-prose-1",
      createdAt: "2026-04-02T12:00:00.000Z",
      message: "Inline edit \u2014 introduction.summary",
      markdown:
        "# Cannabis\n- Old claim [cite:ref-beta] and [cite:ref-removed].\n+ New claim [cite:ref-beta] with [cite:ref-delta].",
      submittedBy: "JOSIE",
      articles: [{ id: 1, title: "Cannabis", slug: "cannabis" }],
    });
    expect(summary).not.toBeNull();

    const assembled = assemblePublicChangelogSummaries([summary], "cannabis");
    expect(assembled).toHaveLength(1);
    expect(assembled[0].kind).toBe("prose");
    expect(assembled[0].citedReferenceIds).toEqual([
      "ref-beta",
      "ref-removed",
      "ref-delta",
    ]);

    const filtered = filterRecentChangeCitationNumbers(
      fullNumbers,
      assembled.map((entry) => ({ ...entry, contributor: null })),
    );
    expect(filtered).toEqual({
      "ref-beta": 2,
      "ref-delta": 4,
    });
  });

  it("falls back to the full map if a prose diff lacks extracted citedReferenceIds", () => {
    const filtered = filterRecentChangeCitationNumbers(fullNumbers, [
      makeChange({ id: "legacy-prose", kind: "prose", hasDiff: true }),
    ]);
    expect(filtered).toEqual({
      "ref-alpha": 1,
      "ref-beta": 2,
      "ref-gamma": 3,
      "ref-delta": 4,
    });
  });
});
