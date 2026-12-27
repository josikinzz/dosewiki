// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReviewExperience } from "./ReviewExperience";

vi.setConfig({ testTimeout: 15_000 });

const fixture = vi.hoisted(() => ({
  role: "editor",
  articles: [] as { slug: string; title: string; editorial_review: Record<string, unknown> }[],
  layout: { categories: [] },
  hydration: { isArticleHydrated: () => true, requestArticle: vi.fn(), failedSlugs: new Set() },
  dirty: false,
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSelectedLayoutSegments: () => null }));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ status: "authenticated", data: { user: { role: fixture.role, email: "editor@example.org" } } }),
}));
vi.mock("@/hooks/useEditorRead", () => ({ useEditorRead: () => null }));
vi.mock("@/data/LightweightDataProvider", () => ({ useLightweightData: () => ({ layout: fixture.layout }) }));
vi.mock("../../context/DevModeContext", () => ({
  useDevMode: () => ({ articles: fixture.articles, articleHydration: fixture.hydration, articlesRefreshConflict: null }),
}));
vi.mock("./ReviewArticleView", async () => {
  const { useEffect } = await import("react");
  return {
    ReviewArticleView: ({ current, inlineEdit, viewMode, onDirtyChange }: {
      current: { name: string }; inlineEdit: boolean; viewMode: string; onDirtyChange: (dirty: boolean) => void;
    }) => {
      useEffect(() => { if (fixture.dirty) onDirtyChange(true); }, [onDirtyChange]);
      return <article data-inline-edit={String(inlineEdit)} data-view-mode={viewMode}>{current.name}</article>;
    },
  };
});

const signed = { status: "completed", reviewed_by: "admin@example.org", reviewed_revision: "v1" };
const revisions = { alpha: "v2", beta: "v1" };
const changes = {
  slug: "alpha", revision: "v1", publishedRevision: "v2",
  signed: { slug: "alpha", summary: "Old text" }, current: { slug: "alpha", summary: "New text" },
};
const flags = [
  { source: "human", label: "missing citations", severity: "major", note: "Check the source.", created_by: "admin@example.org", created_at: "2026-01-01T12:00:00Z" },
  { source: "agent", label: "stale data", severity: "note", note: "Read the update.", created_at: "2026-01-01T12:01:00Z" },
];
const failed = () => Response.json({ error: "Temporarily unavailable" }, { status: 503 });
const ok = (value: unknown) => Response.json(value);
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const find = (name: string | RegExp) => screen.findByRole("button", { name });
const key = (value: string) => fireEvent.keyDown(window, { key: value });

function setup(
  review: Record<string, unknown>,
  role = "editor",
  firstResponse = Promise.resolve(ok({ revisions })),
  extra: { slug: string; title: string; editorial_review: Record<string, unknown> }[] = [],
  path = "/review/alpha",
) {
  fixture.role = role;
  fixture.articles = [
    { slug: "alpha", title: "Alpha", editorial_review: review },
    { slug: "beta", title: "Beta", editorial_review: signed },
    ...extra,
  ];
  window.history.replaceState(null, "", path);
  vi.stubGlobal("scrollTo", vi.fn());
  const fetch = vi.fn<typeof globalThis.fetch>().mockReturnValueOnce(firstResponse);
  vi.stubGlobal("fetch", fetch);
  const view = render(<ReviewExperience initialSlug="alpha" />);
  const post = () => JSON.parse(String(fetch.mock.calls[fetch.mock.calls.length - 1]?.[1]?.body));
  return { ...view, fetch, post, user: userEvent.setup() };
}

afterEach(() => {
  fixture.dirty = false;
  cleanup();
  vi.unstubAllGlobals();
});

