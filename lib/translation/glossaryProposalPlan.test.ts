import { describe, expect, it } from "vitest";

import { planGlossaryProposals, type GlossaryProposal } from "./glossaryProposalPlan";

const none = { variants: [], usageNote: "", reference: "", labelOnly: false, matchCase: "auto" as const };
const row = (term: string, target: string) => ({ term, target, kind: "effect-name", status: "approved", updatedAt: 10, details: none });
const proposal = (term: string, current: string, proposed: string, extra: Partial<GlossaryProposal> = {}): GlossaryProposal => ({ term, current, proposed, reason: "why", ...extra });
const waiting = (target: string, revision = 3) => ({ sourceId: "Peak", revision, draft: { target, details: { ...none, usageNote: "earlier" } } });

describe("planGlossaryProposals", () => {
  it("blocks a proposal written against live wording that has since changed", () => {
    const { planned, blocked } = planGlossaryProposals([proposal("Peak", "峰值", "顶峰")], [row("Peak", "高峰")], []);
    expect(planned).toEqual([]);
    expect(blocked[0].reason).toContain("not the wording the plan was written against");
  });

  it("never overwrites a waiting draft unless the plan names it", () => {
    const { planned, blocked } = planGlossaryProposals([proposal("Peak", "峰值", "顶峰")], [row("Peak", "峰值")], [waiting("高峰")]);
    expect(planned).toEqual([]);
    expect(blocked).toEqual([{ term: "Peak", reason: "an unapproved draft is already waiting on this term" }]);
  });

  it("blocks replaceDraft when the waiting draft is not the named one", () => {
    const { planned, blocked } = planGlossaryProposals([proposal("Peak", "峰值", "顶峰", { replaceDraft: "巅峰" })], [row("Peak", "峰值")], [waiting("高峰")]);
    expect(planned).toEqual([]);
    expect(blocked[0].reason).toContain("not the draft this proposal may replace");
  });

  it("replaces the named draft and carries its details forward", () => {
    const { planned, blocked } = planGlossaryProposals([proposal("Peak", "峰值", " 顶峰 ", { replaceDraft: "高峰", variants: ["高峰"] })], [row("Peak", "峰值")], [waiting("高峰")]);
    expect(blocked).toEqual([]);
    expect(planned).toMatchObject([{ term: "Peak", proposed: "顶峰", reviewRevision: 3, replacesDraft: "高峰", details: { variants: ["高峰"], usageNote: "earlier", labelOnly: false } }]);
  });

  it("plans a details-only proposal that keeps the live wording", () => {
    const { planned, blocked } = planGlossaryProposals([proposal("Peak", "峰值", "峰值", { labelOnly: true })], [row("Peak", "峰值")], []);
    expect(blocked).toEqual([]);
    expect(planned).toMatchObject([{ proposed: "峰值", reviewRevision: 0, replacesDraft: null, details: { labelOnly: true } }]);
  });

  it("blocks a proposal that changes neither the wording nor the details", () => {
    const { planned, blocked } = planGlossaryProposals([proposal("Peak", "峰值", "峰值", { variants: ["峰值"] })], [row("Peak", "峰值")], []);
    expect(planned).toEqual([]);
    expect(blocked[0].reason).toContain("does not change");
  });
});

describe("planGlossaryProposals for a new term", () => {
  const listed = [{ term: "Dissociation", kind: "register" }, { term: "Peak", kind: "enum:duration-stage" }];
  const fresh = (extra: Partial<GlossaryProposal> = {}): GlossaryProposal => ({ term: "Dissociation", current: null, proposed: " 解离 ", reason: "translator request", ...extra });

  it("plans a draft row for a listed term with no row, taking the kind from the code and only the details the plan names", () => {
    const { planned, blocked } = planGlossaryProposals([fresh({ usageNote: "noun only" }), { term: "Peak", proposed: "高峰", reason: "omitted current" }], [], [], [{ term: "Peak", kind: "enum:duration-stage" }, ...listed]);
    expect(blocked).toEqual([]);
    expect(planned).toEqual([
      { term: "Dissociation", creates: true, current: null, proposed: "解离", reason: "translator request", kind: "register", updatedAt: null, reviewRevision: 0, currentDetails: null, details: { variants: [], usageNote: "noun only", reference: "", labelOnly: false, matchCase: "auto" }, replacesDraft: null },
      expect.objectContaining({ term: "Peak", creates: true, kind: "enum:duration-stage" }),
    ]);
  });

  it("refuses a term the code does not list, and fails closed when no list is given", () => {
    expect(planGlossaryProposals([fresh({ term: "Plateau" })], [], [], listed).blocked).toEqual([{ term: "Plateau", reason: "the code does not list this term, so it cannot get a new row" }]);
    expect(planGlossaryProposals([fresh()], [], []).blocked[0].reason).toContain("does not list");
    expect(planGlossaryProposals([fresh({ term: "dissociation" })], [], [], listed).blocked[0].reason).toContain('lists this term as "Dissociation"');
  });

  it("refuses current: null when a row already exists, approved or draft, in any letter case", () => {
    for (const existing of [row("Dissociation", "解离"), { ...row("dissociation", "解离"), status: "draft" }]) {
      const { planned, blocked } = planGlossaryProposals([fresh()], [existing], [], listed);
      expect(planned).toEqual([]);
      expect(blocked[0].reason).toContain("a glossary row already holds this term");
    }
  });

  it("refuses a new term that already has a review entry, a replaceDraft, no wording, or bad details", () => {
    const orphan = { sourceId: "Dissociation", revision: 2, draft: null, approved: null };
    expect(planGlossaryProposals([fresh()], [], [orphan], listed).blocked[0].reason).toContain("review entry already exists");
    expect(planGlossaryProposals([fresh({ replaceDraft: "解离" })], [], [], listed).blocked[0].reason).toContain("no draft to replace");
    expect(planGlossaryProposals([fresh({ proposed: " " })], [], [], listed).blocked[0].reason).toBe("the proposal has no wording");
    expect(planGlossaryProposals([fresh({ variants: Array.from({ length: 9 }, (_, i) => `v${i}`) })], [], [], listed).planned).toEqual([]);
  });

  it("keeps the existing refusals for rows that do exist", () => {
    const { blocked } = planGlossaryProposals([proposal("Peak", "峰值", "顶峰"), fresh(), fresh()], [row("Peak", "高峰")], [], listed);
    expect(blocked.map(({ reason }) => reason)).toEqual([
      'live wording is "高峰", not the wording the plan was written against',
      "term is listed more than once in the plan",
    ]);
  });
});
