import { describe, expect, it } from "vitest";
import { batchSignOffCandidates, offerBatchSignOff, reviewAction } from "./reviewDockModel";

const ready = { available: true, saving: false } as const;

describe("reviewAction on a changed article", () => {
  it("lets an admin confirm a stale article at once", () => {
    expect(reviewAction({ ...ready, status: "stale", canSignOff: true, recommendation: null }))
      .toEqual({ kind: "sign", label: "Confirm reviewed" });
  });

  it("lets an editor recommend a stale article at once, never sign it", () => {
    expect(reviewAction({ ...ready, status: "stale", canSignOff: false, recommendation: "none" }))
      .toMatchObject({ kind: "recommend", label: "Recommend as reviewed" });
    expect(reviewAction({ ...ready, status: "stale", canSignOff: false, recommendation: "stale" }))
      .toMatchObject({ kind: "recommend", label: "Recommend again" });
  });

  it("gives an editor without a recommendation state no decision", () => {
    expect(reviewAction({ ...ready, status: "stale", canSignOff: false, recommendation: null }).kind).toBe("unavailable");
  });

  it("still blocks every decision without a verified revision or while saving", () => {
    expect(reviewAction({ status: "stale", canSignOff: true, recommendation: null, available: false, saving: false }))
      .toMatchObject({ kind: "unavailable", disabled: true });
    expect(reviewAction({ status: "stale", canSignOff: true, recommendation: null, available: true, saving: true }))
      .toMatchObject({ kind: "saving", disabled: true });
  });
});

describe("batch sign-off scope", () => {
  const entries = [
    { slug: "a", name: "A", status: "stale", publishedRevision: "v2" },
    { slug: "b", name: "B", status: "needed", publishedRevision: "v1" },
    { slug: "c", name: "C", status: "unverified", publishedRevision: "v1" },
    { slug: "d", name: "D", status: "in_progress", publishedRevision: "v1" },
    { slug: "e", name: "E", status: "completed", publishedRevision: "v1" },
    { slug: "f", name: "F", status: "needed" },
  ] as const;

  it("only takes waiting articles with a verified published revision, never held ones", () => {
    expect(batchSignOffCandidates(entries).map((entry) => entry.slug)).toEqual(["a", "b", "c"]);
  });

  it("is offered only to admins, for a filtered view or a short remainder", () => {
    expect(offerBatchSignOff({ canSignOff: false, candidates: 3, visible: 3, total: 10 })).toBe(false);
    expect(offerBatchSignOff({ canSignOff: true, candidates: 0, visible: 3, total: 10 })).toBe(false);
    expect(offerBatchSignOff({ canSignOff: true, candidates: 80, visible: 90, total: 100 })).toBe(true);
    expect(offerBatchSignOff({ canSignOff: true, candidates: 12, visible: 100, total: 100 })).toBe(true);
    expect(offerBatchSignOff({ canSignOff: true, candidates: 80, visible: 100, total: 100 })).toBe(false);
  });
});
