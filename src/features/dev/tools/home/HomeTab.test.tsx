// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { QueueTab } from "../queue/QueueTab";
import { HomeTab } from "./HomeTab";
import { homeCardSetsFor } from "./homeModel";

vi.setConfig({ testTimeout: 15_000 });

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { name: "Jordan Doe" } } }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

function mockRequests(responses: Record<string, unknown>) {
  vi.stubGlobal("fetch", async (url: string) => {
    if (!(url in responses)) throw new Error(`Unexpected URL: ${url}`);
    const response = responses[url];
    return response instanceof Response ? response : Response.json(response);
  });
}

function renderHome(role: "admin" | "contributor") {
  return render(<HomeTab role={role} profileKey="test" />);
}

function renderContributor(submissions: unknown[], reports: unknown[] = []) {
  mockRequests({
    "/api/dev/contributor-profile?key=test": {
      profile: { displayName: "Jordan", bio: "", links: [], avatarUrl: "avatar.png" },
    },
    "/api/dev/trip-reports/mine/submissions": { submissions },
    "/api/dev/trip-reports/mine": { reports },
  });
  renderHome("contributor");
}

const submission = { id: "a", title: "First report", submitted_at: "2026-01-09T12:00:00Z", status: "reviewing" };
const publication = { id: "p", title: "Published report", slug: "published-report", createdAt: 1767960000000 };

describe("contributor Home", () => {
  it("shows rejected-only history and keeps decision reasons in My reports", async () => {
    renderContributor([{ ...submission, status: "rejected", public_reason: "Reviewer's explanation" }]);
    expect(await screen.findByRole("link", { name: "View decisions" })).toHaveAttribute("href", "/dev/my-reports#my-reports-submissions");
    expect(screen.getByText("First report")).toBeVisible();
    expect(screen.getByText("Rejected")).toBeVisible();
    expect(screen.queryByText(/Reviewer's explanation|No trip reports yet|Published reports/)).toBeNull();
  });

  it.each(["accepted", "published"])("keeps %s submissions visible without an owned report", async (status) => {
    renderContributor([{ ...submission, status }]);
    expect(await screen.findByRole("link", { name: "View decisions" })).toBeVisible();
    expect(screen.getByText("1 submission")).toBeVisible();
    expect(screen.queryByText(/No trip reports yet|Published reports/)).toBeNull();
  });

  it("keeps the checklist and statuses with one link per destination", async () => {
    renderContributor([submission, { ...submission, id: "b", title: "Second report", status: "rejected" }], [publication]);
    const checklist = within(await screen.findByRole("list", { name: "Profile checklist" }));
    expect(checklist.getAllByText("Done")).toHaveLength(2);
    expect(checklist.getAllByText("To do")).toHaveLength(2);
    expect(screen.getByText("Welcome back, Jordan")).toBeVisible();
    expect(screen.getByText("Contributor")).toBeVisible();
    expect(screen.getByText("2 submissions")).toBeVisible();
    expect(screen.getByText("Reviewing")).toBeVisible();
    expect(screen.getByText("Rejected")).toBeVisible();
    expect(screen.getByRole("link", { name: "Edit profile" })).toHaveAttribute("href", "/dev/contributors?scope=me");
    expect(screen.getByRole("link", { name: "View decisions" })).toHaveAttribute("href", "/dev/my-reports#my-reports-submissions");
    expect(screen.getByRole("link", { name: /Published reports/ })).toHaveAttribute("href", "/dev/my-reports#my-reports-published");
    expect(screen.getAllByRole("link")).toHaveLength(3);
  });

  it("links pending submissions to the section without promising a decision", async () => {
    renderContributor([submission]);
    expect(await screen.findByRole("link", { name: "View submissions" })).toHaveAttribute("href", "/dev/my-reports#my-reports-submissions");
    expect(screen.queryByText("View decisions")).toBeNull();
  });

  it("distinguishes owned publications from an empty account", async () => {
    renderContributor([], [publication]);
    expect(await screen.findByRole("link", { name: /Published reports/ })).toBeVisible();
    expect(screen.queryByText(/No trip reports yet|View decisions|View submissions/)).toBeNull();
  });

  it("offers a first submission only when both lists are empty", async () => {
    renderContributor([]);
    expect(await screen.findByText("No trip reports yet.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Submit a trip report" })).toHaveAttribute("href", "/reports/submit");
  });

  it.each([
    [{}, { reports: [] }],
    [{ submissions: [] }, {}],
    [{ submissions: [{ ...submission, status: "unrecognized" }] }, { reports: [] }],
  ])("rejects incomplete report history before showing an empty state", async (history, owned) => {
    mockRequests({
      "/api/dev/contributor-profile?key=test": { profile: { displayName: "Jordan", bio: "", links: [] } },
      "/api/dev/trip-reports/mine": owned,
      "/api/dev/trip-reports/mine/submissions": history,
    });
    renderHome("contributor");
    expect(await screen.findByText("Could not load your trip reports")).toBeVisible();
    expect(screen.queryByText("No trip reports yet.")).toBeNull();
  });

  it("offers retry instead of a first submission after a failed read", async () => {
    const user = userEvent.setup();
    const responses = {
      "/api/dev/contributor-profile?key=test": { profile: { displayName: "Jordan", bio: "", links: [] } },
      "/api/dev/trip-reports/mine": { reports: [] },
      "/api/dev/trip-reports/mine/submissions": new Response(null, { status: 503 }),
    };
    mockRequests(responses);
    renderHome("contributor");
    expect(await screen.findByText("Could not load your trip reports")).toBeVisible();
    expect(screen.queryByText("No trip reports yet.")).toBeNull();
    responses["/api/dev/trip-reports/mine/submissions"] = Response.json({ submissions: [submission] });
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("First report")).toBeVisible();
  });

  it("keeps the contributor floor and combined editor and translator cards", () => {
    expect(homeCardSetsFor("proofreader")).toEqual([]);
    expect(homeCardSetsFor("editor_translator")).toEqual(["editor", "translator"]);
  });
});

