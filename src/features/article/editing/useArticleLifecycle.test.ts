// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { SubstanceArticle } from "@/schema";
import { useArticleLifecycle } from "./useArticleLifecycle";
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
