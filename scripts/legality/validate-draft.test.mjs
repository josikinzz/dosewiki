import { describe, expect, it } from "vitest";

import { validateLegalityDraft, validateLegalityDraftWithWarnings } from "./validate-draft.ts";

function validDraft() {
  return {
    slug: "example-substance",
    generatedAt: "2026-07-11T00:00:00.000Z",
    international: ["Not scheduled under the 1971 Convention."],
    internationalSources: [{ url: "https://www.incb.org/", title: "INCB" }],
    entries: {
      "United States": {
        canonicalStatus: "prohibited",
        instrument: "Schedule I, Controlled Substances Act (US)",
        designation: "Schedule I",
        status: "Illegal",
        notes: "The substance is listed in Schedule I.",
        sources: [{
          url: "https://www.deadiversion.usdoj.gov/schedules/",
          title: "Controlled Substances Schedules",
          supportQuote: "Schedule I substances are listed under federal law.",
        }],
      },
    },
    enrichments: {
      Canada: {
        canonicalStatus: "prohibited",
        instrument: "Schedule I",
        designation: "Schedule I",
        sources: [{
          url: "https://laws-lois.justice.gc.ca/",
          title: "Justice Laws Website",
          supportQuote: "Schedule I lists controlled substances.",
        }],
      },
    },
    corrections: {},
    gaps: [],
    refuted: [],
  };
}

describe("legality draft validation", () => {
  it("accepts a complete valid draft", () => {
    expect(validateLegalityDraft(validDraft())).toEqual([]);
  });

  it("rejects an unknown canonical status", () => {
    const draft = validDraft();
    draft.entries["United States"].canonicalStatus = "legal_everywhere";
    expect(validateLegalityDraft(draft).join("\n")).toContain("canonicalStatus");
  });

  it("rejects an entry without sources", () => {
    const draft = validDraft();
    draft.entries["United States"].sources = [];
    expect(validateLegalityDraft(draft).join("\n")).toContain("sources");
  });

  it("requires status to equal the canonical label", () => {
    const draft = validDraft();
    draft.entries["United States"].status = "Schedule I";

    expect(validateLegalityDraft(draft)).toEqual([
      'entries.United States.status: must be the canonical label "Illegal" for prohibited (got "Schedule I")',
    ]);

    draft.entries["United States"].status = "Illegal";
    expect(validateLegalityDraft(draft)).toEqual([]);
  });

  it("rejects a country key that does not resolve", () => {
    const draft = validDraft();
    draft.entries.Freedonia = draft.entries["United States"];
    delete draft.entries["United States"];
    expect(validateLegalityDraft(draft).join("\n")).toContain("Freedonia");
  });

  it("rejects notes exceeding 3 sentences or 360 characters", () => {
    const draft = validDraft();
    draft.entries["United States"].notes = "Sentence one. Sentence two. Sentence three. Sentence four.";
    expect(validateLegalityDraft(draft).join("\n")).toContain("exceeds 3 sentences");

    draft.entries["United States"].notes = `${"A".repeat(365)}.`;
    expect(validateLegalityDraft(draft).join("\n")).toContain("exceeds 360 characters");
  });

  it("warns on notes between 321 and 360 characters while allowing concise legal abbreviations", () => {
    const draft = validDraft();
    draft.entries["United States"].notes = "Controlled under 21 U.S.C. § 812 and Art. 226 of Law No. 15/93 with a 0.001 g threshold. Possession without authorization is prohibited.";
    expect(validateLegalityDraftWithWarnings(draft)).toEqual({ errors: [], warnings: [] });

    draft.entries["United States"].notes = "Controlled under Schedule I of the federal Controlled Substances Act as a hallucinogenic substance with no accepted medical use in treatment and a high potential for abuse. Unauthorized possession, manufacture, importation, exportation, or distribution is a federal criminal offense carrying substantial prison terms and monetary fines.";
    const res = validateLegalityDraftWithWarnings(draft);
    expect(res.errors).toEqual([]);
    expect(res.warnings.join("\n")).toContain("exceeds 320 characters");
  });

  it("rejects source-document narration, printing mechanics, and QA disclaimers in notes", () => {
    for (const badNote of [
      "The current eCFR Part 1308 text has no entry for this compound.",
      "Schedule 2 lists the substance at row 24.",
      "This classification does not establish unrestricted over-the-counter sale.",
      "COFEPRIS's official PDF lists approved presentations.",
    ]) {
      const draft = validDraft();
      draft.entries["United States"].notes = badNote;
      expect(validateLegalityDraft(draft).join("\n")).toContain("process language");
    }
  });

  it("rejects bloated or overlong instrument fields while allowing statutory pinpoints", () => {
    const draft = validDraft();
    draft.entries["United States"].instrument = "Controlled Drugs and Substances Act, Schedule I, item 16";
    expect(validateLegalityDraft(draft)).toEqual([]);

    draft.entries["United States"].instrument = "21 CFR Part 1308 (updated 2026)";
    expect(validateLegalityDraft(draft).join("\n")).toContain("process language");

    draft.entries["United States"].instrument = "Controlled Substances Act ".repeat(8).trim();
    expect(validateLegalityDraft(draft).join("\n")).toContain("exceeds 140 characters");
  });

  it("counts sentences accurately after Roman numerals and before numeric starts", () => {
    const draft = validDraft();
    draft.entries["United States"].notes = "Listed in Schedule I. Possession is prohibited. Sale is prohibited. Production is prohibited.";
    expect(validateLegalityDraft(draft).join("\n")).toContain("exceeds 3 sentences (4)");

    draft.entries["United States"].notes = "Listed in Schedule I. 2C-B possession is banned. 4-FA is also banned. Sale is a felony.";
    expect(validateLegalityDraft(draft).join("\n")).toContain("exceeds 3 sentences (4)");
  });

  it("rejects pipeline jargon and overlong summaries in usStatesNote", () => {
    const draft = validDraft();
    draft.usStatesNote = "All 50 states were reviewed against the settled federal baseline; 40 remain research gaps.";
    const errs = validateLegalityDraft(draft).join("\n");
    expect(errs).toContain("usStatesNote");
    expect(errs).toContain("process language");

    draft.usStatesNote = "Controlled federally under Schedule I, with matching state prohibitions across U.S. jurisdictions.";
    expect(validateLegalityDraft(draft)).toEqual([]);
  });

});
