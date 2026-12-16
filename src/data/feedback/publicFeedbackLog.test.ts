import { describe, expect, it } from "vitest";

import {
  getPublicFeedbackCountForSubstance,
  getPublicFeedbackEntries,
  getPublicFeedbackForSubstance,
  getPublicFeedbackSummaryCounts,
} from "./publicFeedbackLog";

describe("publicFeedbackLog", () => {
  const entries = getPublicFeedbackEntries();

  it("contains valid, non-empty anonymized entries sorted newest first", () => {
    expect(entries.length).toBeGreaterThanOrEqual(25);
    const seenIds = new Set<string>();
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      expect(seenIds.has(entry.id)).toBe(false);
      seenIds.add(entry.id);
      expect(entry.readerNote.trim().length).toBeGreaterThan(10);
      expect(entry.whatWeDid.trim().length).toBeGreaterThan(10);
      expect(entry.updatedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(entry.reportedMonth).toMatch(/^\d{4}-\d{2}$/);
      if (entry.substanceSlug) {
        expect(entry.substanceSlug).toMatch(/^[a-z0-9-]+$/);
        expect(entry.substanceTitle?.trim().length).toBeGreaterThan(0);
      }
      if (i > 0) {
        expect(entries[i - 1].updatedDate >= entry.updatedDate).toBe(true);
      }
    }
  });

  it("contains no email addresses, handles, workstation paths, or test/spam rows", () => {
    const serialized = JSON.stringify(entries);
    expect(serialized).not.toMatch(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
    expect(serialized).not.toMatch(/\/Users\//i);
    expect(serialized).not.toMatch(/miodekonero/i);
    expect(serialized).not.toMatch(/TEST DW155/i);
    expect(serialized).not.toMatch(/AI slop/i);
  });

  it("filters accurately by substance slug and aggregates counts", () => {
    const fentanyl = getPublicFeedbackForSubstance("fentanyl");
    expect(fentanyl.length).toBe(2);
    expect(getPublicFeedbackCountForSubstance("FENTANYL")).toBe(2);
    expect(getPublicFeedbackCountForSubstance("nonexistent-slug")).toBe(0);

    const counts = getPublicFeedbackSummaryCounts(entries);
    expect(counts.fixed + counts.verified + counts.planned + counts.outOfScope).toBe(
      counts.total,
    );
  });
});
