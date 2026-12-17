// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as rail from "@/features/dev/pages/useDevRailBadges";

import { articleFeedbackAdapter } from "./articleFeedbackAdapter";
import { pageLocally } from "./feedbackQueueModel";
import { FeedbackTab } from "./FeedbackTab";
import { siteFeedbackAdapter } from "./siteFeedbackAdapter";

vi.setConfig({ testTimeout: 15_000 });

type Report = Awaited<ReturnType<typeof articleFeedbackAdapter.transition>>;
const actor = "editor@example.org";
const at = "2026-11-01T10:00:00Z";
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const heading = (name: string) => screen.getByRole("heading", { name });

function report(title: string, status: Report["status"] = "new"): Report {
  return {
    id: title.toLowerCase(), substance_slug: title.toLowerCase(), substance_title: title,
    status, created_at: at, category: "source", importance: "normal", details: `Report for ${title}`,
    honeypot_triggered: false, contact_email: "reader@example.org",
  };
}

function viewport(narrow: boolean) {
  const media = Object.assign(new EventTarget(), { matches: narrow });
  vi.stubGlobal("matchMedia", (query: string) =>
    query.includes("width") ? media : Object.assign(new EventTarget(), { matches: false }),
  );
  return (matches: boolean) => act(() => {
    media.matches = matches;
    media.dispatchEvent(new Event("change"));
  });
}

async function openQueue(rows = [report("Tramadol"), report("Mescaline")], initialId?: string) {
  vi.spyOn(articleFeedbackAdapter, "fetchPage").mockImplementation(async (query) => pageLocally(rows, query));
  const transition = vi.spyOn(articleFeedbackAdapter, "transition").mockImplementation(async (id, { status, note }) => {
    const index = rows.findIndex((row) => row.id === id);
    const row = rows[index];
    const entry = { from: row.status, to: status, note, actor, at };
    rows[index] = { ...row, status, decision_log: [...(row.decision_log ?? []), entry] };
    return rows[index];
  });
  const user = userEvent.setup();
  render(<FeedbackTab actorEmail={actor} initialId={initialId} />);
  await screen.findByRole("listbox", { name: "Feedback queue" });
  return { transition, user };
}

const scroll = vi.fn();
const originalScroll = HTMLElement.prototype.scrollIntoView;

beforeEach(() => {
  viewport(false);
  HTMLElement.prototype.scrollIntoView = scroll;
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  vi.spyOn(rail, "useDevRailBadgeParts").mockReturnValue({ article: 4, site: 3 });
  vi.spyOn(rail, "invalidateDevRailBadge").mockImplementation(() => {});
  vi.stubGlobal("fetch", async () => Response.json({ corrections: [], candidates: { proposals: [], revisions: [] } }));
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/dev/article-feedback");
  HTMLElement.prototype.scrollIntoView = originalScroll;
  scroll.mockClear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Reader suggestions", () => {
  it("shows both passages as plain text and opens the relevant English section for a human correction", async () => {
    const row = report("Example");
    row.details = [
      "Suggested edit · en · Summary",
      'Summary (summary)\nOriginal: "Original\u2028phrase"\nSuggested: "<b>New\u2029phrase</b>"',
      "Reader note: My explanation",
      "Source version: " + "a".repeat(64),
    ].join("\n\n");
    const { transition } = await openQueue([row]);
    expect(await screen.findByText("Original phrase")).toBeVisible();
    expect(screen.getByText("<b>New phrase</b>")).toBeVisible();
    expect(screen.getByLabelText("Section to correct")).toHaveValue("summary");
    expect(transition).not.toHaveBeenCalled();
  });
});

