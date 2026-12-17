// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CitationReviewTab } from "./CitationReviewTab";
import { describeTally, tallyRows } from "./citationPaneModel";
import type { CitationEvidenceRow, CitationEvidenceSupport } from "./citationReviewModels";

vi.setConfig({ testTimeout: 15_000 });

const article = {
  slug: "one",
  title: "Article one",
  summary: "[cite:alpha] [cite:beta] [cite:missing]",
  references: [
    { id: "alpha", title: "Paper A", url: "https://example.org/paper-a" },
    { id: "beta", title: "Paper B", doi: "10.1000/abc" },
    { id: "bad", title: "Unsafe", url: "javascript:alert(1)" },
  ],
};
const hydration = { requestArticle: vi.fn(), isArticleHydrated: () => true };
vi.mock("../../context/DevModeContext", () => ({
  useDevMode: () => ({ articles: [article], articleHydration: hydration }),
}));
vi.mock("@/data/SubstanceIndexProvider", () => ({ useLibrary: () => ({ allSubstanceRecords: [] }) }));
vi.mock("@/features/dev/pages/DevRailBadgeFreshness", () => ({ DevRailBadgeFreshness: () => null }));

const scroll = vi.fn();
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduced-motion") }));
  HTMLElement.prototype.scrollIntoView = scroll;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  scroll.mockClear();
  window.history.replaceState(null, "", "/");
});

function support(id: string): CitationEvidenceSupport {
  return {
    sourceId: `source-${id}`, sourceName: `Paper ${id}`, referenceId: id,
    supportingQuote: `Extract from ${id}`, rationale: "A direct measurement.",
    verifiedQuote: { sourceId: `source-${id}`, matchType: "exact", startOffset: 0, endOffset: 10 },
  };
}

function row(claimKey: string, overrides: Partial<CitationEvidenceRow> = {}): CitationEvidenceRow {
  return {
    claimKey, claimText: `Claim ${claimKey}`, fieldPath: "nested.field", section: "summary",
    status: "supported", severity: "blocking", referenceIds: ["alpha"], supports: [support("alpha")],
    updatedAt: "2026-10-01T12:00:00Z", ...overrides,
  };
}

const group = (key: string) => within(screen.getByRole("group", { name: `Evidence row: Claim ${key}` }));
const toggle = (key: string) => group(key).getByRole("button", { name: new RegExp(`^Claim ${key}`) });
const button = (name: string | RegExp) => screen.getByRole("button", { name });

async function openReview(rows = [row("A"), row("B", { section: "pharmacology" })]) {
  const user = userEvent.setup();
  const post = vi.fn(async (body: { status: CitationEvidenceRow["status"]; claimKeys: string[]; statusReason?: string }) => {
    for (const item of rows) {
      if (body.claimKeys.includes(item.claimKey)) Object.assign(item, { status: body.status, statusReason: body.statusReason });
    }
    return Response.json({ ok: true, updated: body.claimKeys.length });
  });
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const { pathname } = new URL(url, "https://example.org");
    if (pathname === "/api/citation-evidence/status") return post(JSON.parse(String(init?.body)));
    if (pathname === "/api/citation-evidence") return Response.json({ rows });
    if (pathname === "/api/dev/inbox/claims") return Response.json({ claims: [] });
    if (pathname === "/api/citation-evidence/queue") {
      return Response.json({ queue: ["one", "two"].map((slug) => ({
        slug, totalRows: rows.length, supportedCount: rows.filter((r) => r.status === "supported").length,
        approvedCount: 0, blockingNeedsSourceCount: 2, blockingNeedsReviewCount: 1, blockingRejectedCount: 1,
      })) });
    }
    throw new Error(url);
  });
  render(<CitationReviewTab />);
  await screen.findByRole("group", { name: "Evidence row: Claim A" });
  return { user, post };
}

