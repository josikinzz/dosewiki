// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { QueueTab } from "./QueueTab";
import { describeDrift, targetDrift, type ProposalDetail } from "./queueModel";

vi.setConfig({ testTimeout: 15_000 });

const proposal: ProposalDetail = {
  _id: "first",
  summary: "Update references",
  proposerName: "Pat",
  isAuthor: false,
  createdAt: "2026-09-02T00:00:00Z",
  updatedAt: "2026-09-02T00:00:00Z",
  status: "submitted",
  targets: [
    { kind: "article", key: "ketamine", baseHash: "a" },
    { kind: "indexLayout", key: "chemical", baseHash: "b" },
  ],
  liveHashes: [
    { kind: "article", key: "ketamine", hash: "new" },
    { kind: "indexLayout", key: "chemical", hash: "b" },
  ],
  comparisonMode: "submitted",
  articlePatches: [{ slug: "ketamine", changes: [{ path: "summary", before: "Former", after: "Revised" }] }],
  diff: "# article: ketamine / summary\n-Former\n+Revised\n# indexLayout: chemical / version\n-120\n+121",
  comments: [],
};
const second = { ...proposal, _id: "second", summary: "Improve the index" };
const scroll = vi.fn();
const originalScroll = HTMLElement.prototype.scrollIntoView;

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = scroll.mockReset();
});