describe("Feedback review shortcuts", () => {
  it("requires an open report on a narrow screen, including after Back", async () => {
    viewport(true);
    const { transition, user } = await openQueue();
    expect(screen.queryByRole("button", { name: "Resolve" })).toBeNull();
    await user.keyboard("ars");
    expect(transition).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.keyboard("j");
    expect(heading("Tramadol")).toHaveFocus();
    await user.keyboard("j");
    expect(heading("Mescaline")).toHaveFocus();
    await user.click(button("Back to list"));
    expect(screen.getByRole("listbox")).toHaveFocus();
    await user.keyboard("arsu");
    expect(transition).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.keyboard("n");
    expect(heading("Tramadol")).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Review note" })).toHaveFocus();
    await user.keyboard("a");
    expect(transition).not.toHaveBeenCalled();
  });

  it("opens the first note directly and guards the draft on Back", async () => {
    viewport(true);
    const { user } = await openQueue();
    await user.keyboard("nDraft");
    expect(screen.getByRole("textbox", { name: "Review note" })).toHaveValue("Draft");
    await user.click(button("Back to list"));
    await user.click(button("Keep editing"));
    expect(screen.getByRole("textbox", { name: "Review note" })).toHaveValue("Draft");
    await user.click(button("Back to list"));
    await user.click(button("Discard changes"));
    expect(screen.queryByRole("heading", { name: "Tramadol" })).toBeNull();
  });

  it("drops the implicit desktop preview on resize and restores desktop shortcuts when wide", async () => {
    const resize = viewport(false);
    const { transition, user } = await openQueue();
    expect(heading("Tramadol")).toBeVisible();
    resize(true);
    await user.keyboard("ars");
    expect(transition).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    resize(false);
    await user.keyboard("j");
    expect(heading("Mescaline")).toBeVisible();
    resize(true);
    await user.keyboard("a");
    expect(transition).toHaveBeenCalledWith("mescaline", { status: "resolved" });
    expect(heading("Tramadol")).toBeVisible();
    await user.click(button("Back to list"));
    await user.keyboard("au");
    expect(transition).toHaveBeenCalledTimes(1);
  });

  it("keeps linked reports actionable and advances on completion", async () => {
    viewport(true);
    const { transition, user } = await openQueue(undefined, "tramadol");
    await user.keyboard("a");
    expect(transition).toHaveBeenCalledWith("tramadol", { status: "resolved" });
    expect(heading("Mescaline")).toBeVisible();
    await user.keyboard("u");
    expect(transition).toHaveBeenLastCalledWith("tramadol", { status: "reviewing" });
  });
});