describe("Citation decisions", () => {
  it("uses the focused expanded row after backward tabbing and ignores ambiguous or outside targets", async () => {
    const { user, post } = await openReview();
    expect(button("Approve 2 ready rows")).toBeDisabled();
    await user.keyboard("oo");
    expect(toggle("B")).toHaveFocus();
    expect(scroll).toHaveBeenCalledWith({ block: "start", behavior: "instant" });
    expect(button("Approve 2 ready rows")).toBeEnabled();
    await user.tab({ shift: true });
    expect(group("A").getByRole("button", { name: "Reject" })).toHaveFocus();
    expect(group("A").getByRole("button", { name: "Approve" })).toHaveAttribute("aria-keyshortcuts", "a");
    expect(group("B").getByRole("button", { name: "Approve" })).not.toHaveAttribute("aria-keyshortcuts");
    fireEvent.keyDown(toggle("B"), { key: "a" });
    await user.keyboard("r");
    expect(group("A").getByRole("combobox")).toHaveFocus();
    expect(group("B").queryByRole("combobox")).toBeNull();
    await user.click(button("Keep reviewing"));
    await user.click(toggle("A"));
    await user.keyboard("ar");
    expect(toggle("A")).toHaveAttribute("aria-expanded", "false");
    expect(toggle("B")).toHaveAttribute("aria-expanded", "true");
    await user.click(screen.getByRole("searchbox"));
    await user.keyboard("ar");
    expect(screen.getByRole("searchbox")).toHaveValue("ar");
    await user.tab({ shift: true });
    await user.keyboard("ar");
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(post).not.toHaveBeenCalled();
    await user.click(toggle("A"));
    await user.keyboard("a");
    await waitFor(() => expect(post).toHaveBeenCalledWith({ slug: "one", claimKeys: ["A"], status: "approved" }));
    expect(await group("A").findByRole("button", { name: "Undo" })).toBeEnabled();
  });

  it("keeps confirmation for flagged and rejected rows and for opened sets", async () => {
    const { user, post } = await openReview([
      row("A", { diagnostics: [{ severity: "error", code: "flag", message: "Review this claim" }] }),
      row("B"),
      row("C", { status: "rejected", statusReason: "Outdated paper" }),
    ]);
    await user.click(toggle("A"));
    await user.keyboard("a");
    expect(await screen.findByRole("dialog")).toHaveTextContent("Review this claim");
    await user.click(button("Cancel"));
    await user.click(toggle("C"));
    await user.keyboard("a");
    expect(await screen.findByRole("dialog")).toHaveTextContent("Outdated paper");
    await user.click(button("Cancel"));
    expect(button(/^Approve 2 in /)).toBeDisabled();
    await user.click(toggle("B"));
    await user.click(button(/^Approve 2 in /));
    expect(await screen.findByRole("dialog")).toHaveTextContent("2 ready rows");
    await user.click(button("Cancel"));
    await user.click(button("Approve 2 ready rows"));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Article one");
    expect(post).not.toHaveBeenCalled();
    await user.click(button("Approve 2 rows"));
    await waitFor(() => expect(post).toHaveBeenCalledWith({ slug: "one", claimKeys: ["A", "B"], status: "approved" }));
  });

  it("keeps a recoverable note if another editor removes the row before save", async () => {
    const rows = [row("A")];
    const { user, post } = await openReview(rows);
    await user.keyboard("or");
    await user.type(screen.getByRole("textbox"), "Check the dates");
    rows.length = 0;
    await user.click(button("Reject row"));
    expect(await screen.findByText(/Check the dates/)).toBeVisible();
    expect(post).not.toHaveBeenCalled();
    await user.click(button("Discard draft"));
    expect(screen.queryByText(/Check the dates/)).toBeNull();
  });

  it("retains a draft during a pending save, network failure, collapse and article changes, then saves once on retry", async () => {
    const { user, post } = await openReview();
    let fail!: () => void;
    post.mockImplementationOnce(() => new Promise<Response>((_, reject) => { fail = () => reject(new Error("offline")); }));
    await user.keyboard("or");
    await user.selectOptions(screen.getByRole("combobox"), "wrong_source");
    await user.type(screen.getByRole("textbox"), "Check paper B");
    await user.click(button("Reject row"));
    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    expect(screen.getByRole("textbox")).toBeDisabled();
    expect(screen.getByRole("textbox")).toHaveValue("Check paper B");
    fail();
    expect(await group("A").findByRole("alert")).toHaveTextContent("Network error");
    await user.click(toggle("A"));
    await user.click(toggle("B"));
    await user.keyboard("ar");
    expect(post).toHaveBeenCalledOnce();
    expect(button("Approve 2 ready rows")).toBeDisabled();
    await user.keyboard("j");
    await screen.findByRole("region", { name: "Review: two" });
    await screen.findByRole("group", { name: "Evidence row: Claim A" });
    await user.click(toggle("A"));
    expect(screen.queryByRole("textbox")).toBeNull();
    await user.keyboard("k");
    await screen.findByRole("group", { name: "Evidence row: Claim A" });
    await user.click(toggle("A"));
    expect(screen.getByRole("combobox")).toHaveValue("wrong_source");
    expect(screen.getByRole("textbox")).toHaveValue("Check paper B");
    await user.click(button("Retry rejection"));
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
    expect(post).toHaveBeenLastCalledWith({ slug: "one", claimKeys: ["A"], status: "rejected", statusReason: "Wrong source: Check paper B" });
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("requires rereading changed evidence and keeps the draft after a freeze or an unconfirmed write", async () => {
    const rows = [row("A")];
    const { user, post } = await openReview(rows);
    await user.keyboard("or");
    await user.type(screen.getByRole("textbox"), "Different study");
    rows[0].updatedAt = "2026-10-02T12:00:00Z";
    await user.click(button("Reject row"));
    expect(await group("A").findByRole("alert")).toHaveTextContent("Reread");
    expect(post).not.toHaveBeenCalled();
    expect(button("Retry rejection")).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: /reread/ }));
    post.mockResolvedValueOnce(Response.json({ code: "DATA_WRITES_FROZEN" }, { status: 503 }));
    await user.click(button("Retry rejection"));
    await group("A").findByText(/Writes are paused/);
    post.mockResolvedValueOnce(Response.json({ ok: true, updated: 0 }));
    await user.click(button("Retry rejection"));
    await group("A").findByText(/did not confirm/);
    expect(screen.getByRole("textbox")).toHaveValue("Different study");
    await user.click(button("Keep reviewing"));
    await user.click(button("Reject"));
    expect(screen.getByRole("textbox")).toHaveValue("");
  });
});

