import { describe, expect, it } from "vitest";

import { planGlossaryProposals, type GlossaryProposal } from "./glossaryProposalPlan";

const none = { variants: [], usageNote: "", reference: "", labelOnly: false };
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
