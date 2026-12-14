// @vitest-environment jsdom

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { InboxTab } from "./InboxTab";

vi.setConfig({ testTimeout: 15_000 });

const actor = "editor@example.org";
const created = "2026-11-01T01:00:00Z";

function report(id: string) {
  return {
    id, title: `Report ${id}`, status: "submitted", created_at: created,
    author_name: "Author", substance_names: ["Example"], publish_consent: false,
    report: {
      introduction: `Introduction ${id}`,
      onset: [{ time: "12:15", description: "First impressions" }],
      peak: [{ description: "Middle" }],
      offset: [{ description: "Last impressions" }],
      conclusion: "Afterwards",
    },
  };
}

function citation(slug: string, blockingCount: number) {
  return { slug, blockingCount, totalRows: 4, approvedCount: 0, updatedAt: created };
}

function queues(overrides: Record<string, unknown> = {}) {
  const responses: Record<string, unknown> = {
    "/api/dev/inbox/claims": { claims: [] },
    "/api/trip-report-submissions/queue": { submissions: [] },
    "/api/glossary-feedback/queue": { feedback: [] },
    "/api/citation-evidence/queue": { queue: [] },
    "/api/dev/proposals": { proposals: [] },
    "/api/dev/review-recommendations": { recommendations: [] },
    ...overrides,
  };
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const { pathname } = new URL(url, "https://example.org");
    if (init?.method === "POST") {
      const { status } = JSON.parse(String(init.body));
      return Response.json({ submission: { ...report(pathname.split("/")[3]), status } });
    }
    if (pathname === "/api/article-feedback/queue" || pathname === "/api/site-feedback/queue") {
      return Response.json({
        feedback: [], nextCursor: null, counts: { new: 0, reviewing: 0, resolved: 0, rejected: 0, spam: 0 },
      });
    }
    const body = responses[pathname];
    return body ? Response.json(body) : Response.json({ error: "Read failed" }, { status: 503 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { responses, fetchMock };
}

function openInbox() {
  const user = userEvent.setup();
  render(<InboxTab actorEmail={actor} />);
  return user;
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("Inbox", () => {
  it("distinguishes total failure, partial reads and a verified empty queue", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ error: "Read failed" }, { status: 503 }));
    const user = openInbox();
    expect(await screen.findByText("Count unavailable")).toBeVisible();
    expect(screen.queryByText("0 waiting")).toBeNull();
    expect(screen.queryByText(/All clear/)).toBeNull();
    const { responses } = queues({
      "/api/citation-evidence/queue": null,
      "/api/trip-report-submissions/queue": { submissions: [report("1")] },
    });
    await user.click(button("Try again"));
    expect(await screen.findByText("1 loaded · partial")).toBeVisible();
    expect(button(/^Citations/)).not.toHaveTextContent("0");
    responses["/api/trip-report-submissions/queue"] = { submissions: [] };
    await user.click(button("Refresh"));
    expect(await screen.findByText("0 loaded · partial")).toBeVisible();
    expect(screen.queryByText(/All clear/)).toBeNull();
    responses["/api/citation-evidence/queue"] = { queue: [] };
    await user.click(button("Try again"));
    expect(await screen.findByText(/All clear/)).toBeVisible();
    expect(button("Refresh")).toBeEnabled();
    expect(screen.queryByText(/Pick an item/)).toBeNull();
  });

  it.each([null, { claims: [{ source: "citations", item_id: "one" }] }])(
    "keeps unknown owners out of assignment counts and retries only claims (%j)",
    async (claims) => {
      const { responses, fetchMock } = queues({
        "/api/dev/inbox/claims": claims,
        "/api/citation-evidence/queue": { queue: [citation("one", 3)] },
        "/api/dev/proposals": { proposals: [{ _id: "p", summary: "Edit", targets: [], createdAt: created }] },
        "/api/dev/review-recommendations": { recommendations: [{ slug: "r", recommended_at: created }] },
        "/api/trip-report-submissions/queue": { submissions: [
          { ...report("1"), status: "reviewing", decision_log: [{ actor, at: created, to: "reviewing" }] },
          report("2"),
        ] },
      });
      const user = openInbox();
      await screen.findByText("5 waiting");
      expect(screen.getAllByText("Owner unknown")).toHaveLength(3);
      expect(button(/^Mine/)).toHaveTextContent("1");
      expect(button(/^Unassigned/)).toHaveTextContent("1");
      await user.click(button(/^Mine/));
      expect(button(/^Citations/)).toHaveTextContent("—");
      expect(button(/^Change Review/)).toHaveTextContent("—");
      await user.keyboard("j");
      expect(screen.getByText("You are reviewing this.")).toBeVisible();
      await user.click(button(/^Everyone/));
      await user.click(screen.getByRole("option", { name: /one.*High/ }));
      expect(screen.queryByText("Nobody is reviewing this yet.")).toBeNull();
      expect(screen.queryByRole("button", { name: "Claim" })).toBeNull();
      responses["/api/dev/inbox/claims"] = { claims: [{ source: "citations", item_id: "one", claimed_by: actor }] };
      fetchMock.mockClear();
      await user.click(button("Retry claims"));
      expect(await screen.findByText("You are reviewing this.")).toBeVisible();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("Owner unknown")).toBeNull();
      expect(button(/^Mine/)).toHaveTextContent("2");
      expect(button(/^Unassigned/)).toHaveTextContent("3");
    },
  );

  it("starts with blocking citations and distinguishes blocked articles from entries when hidden", async () => {
    queues({
      "/api/citation-evidence/queue": { queue: [citation("one", 3), citation("two", 0), citation("three", 1)] },
      "/api/trip-report-submissions/queue": { submissions: [report("1")] },
    });
    const user = openInbox();
    await screen.findByText("4 waiting");
    expect(button(/^All/)).toHaveTextContent("4");
    await user.keyboard("j");
    expect(screen.getByRole("heading", { name: "one" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Open in Citations" })).toBeVisible();
    await user.click(button("Hide citation reviews"));
    expect(screen.getByText("3 citation reviews hidden · 2 articles blocked")).toBeVisible();
    expect(button(/^All/)).toHaveAttribute("aria-pressed", "false");
    await user.click(button("Review citations"));
    expect(screen.getByText("3 of 4 shown")).toBeVisible();
    await user.click(button(/^All/));
    expect(screen.getByText("4 waiting")).toBeVisible();
    await user.click(button("Hide citation reviews"));
    await user.click(button(/^All/));
    expect(screen.getByText("4 waiting")).toBeVisible();
  });

  it.each(["button", "shortcut"])("shows the narrative before the note and records acceptance via %s", async (action) => {
    const { fetchMock } = queues({
      "/api/trip-report-submissions/queue": { submissions: [
        { ...report("1"), status: "reviewing", reviewed_by: "another@example.org" },
      ] },
    });
    const user = openInbox();
    await screen.findByText("1 waiting");
    await user.keyboard("j");
    expect(screen.getByText("Claimed by another@example.org.")).toBeVisible();
    expect(screen.getByText("No")).toBeVisible();
    expect(screen.getByText(/Publishing is a separate step/)).toHaveTextContent(/requires the author’s consent/);
    for (const text of ["Introduction 1", "12:15", "First impressions", "Middle", "Last impressions", "Afterwards"]) {
      expect(screen.getByText(text)).toBeVisible();
    }
    expect(screen.getByText("Afterwards")).toAppearBefore(screen.getByRole("textbox"));
    expect(screen.getByText(/until you choose Accept/)).toBeVisible();
    expect(button("Accept")).toBeEnabled();
    if (action === "button") await user.click(button("Accept"));
    else await user.keyboard("a");
    expect(fetchMock).toHaveBeenCalledWith("/api/trip-report-submissions/1/status", expect.objectContaining({
      method: "POST", body: JSON.stringify({ status: "accepted" }),
    }));
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(button("Accept")).toBeEnabled();
  });

  it("hands off empty narratives and prevents the shortcut from bypassing the missing text", async () => {
    const { fetchMock } = queues({
      "/api/trip-report-submissions/queue": { submissions: [
        { ...report("1"), report: { introduction: "  ", peak: [{ time: "12:30", description: "" }] } },
        { ...report("2"), report: undefined },
      ] },
    });
    const user = openInbox();
    await screen.findByText("2 waiting");
    fetchMock.mockClear();
    for (const id of ["1", "2"]) {
      await user.keyboard("j");
      expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
      expect(screen.getByRole("link", { name: "Read in Trip reports" }).getAttribute("href")).toContain(id);
      await user.keyboard("a");
      expect(fetchMock).not.toHaveBeenCalled();
    }
  });

  it("keeps repeated Enter on the pager, isolates disclosures and drafts, and focuses boundary headings", async () => {
    queues({ "/api/trip-report-submissions/queue": { submissions: ["1", "2", "3", "4"].map(report) } });
    const user = openInbox();
    await screen.findByText("4 waiting");
    await user.keyboard("j");
    await user.type(screen.getByRole("textbox"), "Draft");
    await user.click(button(/Report text/));
    const next = button("Next item");
    next.focus();
    await user.keyboard("{Enter}");
    expect(next).toHaveFocus();
    expect(screen.getByText("Report 2, 2 of 4")).toHaveAttribute("aria-live", "polite");
    expect(screen.getByText("Introduction 2")).toBeVisible();
    expect(screen.getByRole("textbox")).toHaveValue("");
    await user.keyboard("{Enter}");
    expect(next).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("heading", { name: "Report 4" })).toHaveFocus();
    button("Previous item").focus();
    await user.keyboard("{Enter}{Enter}{Enter}");
    expect(screen.getByRole("heading", { name: "Report 1" })).toHaveFocus();
    expect(screen.getByRole("textbox")).toHaveValue("Draft");
  });

  it("shows all source counts in the compact select and offers a reset instead of movement for zero matches", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("pointer: coarse"), addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }));
    queues({ "/api/trip-report-submissions/queue": { submissions: [report("1")] } });
    const user = openInbox();
    await screen.findByText("1 waiting");
    const source = screen.getByRole("combobox", { name: "Source" });
    expect(within(source).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "All (1)", "Trip reports (1)", "Feedback (0)", "Glossary (0)", "Citations (0)", "Change Review (0)",
    ]);
    expect(button("Everyone")).toHaveAttribute("aria-pressed", "true");
    await user.click(button("Mine"));
    await user.selectOptions(source, "glossary");
    expect(screen.getByText("0 of 1 shown")).toBeVisible();
    expect(screen.queryByText(/Pick an item/)).toBeNull();
    expect(screen.queryByText("j")).toBeNull();
    await user.click(button("Show everything"));
    expect(screen.getByText("1 waiting")).toBeVisible();
    expect(source).toHaveValue("all");
  });
});