describe("Citation evidence", () => {
  it("counts each row once and puts rejected rows inside gaps", () => {
    const rows = [
      ...["A", "B", "C", "D"].map((key) => row(key)),
      ...["E", "F", "G"].map((key) => row(key, { status: "needs_source", supports: [] })),
      row("H", { status: "rejected" }), row("I", { status: "needs_review", severity: "non_blocking" }),
      row("J", { status: "approved" }),
    ];
    expect(describeTally(tallyRows(rows))).toBe("10 rows · 4 ready · 5 gaps (1 rejected) · 1 accepted");
  });

  it("labels unverified text in both views and jumps to gaps and marker diagnostics", async () => {
    const { user } = await openReview([
      row("A", { status: "needs_review", supports: [], supportingSnippet: "175 minutes" }),
      row("B", { supports: [{ ...support("beta"), verifiedQuote: null }] }),
      row("C", { supports: [{ ...support("bad"), verifiedQuote: support("alpha").verifiedQuote }] }),
    ]);
    expect(screen.getAllByText("4 blocking gaps")).toHaveLength(2);
    expect(toggle("A")).toHaveAccessibleName(/Required.*Unverified snippet 175 minutes/);
    expect(toggle("B")).toHaveAccessibleName(/Unverified snippet Extract from beta/);
    expect(toggle("C")).toHaveAccessibleName(/Unverified snippet Extract from bad/);
    await user.click(button("First blocking gap"));
    expect(toggle("A")).toHaveFocus();
    expect(group("A").getByText("175 minutes").closest("blockquote")).toBeNull();
    expect(group("A").getByRole("button", { name: "Approve" })).toBeDisabled();
    await user.click(toggle("B"));
    expect(group("B").getByText("Unverified snippet")).toBeVisible();
    expect(group("B").queryByText(/Exact match/)).toBeNull();
    await user.click(button(/^\d+ marker warnings?$/));
    expect(button(/^Markers in the article text/)).toHaveAttribute("aria-expanded", "true");
    expect(button(/^Markers in the article text/)).toHaveFocus();
  });

  it("links each source by reference ID and offers copy for unsafe or missing URLs", async () => {
    const { user } = await openReview([row("A", { supports: ["alpha", "beta", "bad", "unknown"].map(support) })]);
    const copy = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    await user.click(toggle("A"));
    const figures = screen.getAllByRole("figure");
    expect(figures).toHaveLength(4);
    expect(within(figures[0]).getByRole("link")).toHaveAttribute("href", "https://example.org/paper-a");
    expect(within(figures[1]).getByRole("link")).toHaveAttribute("href", "https://doi.org/10.1000/abc");
    expect(within(figures[1]).getByRole("link")).toHaveAttribute("target", "_blank");
    expect(within(figures[2]).queryByRole("link")).toBeNull();
    await user.click(within(figures[3]).getByRole("button", { name: /Copy reference/ }));
    expect(copy).toHaveBeenCalledWith("Paper unknown · unknown · source-unknown");
    expect(toggle("A")).toHaveAttribute("aria-expanded", "true");
    expect(group("A").getByText("Extract from alpha").closest("blockquote")).not.toBeNull();
    expect(group("A").getByText("Field: nested.field")).not.toBeVisible();
  });
});