function renderAdmin(invites: unknown[], continuationCursor: string | null = null) {
  mockRequests({
    "/api/dev/my-work": { proposals: [], drafts: [] },
    "/api/dev/invites": { invites, continuationCursor },
    "/api/dev/proposals": { proposals: [] },
    "/api/dev/inbox/claims": { claims: [] },
    "/api/dev/review-recommendations": { recommendations: [] },
  });
  return renderHome("admin");
}

const invite = {
  id: "a",
  role: "editor",
  createdBy: "admin@example.test",
  createdAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  status: "active",
  maxUses: 3,
  redemptions: [{ email: "member@example.test", at: new Date().toISOString() }],
};

describe("admin Home", () => {
  it("opens the recommendations tab directly while proposals use the default tab", async () => {
    const { unmount } = renderAdmin([]);
    await screen.findByText("No active invite codes.");
    const queues = within(screen.getByRole("list", { name: "Queues" }));
    expect(queues.getAllByRole("link")).toHaveLength(7);
    expect(queues.getByRole("link", { name: /^Proposals/ })).toHaveAttribute("href", "/dev/queue");
    const recommendations = queues.getByRole("link", { name: /^Review recommendations/ });
    expect(recommendations).toHaveAttribute("href", "/dev/queue#recommendations");
    window.history.replaceState(null, "", recommendations.getAttribute("href"));
    unmount();
    render(<QueueTab viewerRole="admin" canApprove onLoadIntoEditor={vi.fn()} />);
    expect(await screen.findByRole("tab", { name: /^Recommendations/, selected: true })).toBeVisible();
    expect(screen.getByRole("tabpanel", { name: "Recommendations" })).toBeVisible();
  });

  it("describes remaining uses on active multi-use codes", async () => {
    renderAdmin([invite, { ...invite, id: "b", role: "translator", status: "exhausted", maxUses: 1 }], "older");
    expect(await screen.findByText("2 uses left")).toBeVisible();
    expect(screen.getByText("1 active")).toBeVisible();
    expect(screen.getByRole("link", { name: "View all invites" })).toHaveAttribute("href", "/dev/people#invites");
    expect(screen.queryByText("Translator invite")).toBeNull();
  });

  it("qualifies an empty preview when more invites exist", async () => {
    renderAdmin([{ ...invite, status: "exhausted", maxUses: 1 }], "older");
    expect(await screen.findByText(/Older codes may still have uses left/)).toBeVisible();
    expect(screen.queryByText("No active invite codes.")).toBeNull();
  });
});
