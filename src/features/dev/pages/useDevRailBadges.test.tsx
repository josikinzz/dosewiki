// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HomeTab } from "../tools/home/HomeTab";
import { invalidateDevRailBadge, useDevRailBadges } from "./useDevRailBadges";

vi.setConfig({ testTimeout: 15_000 });

vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function AdminHome({ actor }: { actor: string }) {
  const role = "admin";
  const badges = useDevRailBadges(role, actor);
  return (
    <>
      <output aria-label="Rail Inbox">{badges.inbox}</output>
      <HomeTab role={role} profileKey="test" />
    </>
  );
}

const citations = "/api/citation-evidence/open-count";
const recommendations = "/api/dev/review-recommendations";

function setupQueues(actor: string, otherQueuesEmpty = false) {
  const responses: Record<string, unknown> = {
    "/api/dev/my-work": { drafts: [], proposals: [] },
    "/api/dev/invites": { invites: [], continuationCursor: null },
    "/api/dev/trip-reports/needs-review-count": { count: otherQueuesEmpty ? 0 : 5 },
    "/api/feedback/pending-count": otherQueuesEmpty
      ? { article: 0, site: 0, total: 0 }
      : { article: 2, site: 3, total: 5 },
    "/api/dev/proposals/count": { submitted: otherQueuesEmpty ? 0 : 6 },
    "/api/glossary-feedback/pending-count": { total: otherQueuesEmpty ? 0 : 3 },
    [citations]: { count: 4 },
    [recommendations]: { recommendations: otherQueuesEmpty ? [] : [{}, {}, {}, {}] },
  };
  const failed = new Set<string>();
  const fetchCount = vi.fn(async (url: string) =>
    failed.has(url) ? new Response(null, { status: 503 }) : Response.json(responses[url]),
  );
  vi.stubGlobal("fetch", fetchCount);
  return {
    failed,
    fetchCount,
    mount() {
      render(<AdminHome actor={actor} />);
      return {
        rail: screen.getByLabelText("Rail Inbox"),
        home: within(screen.getByRole("link", { name: /^Inbox/ })),
      };
    },
  };
}

describe("Home and rail Inbox totals", () => {
  it("waits for all sources and includes citations and feedback exactly once", async () => {
    const { home, rail } = setupQueues("loaded").mount();
    expect(home.getByText("Loading")).toBeInTheDocument();
    expect(rail).toBeEmptyDOMElement();
    expect(await home.findByText("27")).toBeVisible();
    expect(rail).toHaveTextContent(/^27$/);
    expect(screen.getByText(/Counts refresh automatically/)).toBeVisible();
  });

  it("keeps a citation-only total and marks the last known value on refresh failure", async () => {
    const queues = setupQueues("stale", true);
    const { home, rail } = queues.mount();
    expect(await home.findByText("4")).toBeVisible();
    expect(rail).toHaveTextContent(/^4$/);
    queues.failed.add(citations);
    act(() => invalidateDevRailBadge("citations"));
    expect(await home.findByText("last known")).toBeVisible();
    expect(home.getByText("4")).toBeVisible();
    expect(rail).toHaveTextContent(/^4$/);
  });

  it("shows the same lower bound after a failure and retries only the missing source", async () => {
    const user = userEvent.setup();
    const queues = setupQueues("partial");
    queues.failed.add(recommendations);
    const { home, rail } = queues.mount();
    expect(await home.findByText("At least")).toBeVisible();
    expect(home.getByText("23")).toBeVisible();
    expect(rail).toHaveTextContent(/^23$/);
    queues.failed.clear();
    queues.fetchCount.mockClear();
    await user.click(screen.getByRole("button", { name: "Retry counts" }));
    expect(await home.findByText("27")).toBeVisible();
    expect(rail).toHaveTextContent(/^27$/);
    expect(queues.fetchCount).toHaveBeenCalledExactlyOnceWith(recommendations);
  });

  it("does not claim all clear when the sole nonzero source fails to load", async () => {
    const queues = setupQueues("unknown", true);
    queues.failed.add(citations);
    const { home, rail } = queues.mount();
    await waitFor(() => expect(home.getByText(/Unknown/)).toBeVisible());
    expect(home.queryByText(/All clear/)).toBeNull();
    expect(rail).toBeEmptyDOMElement();
  });
});
