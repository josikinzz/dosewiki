import { describe, expect, it } from "vitest";

import { planGlossaryApprovals, type GlossaryProposal } from "./glossaryProposalPlan";

const none = { variants: [], usageNote: "", reference: "", labelOnly: false, matchCase: "auto" as const };
const row = (target: string) => ({ term: "Peak", target, kind: "effect-name", status: "approved", updatedAt: 10, details: none });
const plan = (extra: Partial<GlossaryProposal> = {}): GlossaryProposal => ({ term: "Peak", current: "峰值", proposed: "顶峰", reason: "why", variants: ["高峰"], ...extra });
const waiting = (target: string, details = { ...none, variants: ["高峰"] }) => ({ sourceId: "Peak", revision: 4, draft: { target, context: "effect-name", details } });

describe("planGlossaryApprovals", () => {
  it("approves a waiting draft that matches the plan in wording and details", () => {
    const { planned, blocked } = planGlossaryApprovals([plan()], [row("峰值")], [waiting("顶峰")]);
    expect(blocked).toEqual([]);
    expect(planned).toMatchObject([{ term: "Peak", proposed: "顶峰", reviewRevision: 4, details: { variants: ["高峰"] } }]);
  });

  it("blocks when the live wording changed since the plan was written", () => {
    const { planned, blocked } = planGlossaryApprovals([plan()], [row("高峰")], [waiting("顶峰")]);
    expect(planned).toEqual([]);
    expect(blocked[0].reason).toContain("not the wording the plan was written against");
  });

  it("blocks when no draft is waiting", () => {
    const { planned, blocked } = planGlossaryApprovals([plan()], [row("峰值")], [{ sourceId: "Peak", revision: 2, draft: null }]);
    expect(planned).toEqual([]);
    expect(blocked).toEqual([{ term: "Peak", reason: "no draft is waiting on this term" }]);
  });

  it("blocks when the waiting draft has a different rendering", () => {
    const { planned, blocked } = planGlossaryApprovals([plan()], [row("峰值")], [waiting("巅峰")]);
    expect(planned).toEqual([]);
    expect(blocked[0].reason).toContain("not the wording the plan approves");
  });

  it("blocks when the waiting draft's details differ from the plan", () => {
    const { planned, blocked } = planGlossaryApprovals([plan()], [row("峰值")], [waiting("顶峰", { ...none, variants: ["高峰"], labelOnly: true })]);
    expect(planned).toEqual([]);
    expect(blocked[0].reason).toContain("details differ");
  });
});

describe("planGlossaryApprovals for a new term", () => {
  const listed = [{ term: "Peak", kind: "effect-name" }];
  const fresh = (extra: Partial<GlossaryProposal> = {}) => plan({ current: null, ...extra });
  const draftRow = { ...row("顶峰"), status: "draft" };
  const created = (details = { ...none, variants: ["高峰"] }) => ({ ...waiting("顶峰", details), revision: 1, approved: null });

  it("approves the draft row that propose-drafts created from the same plan", () => {
    const { planned, blocked } = planGlossaryApprovals([fresh()], [draftRow], [created()], listed);
    expect(blocked).toEqual([]);
    expect(planned).toEqual([{ term: "Peak", kind: "effect-name", creates: true, current: null, proposed: "顶峰", reason: "why", updatedAt: 10, reviewRevision: 1, currentDetails: null, details: { ...none, variants: ["高峰"] } }]);
  });

  it("refuses current: null for an approved row, a missing row, or an unlisted term", () => {
    expect(planGlossaryApprovals([fresh()], [row("峰值")], [created()], listed).blocked[0].reason).toContain("already approved");
    expect(planGlossaryApprovals([fresh()], [], [], listed).blocked[0].reason).toContain("no glossary row holds this term");
    expect(planGlossaryApprovals([fresh()], [draftRow], [created()]).blocked[0].reason).toContain("does not list");
    expect(planGlossaryApprovals([fresh()], [draftRow], [created()], [{ term: "Peak", kind: "register" }]).blocked[0].reason).toContain("the row's kind");
  });

  it("refuses when the waiting draft is not the one the plan describes", () => {
    expect(planGlossaryApprovals([fresh()], [draftRow], [{ ...created(), draft: null }], listed).blocked[0].reason).toBe("no draft is waiting on this term");
    expect(planGlossaryApprovals([fresh({ proposed: "巅峰" })], [draftRow], [created()], listed).blocked[0].reason).toContain("not the wording the plan approves");
    expect(planGlossaryApprovals([fresh()], [draftRow], [created({ ...none })], listed).blocked[0].reason).toContain("details differ");
    expect(planGlossaryApprovals([fresh()], [draftRow], [{ ...created(), approved: { target: "峰值" } }], listed).blocked[0].reason).toContain("not new");
  });
});
