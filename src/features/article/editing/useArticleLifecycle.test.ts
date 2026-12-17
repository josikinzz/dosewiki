// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { SubstanceArticle } from "@/schema";
import { restoreChanges, revisionChanges, useArticleLifecycle, type ArticleRevision } from "./useArticleLifecycle";
import { resetPreviewField } from "./articlePreviewFields";

const first = { min: 1, max: 2, unit: "test" };
const second = { min: 3, max: 4, unit: "test" };
const edited = { min: 5, max: 6, unit: "test" };
const article = {
  slug: "example", summary: "Original",
  dosage: { routes: [{ route: "Oral", dose_ranges: { light: first } }, { route: "Intranasal", dose_ranges: { light: second } }] },
  duration: { routes: [{ route: "Oral", stages: { peak: first } }, { route: "Intranasal", stages: { peak: second } }] },
  tolerance: { cross_tolerance: ["A"] },
  legality: { international: ["A"] },
} as unknown as SubstanceArticle;

async function setup() {
  const read = () => Response.json({ article, baseHash: "original", draft: null, history: [] });
  const request = vi.fn().mockResolvedValueOnce(read());
  vi.stubGlobal("fetch", request);
  const { result } = renderHook(() => useArticleLifecycle("example", article, true));
  await waitFor(() => expect(result.current.ready).toBe(true));
  return { result, request, read };
}

afterEach(() => { vi.unstubAllGlobals(); });

it("compares and resets by route identity after independent dosage and duration reordering", async () => {
  const { result, request } = await setup();
  const reordered = {
    ...article,
    dosage: { ...article.dosage, routes: [...article.dosage.routes].reverse() },
    duration: { ...article.duration, routes: [...article.duration.routes].reverse() },
  };
  act(() => result.current.preview(reordered, true));
  for (const path of ["dosage.routes[0].dose_ranges.light", "duration.routes[0].stages.peak"]) {
    expect(result.current.isFieldChanged(path)).toBe(false);
    await act(async () => { await result.current.commit(path, edited, second); });
    expect(result.current.isFieldChanged(path)).toBe(true);
    expect(() => result.current.resetField(path, first)).toThrow(/changed since/);
    act(() => result.current.resetField(path, edited));
    expect(result.current.article).toEqual(reordered);
    expect(result.current.isFieldChanged(path)).toBe(false);
  }
  expect(request).toHaveBeenCalledOnce();
});

it("never borrows another route's values for an added route", () => {
  const route = { ...article.duration.routes[0], route: "New route", stages: { ...article.duration.routes[0].stages, peak: edited } };
  const preview = { ...article, duration: { routes: [route] } };
  const reset = resetPreviewField(preview, article, "duration.routes[0].stages.peak", edited);
  expect(reset.duration.routes[0].stages.peak).toEqual({ min: null, max: null, unit: "" });
});

it("undoes a list addition by removing just that entry and preserves the prior snapshot", async () => {
  const { result } = await setup();
  const preview = { ...article,
    tolerance: { ...article.tolerance, cross_tolerance: ["A", "B"] },
    legality: { ...article.legality, international: ["A", "B"] },
  };
  act(() => result.current.preview(preview, true));
  for (const path of ["tolerance.cross_tolerance[1]", "legality.international[1]"]) {
    expect(() => result.current.resetField(path, "stale")).toThrow(/changed since/);
    act(() => result.current.resetField(path, "B"));
    expect(result.current.isFieldChanged(path)).toBe(false);
  }
  expect(result.current.article).toEqual(article);
  act(() => result.current.travel("past"));
  expect(result.current.article.legality.international).toEqual(["A", "B"]);
  expect(preview.tolerance.cross_tolerance).toEqual(["A", "B"]);
});

it("preserves redo through a clean preview but clears it on discard at the saved object", async () => {
  const { result } = await setup();
  await act(async () => { await result.current.commit("summary", "A", "Original"); });
  act(() => result.current.travel("past"));
  act(() => result.current.preview(result.current.article));
  expect(result.current.canRedo).toBe(true);
  act(() => result.current.discardLocal());
  expect(result.current.canRedo).toBe(false);
  act(() => result.current.travel("future"));
  expect(result.current.article.summary).toBe("Original");
});

it("keeps the collected section and earlier inline edits undoable after refusal, clearing history on save", async () => {
  const { result, request, read } = await setup();
  await act(async () => { await result.current.commit("summary", "A", "Original"); });
  const candidate = { ...result.current.article, summary: "B" };
  request.mockResolvedValueOnce(Response.json({ code: "DATA_WRITES_FROZEN", error: "Paused" }, { status: 503 }));
  await act(async () => {
    await expect(result.current.act("saveDraft", "", undefined, candidate)).rejects.toThrow("Paused");
  });
  expect(result.current.article.summary).toBe("B");
  act(() => result.current.preview({ ...candidate }, true));
  act(() => result.current.travel("past"));
  expect(result.current.article.summary).toBe("A");
  act(() => result.current.travel("past"));
  expect(result.current.article.summary).toBe("Original");
  act(() => result.current.travel("future"));
  request.mockResolvedValueOnce(Response.json({ draftVersion: 1 })).mockResolvedValueOnce(read());
  await act(async () => { await result.current.act("saveDraft"); });
  expect(result.current.canUndo).toBe(false);
  expect(result.current.canRedo).toBe(false);
});