describe("Revision evidence", () => {
  it.each(["editor", "admin"])("keeps reading and navigation available while blocking unverified %s decisions", async (role) => {
    let finish!: (value: Response) => void;
    const { fetch } = setup(signed, role, new Promise((resolve) => { finish = resolve; }));
    expect(screen.getByText(/Checking published revisions/)).toBeInTheDocument();
    key("r");
    await act(async () => finish(failed()));
    expect(screen.getByRole("alert")).toHaveTextContent("Could not check");
    expect(screen.getByTestId("review-progress-text")).toHaveTextContent("0 of 2 reviewed");
    expect(screen.getByTestId("review-signoff-credit")).toHaveTextContent("Past sign-off");
    expect(button("Review unavailable")).toBeDisabled();
    key("r");
    key("j");
    expect(screen.getByRole("article")).toHaveTextContent("Beta");
    key("k");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
    fetch.mockResolvedValueOnce(ok({ revisions }));
    fireEvent.click(button("Retry revisions"));
    expect(await find(role === "admin" ? "Confirm reviewed" : "Recommend as reviewed")).toBeEnabled();
    expect(screen.getByTestId("review-progress-text")).toHaveTextContent("1 of 2 reviewed");
  });

  it("keeps historical credit separate when a past sign-off has no recorded revision", async () => {
    setup({ status: "completed", reviewed_by: "former@example.org" });
    await find("Recommend as reviewed");
    expect(screen.getByTestId("review-progress-text")).toHaveTextContent("1 of 2 reviewed");
    expect(screen.getByTestId("review-signoff-credit")).toHaveTextContent("Past sign-off. Reviewed by former@example.org");
    expect(screen.getByText(/Review the full article/)).toBeInTheDocument();
  });

  it("requires a revision for this slug even when other revisions arrived", async () => {
    const { fetch } = setup({ status: "needed" }, "admin", Promise.resolve(ok({ revisions: { alpha: "", beta: "v1" } })));
    await find("Retry revisions");
    key("r");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(button("Review unavailable")).not.toHaveAttribute("aria-keyshortcuts");
  });

  it("lets an editor recommend a changed article without opening the comparison", async () => {
    const { fetch, post, user } = setup({ ...signed, flags });
    expect(await find("Recommend as reviewed")).toBeEnabled();
    expect(screen.getByRole("region", { name: "Changed since review" })).toHaveTextContent("optional");
    await user.keyboard("r");
    expect(await screen.findByRole("dialog")).toHaveTextContent("Recommend Alpha as reviewed?");
    fetch.mockResolvedValueOnce(ok({ slug: "alpha", editorial_review: {
      ...signed, recommendation: { revision: "v2", recommended_by: "editor@example.org", recommended_at: "2026-01-02", note: "" },
    } }));
    fireEvent.click(button("Recommend reviewed"));
    await screen.findByText(/You recommended this version/);
    expect(post()).toEqual({ action: "recommend", slug: "alpha", revision: "v2", note: "" });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("shows the changes on request from the dock and keeps the decision available while they load", async () => {
    const { fetch } = setup(signed, "admin");
    await find("Confirm reviewed");
    let finish!: (value: Response) => void;
    fetch.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    fireEvent.click(button("View changes"));
    expect(button("Confirm reviewed")).toBeEnabled();
    await act(async () => finish(ok(changes)));
    expect(await screen.findByText("New text")).toBeInTheDocument();
    expect(button("Confirm reviewed")).toBeEnabled();
  });

  it("drops a shown comparison when the signed revision changes", async () => {
    const { fetch, rerender } = setup(signed, "admin");
    await find("Confirm reviewed");
    fetch.mockResolvedValueOnce(ok(changes));
    fireEvent.click(button("Show changes since review"));
    expect(await screen.findByText("New text")).toBeInTheDocument();
    fixture.articles = [{ ...fixture.articles[0], editorial_review: { ...signed, reviewed_revision: "v0" } }, fixture.articles[1]];
    rerender(<ReviewExperience />);
    expect(button("Confirm reviewed")).toBeEnabled();
    expect(screen.queryByText("New text")).toBeNull();
  });

  it("ignores a late comparison after navigating away and returning", async () => {
    const { fetch } = setup(signed);
    await find("Recommend as reviewed");
    let finish!: (value: Response) => void;
    fetch.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    fireEvent.click(button("View changes"));
    key("j");
    key("k");
    await act(async () => finish(ok(changes)));
    expect(button("Recommend as reviewed")).toBeEnabled();
    expect(screen.queryByText("New text")).toBeNull();
  });

  it("drops a shown comparison after the published revision changes", async () => {
    const { fetch } = setup(signed, "admin", Promise.resolve(ok({ revisions: { alpha: "v2" } })));
    await find("Confirm reviewed");
    fetch.mockResolvedValueOnce(ok(changes));
    fireEvent.click(button("View changes"));
    expect(await screen.findByText("New text")).toBeInTheDocument();
    fetch.mockResolvedValueOnce(ok({ revisions: { ...revisions, alpha: "v3" } }));
    fireEvent.click(button("Retry revisions"));
    await waitFor(() => expect(screen.queryByText("New text")).toBeNull());
    expect(button("Confirm reviewed")).toBeEnabled();
  });

  it("lets an admin confirm a changed article in one step, pinned to the displayed published version", async () => {
    const { fetch, post } = setup(signed, "admin");
    expect(await find("Confirm reviewed")).toHaveAttribute("aria-keyshortcuts", "r");
    fetch.mockResolvedValueOnce(ok({ slug: "alpha", editorial_review: { ...signed, reviewed_revision: "v2" } }));
    key("r");
    await find("Undo");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(post()).toEqual({ slug: "alpha", status: "completed", revision: "v2" });
    expect(screen.getByTestId("review-progress-text")).toHaveTextContent("All 2 reviewed");
  });
});

describe("Batch sign-off", () => {
  const gamma = { slug: "gamma", title: "Gamma", editorial_review: { status: "needed" } };
  const withGamma = () => Promise.resolve(ok({ revisions: { ...revisions, gamma: "v1" } }));

  it("confirms every waiting article in the view after an explicit admin confirmation", async () => {
    const { fetch, post } = setup(signed, "admin", withGamma(), [gamma]);
    await find("Confirm reviewed");
    expect(screen.getByTestId("review-progress-text")).toHaveTextContent("1 of 3 reviewed");
    fireEvent.click(await find("Confirm all 2 waiting reviewed…"));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Confirm 2 articles reviewed?");
    expect(dialog).toHaveTextContent("Alpha");
    expect(dialog).toHaveTextContent("Gamma");
    expect(dialog).toHaveTextContent("1 changed since their last sign-off");
    expect(fetch).toHaveBeenCalledTimes(1);
    fetch.mockResolvedValueOnce(ok({
      signed: ["alpha", "gamma"],
      skipped: [],
      reviews: {
        alpha: { status: "completed", notes: "", reviewed_by: "admin@example.org", reviewed_revision: "v2" },
        gamma: { status: "completed", notes: "", reviewed_by: "admin@example.org", reviewed_revision: "v1" },
      },
    }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm 2 reviewed" }));
    await screen.findByText(/Confirmed 2 articles reviewed/);
    expect(String(fetch.mock.calls[1]?.[0])).toBe("/api/dev/review/batch-sign-off");
    expect(post().items).toEqual(expect.arrayContaining([
      { slug: "alpha", publishedRevision: "v2" },
      { slug: "gamma", publishedRevision: "v1" },
    ]));
    expect(post().items).toHaveLength(2);
    expect(screen.getByTestId("review-progress-text")).toHaveTextContent("All 3 reviewed");
    expect(screen.queryByRole("button", { name: /Confirm all/ })).toBeNull();
  });

  it("reports an article the server skipped and leaves it waiting", async () => {
    const { fetch } = setup(signed, "admin", withGamma(), [gamma]);
    fireEvent.click(await find("Confirm all 2 waiting reviewed…"));
    fetch.mockResolvedValueOnce(ok({
      signed: ["gamma"],
      skipped: [{ slug: "alpha", reason: "The article changed after you loaded it. Review the new version." }],
      reviews: { gamma: { status: "completed", notes: "", reviewed_by: "admin@example.org", reviewed_revision: "v1" } },
    }));
    fireEvent.click(button("Confirm 2 reviewed"));
    await screen.findByText(/Confirmed 1 article reviewed\. Skipped 1\./);
    expect(screen.getByText(/changed after you loaded it/)).toBeInTheDocument();
    expect(screen.getByTestId("review-progress-text")).toHaveTextContent("2 of 3 reviewed");
    expect(await find("Confirm all 1 waiting reviewed…")).toBeEnabled();
  });

  it("never offers batch sign-off to an editor", async () => {
    setup(signed, "editor", withGamma(), [gamma]);
    await find("Recommend as reviewed");
    expect(screen.queryByRole("button", { name: /Confirm all/ })).toBeNull();
    expect(screen.queryByRole("region", { name: "Confirm reviews in bulk" })).toBeNull();
  });
});

describe("Role and recovery", () => {
  it("does not claim another editor's recommendation", async () => {
    const { fetch } = setup({ status: "needed", recommendation: { revision: "v2", recommended_by: "another@example.org" } });
    expect(await find("Recommended")).toBeDisabled();
    expect(screen.getByText(/Awaiting admin approval/)).not.toHaveTextContent("You recommended");
    key("r");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each(["v1", "v2"])("confirms signed Hold for %s and never offers admin-only Undo to an editor", async (reviewed_revision) => {
    const { fetch, post, user } = setup({ ...signed, reviewed_revision });
    await find("Hold and remove sign-off");
    await waitFor(() => expect(screen.queryByText(/Checking published revisions/)).toBeNull());
    await user.keyboard("h");
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Put Alpha on hold?");
    expect(dialog).toHaveTextContent("Only an admin");
    expect(fetch).toHaveBeenCalledTimes(1);
    fetch.mockResolvedValueOnce(ok({ slug: "alpha", editorial_review: { status: "in_progress" } }));
    fireEvent.click(await find("Remove sign-off and hold"));
    await find("Release hold");
    expect(post()).toEqual({ slug: "alpha", status: "in_progress" });
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    key("u");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("offers flags without changing a completed review or promising an editor can undo it", async () => {
    const { fetch, user } = setup({ ...signed, reviewed_revision: "v2", flags });
    const reviewed = await find("Reviewed");
    expect(reviewed).toBeDisabled();
    expect(reviewed).not.toHaveAttribute("aria-keyshortcuts");
    expect(screen.queryByText(/approves recommendations/)).toBeNull();
    await user.click(button("Hold and remove sign-off"));
    await user.click(within(await screen.findByRole("dialog")).getByText("Add flag"));
    expect(await screen.findByRole("textbox", { name: "Note" })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("lets an admin restore the actual signed revision after an intentional hold", async () => {
    const { fetch, post } = setup(signed, "admin");
    await find("Confirm reviewed");
    key("h");
    fetch.mockResolvedValueOnce(ok({ slug: "alpha", editorial_review: { status: "in_progress" } }));
    fireEvent.click(await find("Remove sign-off and hold"));
    await find("Undo");
    fetch.mockResolvedValueOnce(ok({ slug: "alpha", editorial_review: signed }));
    key("u");
    await find("Confirm reviewed");
    expect(post()).toEqual({ slug: "alpha", status: "completed", revision: "v1" });
  });

  it("holds unfinished work immediately and lets the editor undo", async () => {
    const { fetch, post } = setup({ status: "needed" });
    await find("Recommend as reviewed");
    fetch.mockResolvedValueOnce(ok({ slug: "alpha", editorial_review: { status: "in_progress" } }));
    key("h");
    await find("Undo");
    expect(post()).toEqual({ slug: "alpha", status: "in_progress" });
    fetch.mockResolvedValueOnce(ok({ slug: "alpha", editorial_review: { status: "needed" } }));
    key("u");
    await find("Hold");
    expect(post()).toEqual({ slug: "alpha", status: "needed" });
  });
});

describe("Narrow dock and Notes", () => {
  it("keeps the full accessible action, shows existing flags first and reopens a draft", async () => {
    const { user } = setup({ status: "needed", flags });
    const recommend = await find("Recommend as reviewed");
    expect(within(recommend).getByText("Recommend")).toBeInTheDocument();
    const notes = button(/Notes and flags/);
    await user.click(notes);
    expect(screen.getByText("Check the source.")).toBeInTheDocument();
    expect(screen.getByText("Read the update.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Note" })).toBeNull();
    await user.click(button("Add flag"));
    const note = screen.getByRole("textbox", { name: "Note" });
    await user.type(note, "Check this");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(notes).toHaveFocus());
    await user.click(notes);
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("Check this");
  });

  it("opens the form directly for an empty list", async () => {
    setup({ status: "needed" });
    await find("Recommend as reviewed");
    key("f");
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveFocus();
  });

  it("keeps form and evidence together on wide screens", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    setup({ status: "needed", flags });
    await find("Recommend as reviewed");
    key("f");
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveFocus();
    expect(screen.getByText("Check the source.")).toBeInTheDocument();
    expect(screen.getByText(/Added by the review run/)).toBeInTheDocument();
  });

  it("confirms deletion by flag and article, and keeps cancel reversible", async () => {
    const { fetch, post, user } = setup({ status: "needed", flags });
    await find("Recommend as reviewed");
    await user.click(button(/Notes and flags/));
    await user.click(button("Delete flag missing citations"));
    expect(screen.getByRole("dialog")).toHaveTextContent("Delete “missing citations” from Alpha?");
    await user.click(button("Cancel"));
    expect(fetch).toHaveBeenCalledTimes(1);
    await user.click(button("Delete flag missing citations"));
    fetch.mockResolvedValueOnce(ok({ flags: [flags[1]] }));
    await user.click(button("Delete flag"));
    expect(post()).toMatchObject({ action: "delete-flag", slug: "alpha", identity: { source: "human", label: "missing citations" } });
    expect(screen.queryByText("Check the source.")).toBeNull();
  });
});

describe("Unsaved article edits", () => {
  it("toggles editing on the same article with one control and no view tabs, and asks before another article", async () => {
    fixture.dirty = true;
    const { user } = setup({ status: "needed" });
    await find("Recommend as reviewed");
    expect(screen.queryByRole("tab", { name: /Webpage|Editor/ })).toBeNull();
    const article = screen.getByRole("article");
    expect(article).toHaveAttribute("data-inline-edit", "false");
    expect(article).toHaveAttribute("data-view-mode", "webpage");

    await user.click(button("Edit"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button("Edit")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("article")).toHaveAttribute("data-inline-edit", "true");
    expect(screen.getByRole("article")).toHaveAttribute("data-view-mode", "webpage");
    expect(screen.getByRole("article")).toHaveTextContent("Alpha");

    key("j");
    expect(screen.getByRole("dialog")).toHaveTextContent("Keep your article edits?");
    expect(screen.getByRole("article", { hidden: true })).toHaveTextContent("Alpha");
  });

  it("opens a bookmarked editor view as the page with editing on, and drops the view parameter", async () => {
    window.localStorage.clear();
    const { user } = setup({ status: "needed" }, "editor", Promise.resolve(ok({ revisions })), [], "/review/alpha?view=editor");
    await find("Recommend as reviewed");
    await waitFor(() => expect(screen.getByRole("article")).toHaveAttribute("data-inline-edit", "true"));
    expect(screen.getByRole("article")).toHaveAttribute("data-view-mode", "webpage");
    expect(window.location.search).not.toContain("view=");
    expect(button("Edit")).toHaveAttribute("aria-pressed", "true");
    await user.click(button("Edit"));
    expect(screen.getByRole("article")).toHaveAttribute("data-inline-edit", "false");
    expect(window.location.search).not.toContain("view=");
  });
});