describe("Feedback triage", () => {
  it("saves the note on Claim and holds the report outside New until Show in Reviewing", async () => {
    const { transition, user } = await openQueue();
    expect(screen.getByText(/Claim also saves your review note/)).toBeVisible();
    const note = screen.getByRole("textbox", { name: "Review note" });
    await user.type(note, "  Checking the source  ");
    await user.click(button("Claim"));
    expect(transition).toHaveBeenCalledWith("tramadol", { status: "reviewing", note: "Checking the source" });
    expect(await screen.findByText("You claimed Tramadol. It’s now in Reviewing.")).toBeVisible();
    expect(note).toHaveValue("");
    expect(screen.getByText("Checking the source")).toBeVisible();
    expect(screen.getByText(/The list shows new feedback/)).toBeVisible();
    expect(within(screen.getByRole("listbox")).getByRole("option")).toHaveTextContent("Mescaline");
    expect(button(/^New\b/)).toHaveAttribute("aria-pressed", "true");
    await user.click(button("Show in Reviewing"));
    expect(await screen.findByRole("option", { name: /Tramadol/, selected: true })).toBeVisible();
    expect(button(/^Reviewing\b/)).toHaveAttribute("aria-pressed", "true");
    expect(heading("Tramadol")).toBeVisible();
    expect(button("Release")).toBeEnabled();
  });

  it("offers the next new report and keeps the last claimed report when New empties", async () => {
    viewport(true);
    const { user } = await openQueue();
    await user.keyboard("j");
    await user.click(button("Claim"));
    await user.click(button("Next new"));
    expect(heading("Mescaline")).toHaveFocus();
    await user.click(button("Claim"));
    expect(heading("Mescaline")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Next new" })).toBeNull();
    expect(button("Show in Reviewing")).toBeEnabled();
    await user.click(button("Back to list"));
    expect(screen.getByRole("searchbox")).toHaveFocus();
  });

  it("advances from the claimed report’s original position once resolved", async () => {
    const { user, transition } = await openQueue([report("First"), report("Middle"), report("Last")]);
    await user.keyboard("j");
    await user.click(button("Claim"));
    expect(heading("Middle")).toBeVisible();
    await user.keyboard("a");
    expect(transition).toHaveBeenLastCalledWith("middle", { status: "resolved" });
    expect(heading("Last")).toBeVisible();
    expect(button("Undo")).toBeEnabled();
  });

  it("keeps the unsaved note and report when Claim fails", async () => {
    const { user, transition } = await openQueue();
    transition.mockRejectedValueOnce(new Error("Claim failed"));
    await user.type(screen.getByRole("textbox", { name: "Review note" }), "Check source");
    await user.click(button("Claim"));
    expect(await screen.findByText("Claim failed")).toBeVisible();
    expect(heading("Tramadol")).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Review note" })).toHaveValue("Check source");
    expect(button("Claim")).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Show in Reviewing" })).toBeNull();
  });

  it("focuses the article sections with their counts and leaves resolution independent", async () => {
    const first = report("Tramadol");
    first.decision_log = [
      { at, actor, to: "new", linked_change: { kind: "proposal", id: "abc" } },
      { at, actor, to: "new", note: "Waiting for a source" },
    ];
    const { user, transition } = await openQueue([first, report("Mescaline")]);
    expect(await screen.findByText(/Linking a change leaves this report open/)).toBeVisible();
    for (const [name, count] of [["Correction", 1], ["Decision log", 2]] as const) {
      await user.click(screen.getByRole("link", { name: `${name} (${count})` }));
      const section = screen.getByRole("group", { name });
      expect(section).toHaveFocus();
      expect(scroll).toHaveBeenLastCalledWith({ block: "start" });
      expect(scroll.mock.contexts[scroll.mock.contexts.length - 1]).toBe(section);
    }
    await user.keyboard("j");
    expect(screen.getByRole("link", { name: "Correction (0)" })).toBeVisible();
    await user.keyboard("a");
    expect(transition).toHaveBeenCalledWith("mescaline", { status: "resolved" });
    expect(heading("Tramadol")).toBeVisible();
  });

  it("labels unresolved source totals, groups statuses and keeps the selected filter across sources", async () => {
    const { user } = await openQueue([
      report("Tramadol"), report("Mescaline"), report("A", "reviewing"), report("B", "reviewing"),
      report("C", "resolved"), report("D", "spam"), report("E", "rejected"), report("F", "resolved"),
    ]);
    expect(button("Article, 4 unresolved")).toHaveAttribute("aria-pressed", "true");
    const open = within(screen.getByRole("group", { name: "Unresolved feedback" }));
    expect(open.getAllByRole("button").map((item) => item.textContent)).toEqual(["Unresolved, 4", "New, 2", "Reviewing, 2"]);
    expect(button(/^All\b/)).toHaveTextContent("All, 8");
    const closed = within(screen.getByRole("group", { name: "Closed feedback" }));
    expect(closed.getAllByRole("button")).toHaveLength(3);
    expect(screen.getByText("Importance")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "reader@example.org" })).toHaveAttribute("href", expect.stringMatching(/^mailto:/));
    await user.click(closed.getByRole("button", { name: /^Resolved/ }));
    await waitFor(() => expect(button(/^Resolved/)).toHaveAttribute("aria-pressed", "true"));
    const fetchPage = vi.spyOn(siteFeedbackAdapter, "fetchPage").mockImplementation(async (query) =>
      pageLocally([{ ...report("Site", "resolved"), category: "performance" as const }], query),
    );
    await user.click(button("Site, 3 unresolved"));
    expect(await screen.findByRole("heading", { name: "Performance" })).toBeVisible();
    expect(fetchPage).toHaveBeenCalledWith(expect.objectContaining({ status: "resolved" }));
    expect(screen.queryByRole("navigation", { name: "Report sections" })).toBeNull();
  });
});