const latest = {
  ...article, title: "Latest title", summary: "Latest summary",
  tolerance: { cross_tolerance: ["A", "C"] },
} as unknown as SubstanceArticle;
const staleDraft = { ...article, summary: "Draft summary" } as unknown as SubstanceArticle;

async function setupStale(base: { status: "exact" | "unknown"; article: SubstanceArticle | null }, live = latest) {
  const read = () => Response.json({
    article: live, baseHash: "latest", history: [], draftVersion: 2,
    draft: { article: staleDraft, baseHash: "stale", version: 2 },
    draftBaseHash: "stale", draftBaseStatus: base.status, draftBaseArticle: base.article,
  });
  const request = vi.fn().mockResolvedValueOnce(read()).mockResolvedValueOnce(read());
  vi.stubGlobal("fetch", request);
  const { result } = renderHook(() => useArticleLifecycle("example", article, true));
  await waitFor(() => expect(result.current.ready).toBe(true));
  return { result, request };
}

it("never merges an unknown-base draft onto the latest article as if the latest were its base", async () => {
  const { result, request } = await setupStale({ status: "unknown", article: null });
  expect(result.current.baseUnknown).toBe(true);
  expect(result.current.draftBaseStatus).toBe("unknown");
  await act(async () => { await result.current.refresh(); });
  expect(String(request.mock.calls[1][0])).toContain("baseHash=stale");
  const merge = result.current.merge!;
  expect(merge.baseUnknown).toBe(true);
  expect(merge.mine).toEqual([]);
  expect(merge.unresolved).toEqual([]);
  expect(merge.conflicts.map((conflict) => conflict.path).sort()).toEqual(["summary", "title", "tolerance"]);
  expect(result.current.recoveryFields.sort()).toEqual(["summary", "title", "tolerance"]);
  act(() => result.current.reconcile(true));
  expect(result.current.article).toEqual(latest);
});

it("re-applies only the selected fields of an unknown-base draft onto the latest article and its revision", async () => {
  const { result, request } = await setupStale({ status: "unknown", article: null });
  await act(async () => { await result.current.refresh(); });
  act(() => result.current.applySelectedRecoveryFields(["summary"]));
  expect(result.current.article).toEqual({ ...latest, summary: "Draft summary" });
  expect(result.current.baseUnknown).toBe(false);
  request.mockResolvedValueOnce(Response.json({ draftVersion: 3 })).mockResolvedValueOnce(Response.json({ history: [] }));
  await act(async () => { await result.current.act("saveDraft"); });
  expect(JSON.parse(request.mock.calls[2][1].body)).toMatchObject({ action: "saveDraft", baseHash: "latest", article: { summary: "Draft summary", title: "Latest title" } });
});

it("discards the saved draft from recovery and starts from the latest published article", async () => {
  const { result, request } = await setupStale({ status: "unknown", article: null });
  await act(async () => { await result.current.refresh(); });
  request
    .mockResolvedValueOnce(Response.json({ discarded: true, draft: null, draftVersion: 3, baseHash: "latest" }))
    .mockResolvedValueOnce(Response.json({ article: latest, baseHash: "latest", draft: null, draftVersion: 3, history: [], draftBaseHash: "latest", draftBaseStatus: "current", draftBaseArticle: null }));
  await act(async () => { await result.current.discardSavedDraft(); });
  expect(JSON.parse(request.mock.calls[2][1].body)).toMatchObject({ action: "discardDraft", baseHash: "latest", draftVersion: 2 });
  expect(result.current.recovery).toBeNull();
  expect(result.current.hasDraft).toBe(false);
  expect(result.current.article).toEqual(latest);
  expect(result.current.baseUnknown).toBe(false);
});

it("merges against the exact base the server found, keeping only the editor's own change", async () => {
  const live = { ...latest, summary: article.summary } as unknown as SubstanceArticle;
  const { result } = await setupStale({ status: "exact", article }, live);
  expect(result.current.baseUnknown).toBe(false);
  await act(async () => { await result.current.refresh(); });
  const merge = result.current.merge!;
  expect(merge.baseUnknown).toBeUndefined();
  expect(merge.mine.map((change) => change.path)).toEqual(["summary"]);
  expect(merge.theirs.map((change) => change.path)).toEqual(expect.arrayContaining(["title", "tolerance.cross_tolerance"]));
  expect(merge.conflicts).toEqual([]);
  act(() => result.current.reconcile(true));
  expect(result.current.article).toEqual({ ...live, summary: "Draft summary" });
});

it("reads revision changes from the slim payload and from legacy whole articles, and reverses them for restore", () => {
  const revision = { revisionId: "r", actorEmail: "a@example.test", createdAt: "", summary: "", baseHash: "b", resultHash: "c" };
  const slim: ArticleRevision = { ...revision, changes: [{ path: "summary", before: "Original", after: "Edited" }] };
  const legacy: ArticleRevision = { ...revision, before: article, after: { ...article, summary: "Edited" } };
  expect(revisionChanges(slim)).toEqual([{ path: "summary", before: "Original", after: "Edited" }]);
  expect(revisionChanges(legacy)).toEqual(revisionChanges(slim));
  expect(restoreChanges(slim)).toEqual([{ path: "summary", before: "Edited", after: "Original" }]);
});