afterEach(() => {
  cleanup();
  HTMLElement.prototype.scrollIntoView = originalScroll;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

function renderQueue(records: ProposalDetail[], canApprove = true) {
  const user = userEvent.setup();
  const fetch = vi.fn(async (url: string) => {
    if (url === "/api/dev/proposals") return Response.json({ proposals: records.map((row) => ({ ...row, commentCount: 0 })) });
    if (url === "/api/dev/inbox/claims") return Response.json({ claims: [] });
    if (url === "/api/dev/review-recommendations") return Response.json({ recommendations: [] });
    const detail = records.find((record) => url === `/api/dev/proposals/${record._id}`);
    if (detail) return Response.json({ proposal: detail });
    throw new Error(`Unexpected URL: ${url}`);
  });
  vi.stubGlobal("fetch", fetch);
  render(<QueueTab viewerRole={canApprove ? "admin" : "editor"} canApprove={canApprove} onLoadIntoEditor={vi.fn()} />);
  return { user, fetch };
}

const row = (name: RegExp) => screen.findByRole("button", { name });
const heading = (name: string) => screen.findByRole("heading", { name });
const recheck = "Recheck and publish if unchanged";

describe("proposal navigation", () => {
  it("focuses and describes the new heading after keyboard movement, without jumping on refresh", async () => {
    const { user } = renderQueue([proposal, second]);
    await user.click(await row(/Improve the index/));
    const pane = await screen.findByRole("region", { name: "Review: Improve the index" });
    expect(await heading(second.summary)).toHaveFocus();
    vi.spyOn(pane, "getBoundingClientRect").mockReturnValue(new DOMRect(0, -620, 600, 1200));
    await user.keyboard("k");
    const title = await heading(proposal.summary);
    expect(title).toHaveFocus();
    expect(title).toHaveAccessibleDescription("Proposal 1 of 2");
    expect(scroll.mock.contexts).toEqual([pane]);
    expect(pane.querySelector("header")).toContainElement(screen.getByRole("button", { name: "Claim" }));
    await user.click(await row(/Go to decision/));
    expect(document.activeElement).toHaveAttribute("aria-label", "Decision");
    await user.click(await row(/View changes/));
    expect(await heading("What changed")).toHaveFocus();
    expect(scroll.mock.contexts[scroll.mock.contexts.length - 1]).toBe(await heading("What changed"));
    scroll.mockClear();
    const refresh = await row(/^Refresh$/);
    await user.click(refresh);
    expect(scroll).not.toHaveBeenCalled();
    expect(title).not.toHaveFocus();
    await user.keyboard("j");
    expect(await heading(second.summary)).toHaveFocus();
  });

  it("keeps a signed review date without a note and offers search when the selected row is filtered out", async () => {
    const { user } = renderQueue([{
      ...proposal, status: "rejected", reviewerName: "Lee", reviewedAt: "2026-10-01T00:00:00Z",
      targets: [{ kind: "writing", key: "guide", baseHash: "base" }],
    }, second]);
    await user.click(await row(/Update references/));
    await heading(proposal.summary);
    expect(screen.getByText("Reviewed")).toBeVisible();
    expect(screen.getByText(/Use this feedback and comparison/)).toBeVisible();
    const search = screen.getByRole("searchbox", { name: "Search proposals" });
    await user.type(search, "Improve");
    await user.click(await row(/Back to list/));
    expect(search).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(await row(/^Update references/)).toHaveAttribute("aria-current", "true");
  });

  it("returns to the selected row and reopens it with the same draft and no extra request", async () => {
    const revision: ProposalDetail = {
      ...proposal, isAuthor: true, status: "changes_requested", conflictReason: "The live record changed.",
      reviewNotes: "Please revise the references.", reviewerName: "Lee", reviewedAt: "2026-10-01T00:00:00Z",
    };
    const { user, fetch } = renderQueue([revision], false);
    const button = await row(/Update references/);
    await user.click(button);
    const title = await heading(proposal.summary);
    const [article, index] = screen.getAllByTestId("proposal-target");
    expect(article).toHaveTextContent(/Article.*ketamine.*Currently differs from submission/);
    expect(index).toHaveTextContent(/Index layout.*chemical.*Currently matches submission/);
    expect(screen.getByText("The live record changed.")).toBeVisible();
    expect(screen.getByText("Please revise the references.")).toBeVisible();
    expect(screen.getAllByText(/Lee,/)).toHaveLength(1);
    expect(screen.queryByText("Reviewed")).toBeNull();
    expect(screen.getByText(/My pending includes/)).toBeVisible();
    expect(screen.queryByRole("button", { name: /Reject|Approve|Claim|Recheck/ })).toBeNull();
    await user.type(screen.getByLabelText("Add a comment"), "Local draft");
    await user.click(await row(/Back to list/));
    expect(button).toHaveFocus();
    expect(scroll.mock.contexts[scroll.mock.contexts.length - 1]).toBe(button);
    const pane = screen.getByRole("region", { name: "Review: Update references" });
    vi.spyOn(pane, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 650, 300, 1100));
    await user.click(button);
    expect(title).toHaveFocus();
    expect(scroll.mock.contexts[scroll.mock.contexts.length - 1]).toBe(pane);
    expect(fetch.mock.calls.filter(([url]) => url.endsWith("/first"))).toHaveLength(1);
    expect(screen.getByLabelText("Add a comment")).toHaveValue("Local draft");
    expect(screen.getByRole("button", { name: "Load into editor" })).toBeVisible();
  });
});

describe("proposal decisions", () => {
  it("gives both recheck outcomes before the button and in the click and shortcut confirmations", async () => {
    const { user } = renderQueue([proposal]);
    await user.click(await row(/Update references/));
    const button = await screen.findByRole("button", { name: recheck });
    const warning = screen.getByText(/If both items match the versions used for this proposal, both publish. If either differs, nothing publishes and the proposal goes back for revision/);
    expect(button).toHaveAccessibleDescription(warning.textContent!);
    expect(warning.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId("article-change")).toHaveTextContent("Former to Revised");
    expect(screen.getByText("Index layout · chemical · version")).toBeVisible();
    expect(screen.getByText("120")).toBeVisible();
    expect(screen.getByText("121")).toBeVisible();
    for (const open of [() => user.click(button), () => user.keyboard("a")]) {
      await open();
      const dialog = await screen.findByRole("dialog");
      expect(dialog).toHaveTextContent(warning.textContent!);
      expect(dialog).toHaveTextContent("2 affected items");
      expect(dialog).toHaveTextContent("Article ketamine (changed since submission)");
      expect(dialog).toHaveTextContent("Index layout chemical");
      expect(within(dialog).getByRole("button", { name: recheck })).toBeEnabled();
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    }
  });

  it("preserves the standard approval path for matching content", async () => {
    const { user } = renderQueue([{ ...proposal, liveHashes: proposal.targets.map(({ kind, key, baseHash }) => ({ kind, key, hash: baseHash })) }]);
    await user.click(await row(/Update references/));
    await user.click(await row(/Approve and apply/));
    const dialog = await screen.findByRole("dialog", { name: "Apply to production?" });
    expect(dialog).toHaveTextContent("Publishes 2 items");
    expect(dialog).toHaveTextContent("The server checks every item again");
  });

  it.each([true, false])("identifies an irreversible rejection with the submitted note and Cancel focused (own = %s)", async (own) => {
    const { user } = renderQueue([{ ...proposal, isAuthor: own }]);
    await user.click(await row(/Update references/));
    await heading(proposal.summary);
    await user.keyboard("r");
    const field = screen.getByLabelText("Rejection note");
    expect(field).toHaveFocus();
    await user.type(field, "Check  this.{Enter}Include sources.");
    await user.click(await row(/^Reject$/));
    const dialog = await screen.findByRole("dialog", { name: "Reject this proposal?" });
    expect(dialog).toHaveTextContent("“Update references” by Pat");
    expect(dialog).toHaveTextContent(own ? "withdraws it permanently" : "closes the proposal permanently");
    expect(dialog).toHaveTextContent("Article ketamine");
    expect(dialog).toHaveTextContent("Index layout chemical");
    expect(dialog.querySelector("blockquote")?.textContent).toBe("Check  this.\nInclude sources.");
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(within(dialog).getByRole("button", { name: "Reject proposal" })).toBeEnabled();
  });

  it.each([{ isAuthor: true }, { comparisonMode: "unavailable" as const }, { diff: "" }])("keeps approval blocked for %o", async (override) => {
    const { user } = renderQueue([{ ...proposal, ...override }]);
    await user.click(await row(/Update references/));
    expect(await row(/Approve and apply/)).toBeDisabled();
    await user.keyboard("a");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("uses the correct condition for one or more than two targets", () => {
    const targets = targetDrift(proposal);
    expect(describeDrift(targets.slice(0, 1))).toContain("If the item matches");
    expect(describeDrift([...targets, targets[1]])).toContain("If any differ, nothing publishes");
  });
});
