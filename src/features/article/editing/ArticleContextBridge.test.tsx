// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ContextualEditingContext, type ContextualEditingState } from "@/features/contextual-editing/context";
import type { SubstanceArticle } from "@/schema";
import ArticleContextBridge from "./ArticleContextBridge.editor";
import { EditableValue } from "./EditableValue";
import ArticleSectionEditor from "./ArticleSectionEditor.editor";
import { autosaveCandidate, describeLivePause, rebaseOntoSaved } from "./articleSessionModel";

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), inline: false }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }), useSelectedLayoutSegments: () => [] }));
vi.mock("../components/ArticleLayout", () => ({
  ArticleLayout: ({ article }: { article: SubstanceArticle }) => <><article aria-label="Article preview">
    {mocks.inline ? <EditableValue path="summary" label="Preview summary" value={article.summary}>{article.summary}</EditableValue> : article.summary}
    {mocks.inline ? <EditableValue path="title" label="Preview title" value={article.title}>{article.title}</EditableValue> : null}
  </article><ArticleSectionEditor section="dosage" /><ArticleSectionEditor section="summary" /></>,
}));

const article = { id: 1, slug: "fixture", title: "Fixture", summary: "Public article", references: [] } as unknown as SubstanceArticle;
const ownerSummary = "First account private draft";
const state: ContextualEditingState = {
  enabled: true, mode: "edit", role: "admin", email: "first@example.test",
  setDirty: () => {}, registerDraftGuard: () => () => {},
};
const snapshot = (summary: string | null) => ({
  article, baseHash: "public-revision", history: [], draftVersion: 1,
  draft: summary ? { article: { ...article, summary }, baseHash: "public-revision", version: 1 } : null,
});
const view = (identity: ContextualEditingState, section?: "summary") => <ContextualEditingContext.Provider value={identity}>
  <ArticleContextBridge slug="fixture" article={article} requestedSection={section}><p>{article.summary}</p></ArticleContextBridge>
</ContextualEditingContext.Provider>;

afterEach(() => { mocks.inline = false; cleanup(); vi.unstubAllGlobals(); window.sessionStorage.clear(); window.localStorage.clear(); });

describe("private article session boundaries", () => {
  it("undoes and redoes local edits without writing or restoring another account's history", async () => {
    const user = userEvent.setup();
    const request = vi.fn().mockResolvedValueOnce(Response.json(snapshot(null)))
      .mockResolvedValueOnce(Response.json(snapshot(null)));
    vi.stubGlobal("fetch", request);
    mocks.inline = true;
    const editor = { ...state, role: "editor" as const };
    const rendered = render(view(editor));
    await screen.findByText("Published article loaded");
    await user.click(screen.getByRole("button", { name: "Edit Preview summary" }));
    const input = screen.getByRole("textbox", { name: "Edit Preview summary" });
    fireEvent.change(input, { target: { value: "Private wording" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Undo" })).toBeEnabled());
    expect(await screen.findByText("Private wording")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByText("Public article")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Redo" }));
    expect(screen.getByText("Private wording")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Undo · Preview summary" }));
    expect(await screen.findByText("Public article")).toBeVisible();
    rendered.rerender(view({ ...editor, email: "second@example.test" }));
    await screen.findByText("Published article loaded");
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Redo" })).toBeDisabled();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("conceals the previous account's draft immediately and loads only the new account's state", async () => {
    const request = vi.fn().mockResolvedValueOnce(Response.json(snapshot(ownerSummary)))
      .mockResolvedValueOnce(Response.json(snapshot(null)));
    vi.stubGlobal("fetch", request);
    const rendered = render(view(state));
    await screen.findByText(ownerSummary);
    rendered.rerender(view({ ...state, role: null, email: null, mode: "view" }));
    expect(screen.queryByText(ownerSummary)).toBeNull();
    rendered.rerender(view({ ...state, role: "editor", email: "second@example.test" }));
    expect(screen.queryByText(ownerSummary)).toBeNull();
    await screen.findByText("Published article loaded");
    expect(screen.queryByText(ownerSummary)).toBeNull();
    expect(screen.getByText("Public article")).toBeTruthy();
  });

  it("conceals a denied form save without losing the unsaved values during baseline recovery", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json(snapshot(ownerSummary)))
      .mockResolvedValueOnce(Response.json({ error: "Session expired" }, { status: 401 }))
      .mockResolvedValueOnce(Response.json(snapshot(ownerSummary))));
    render(view(state, "summary"));
    fireEvent.change(await screen.findByDisplayValue(ownerSummary), { target: { value: "Unsaved private correction" } });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText(/Your private draft is concealed/);
    expect(screen.queryByText("Unsaved private correction")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Load latest published version" }));
    fireEvent.click(await screen.findByRole("button", { name: "Use the merged draft" }));
    const review = await screen.findByRole("dialog", { name: "Review article changes" });
    expect(within(review).getByText("Unsaved private correction")).toBeTruthy();
  });
});

const published = (summary: string) => Response.json({
  ok: true, revisionId: "rev-1", changeId: "change-1", draftVersion: 2,
  article: { ...article, summary }, baseHash: "published-revision",
});

describe("autosaving edits to the live article", () => {
  const posts = (request: ReturnType<typeof vi.fn>) => request.mock.calls
    .filter(([, init]) => init?.method === "POST")
    .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>);
  const editSummary = async (role: "admin" | "editor", button: string) => {
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json(snapshot(null)))
      .mockResolvedValueOnce(published("Corrected summary"))
      .mockResolvedValue(Response.json(snapshot(null)));
    vi.stubGlobal("fetch", request);
    render(view({ ...state, role }, "summary"));
    fireEvent.change(await screen.findByDisplayValue("Public article"), { target: { value: "Corrected summary" } });
    fireEvent.click(screen.getByRole("button", { name: button }));
    return request;
  };

  it("publishes an admin's edit without a draft, a review or a confirmation", async () => {
    const request = await editSummary("admin", "Save");
    await waitFor(() => expect(posts(request)).toHaveLength(1));
    expect(posts(request)[0]).toMatchObject({
      action: "publish", autosave: true, baseHash: "public-revision", article: { summary: "Corrected summary" },
    });
    expect(String(posts(request)[0].summary).length).toBeGreaterThan(0);
    await screen.findByText("Saved.");
    expect(screen.queryByRole("dialog", { name: /Publish this change/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
  });

  it("never autosaves an editor's edit", async () => {
    const request = await editSummary("editor", "Apply to preview");
    await screen.findByText("Unsaved local edits");
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(posts(request)).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Save draft" })).toBeTruthy();
  });

  it("keeps dose, duration and interaction changes out of an autosave", () => {
    const live = { title: "Fixture", summary: "Public article", dosage: { oral: "10 mg" }, interactions: ["a"] };
    const edited = { ...live, summary: "Corrected summary", dosage: { oral: "100 mg" }, duration: { total: "6 h" }, interactions: [] };
    const candidate = autosaveCandidate(live, edited as typeof live);
    expect(candidate).toEqual({ ...live, summary: "Corrected summary" });
    expect(rebaseOntoSaved(candidate, edited as typeof live, { ...candidate, summary: "Corrected summary." }))
      .toEqual({ ...edited, summary: "Corrected summary." });
  });
});

describe("reconciling a draft with a newer published article", () => {
  const newer = (changes: Partial<SubstanceArticle>) => ({
    article: { ...article, ...changes }, baseHash: "public-revision-2", history: [], draftVersion: 1,
    draft: { article: { ...article, summary: ownerSummary }, baseHash: "public-revision", version: 1 },
  });
  const refreshTo = async (user: ReturnType<typeof userEvent.setup>) => {
    await screen.findByText(ownerSummary);
    await user.click(screen.getByRole("button", { name: "Editing options" }));
    await user.click(await screen.findByRole("menuitem", { name: "Load latest published version" }));
    return screen.findByRole("dialog", { name: "Merge with the latest version" });
  };
  const posts = (request: ReturnType<typeof vi.fn>) => request.mock.calls
    .filter(([, init]) => init?.method === "POST")
    .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>);

  it("keeps both editors' changes when they changed different fields", async () => {
    const user = userEvent.setup();
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json(snapshot(ownerSummary)))
      .mockResolvedValueOnce(Response.json(newer({ title: "Fixture, renamed" })))
      .mockResolvedValueOnce(published(ownerSummary))
      .mockResolvedValue(Response.json(snapshot(null)));
    vi.stubGlobal("fetch", request);
    render(view(state));
    const panel = await refreshTo(user);

    expect(within(panel).queryByRole("region", { name: "Changed by both" })).toBeNull();
    expect(within(within(panel).getByRole("region", { name: "Your changes, kept" })).getByText(ownerSummary)).toBeTruthy();
    expect(within(within(panel).getByRole("region", { name: "Someone else's changes, kept" })).getByText("Fixture, renamed")).toBeTruthy();

    await user.click(within(panel).getByRole("button", { name: "Use the merged draft" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Review article changes" })).getByRole("button", { name: /^Publish/ }));
    await user.click(within(await screen.findByRole("dialog", { name: /Publish this change/ })).getByRole("button", { name: "Publish" }));

    await waitFor(() => expect(posts(request)).toHaveLength(1));
    expect(posts(request)[0]).toMatchObject({
      action: "publish", baseHash: "public-revision-2",
      article: { summary: ownerSummary, title: "Fixture, renamed" },
    });
  });

  it("shows both versions of a field both editors changed and needs a choice", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json(snapshot(ownerSummary)))
      .mockResolvedValueOnce(Response.json(newer({ summary: "Their correction" }))));
    render(view(state));
    const panel = await refreshTo(user);

    const both = within(panel).getByRole("region", { name: "Changed by both" });
    const row = within(both).getByRole("group", { name: "Summary, changed by both" });
    expect(within(row).getByText("You changed")).toBeTruthy();
    expect(within(row).getByText(ownerSummary)).toBeTruthy();
    expect(within(row).getByText("Someone else changed")).toBeTruthy();
    expect(within(row).getByText("Their correction")).toBeTruthy();
    expect(within(both).getByRole("status").textContent).toBe("Choose a version for 1 field both of you changed.");
    const use = within(panel).getByRole("button", { name: "Use the merged draft" }) as HTMLButtonElement;
    expect(use.disabled).toBe(true);

    await user.click(within(row).getByRole("button", { name: "Use yours Summary" }));
    expect(use.disabled).toBe(false);
    await user.click(use);
    const review = await screen.findByRole("dialog", { name: "Review article changes" });
    expect(within(review).getByText(ownerSummary)).toBeTruthy();
    expect(screen.getByRole("article", { name: "Article preview", hidden: true }).textContent).toBe(ownerSummary);
  });

  it("still refuses to publish over a further change that lands after the merge", async () => {
    const user = userEvent.setup();
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json(snapshot(ownerSummary)))
      .mockResolvedValueOnce(Response.json(newer({ title: "Fixture, renamed" })))
      .mockResolvedValueOnce(Response.json({ error: "The article changed after you loaded it. Refresh the latest baseline." }, { status: 409 }));
    vi.stubGlobal("fetch", request);
    render(view(state));
    const panel = await refreshTo(user);
    await user.click(within(panel).getByRole("button", { name: "Use the merged draft" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Review article changes" })).getByRole("button", { name: /^Publish/ }));
    await user.click(within(await screen.findByRole("dialog", { name: /Publish this change/ })).getByRole("button", { name: "Publish" }));

    expect((await screen.findAllByText(/The article changed after you loaded it/)).length).toBeGreaterThan(0);
    expect(posts(request)[0]).toMatchObject({ action: "publish", baseHash: "public-revision-2" });
    expect(screen.queryByTestId("article-publication-notice")).toBeNull();
    expect(screen.getByRole("article", { name: "Article preview", hidden: true }).textContent).toBe(ownerSummary);
  });
});

describe("closing editor panels and keeping local edits", () => {
  const editInline = async (user: ReturnType<typeof userEvent.setup>, field: string, value: string) => {
    await user.click(screen.getByRole("button", { name: `Edit ${field}` }));
    const input = screen.getByRole("textbox", { name: `Edit ${field}` });
    fireEvent.change(input, { target: { value } });
    fireEvent.keyDown(input, { key: "Enter" });
    await screen.findByText("Unsaved local edits");
  };
  const editor = { ...state, role: "editor" as const };

  it("closes Review without asking and keeps the article edits", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(snapshot(null))));
    mocks.inline = true;
    render(view(editor));
    await screen.findByText("Published article loaded");
    await editInline(user, "Preview title", "Renamed fixture");
    await user.click(screen.getByRole("button", { name: /^Review/ }));
    const review = await screen.findByRole("dialog", { name: "Review article changes" });
    await user.click(within(review).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Review article changes" })).toBeNull());
    expect(screen.queryByRole("dialog", { name: "Unsaved changes" })).toBeNull();
    expect(screen.getByText("Unsaved local edits")).toBeTruthy();
    expect(screen.getByText("Renamed fixture")).toBeTruthy();
  });

  it("closes an unchanged section without asking", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(snapshot(null))));
    render(view(editor, "summary"));
    const panel = await screen.findByRole("dialog", { name: "Edit summary" });
    await screen.findByDisplayValue("Public article");
    await user.click(within(panel).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit summary" })).toBeNull());
    expect(screen.queryByRole("dialog", { name: /Discard edits to this section|Unsaved changes/ })).toBeNull();
  });

  it("discards only the open section's edits and keeps the rest of the article", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(snapshot(null))));
    mocks.inline = true;
    render(view(editor));
    await screen.findByText("Published article loaded");
    await editInline(user, "Preview title", "Renamed fixture");
    await user.click(screen.getByRole("button", { name: "Edit summary" }));
    const panel = await screen.findByRole("dialog", { name: "Edit summary" });
    fireEvent.change(await within(panel).findByDisplayValue("Public article"), { target: { value: "Section rewrite" } });
    await user.click(within(panel).getByRole("button", { name: "Cancel" }));
    const prompt = await screen.findByRole("dialog", { name: "Discard edits to this section?" });
    expect(within(prompt).getByRole("button", { name: "Keep editing" })).toBeTruthy();
    expect(within(prompt).getByRole("button", { name: "Apply to preview" })).toBeTruthy();
    await user.click(within(prompt).getByRole("button", { name: "Discard section edits" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit summary" })).toBeNull());
    expect(screen.getByText("Renamed fixture")).toBeTruthy();
    expect(screen.getByText("Public article")).toBeTruthy();
    expect(screen.queryByText("Section rewrite")).toBeNull();
    expect(screen.getByText("Unsaved local edits")).toBeTruthy();
  });

  it.each([
    ["refused", 400, undefined, "Draft refused by the server."],
    ["conflict", 409, "ARTICLE_CONFLICT", "Draft version mismatch."],
  ])("shows a %s save failure once", async (_kind, status, code, message) => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json(snapshot(null)))
      .mockResolvedValueOnce(Response.json({ error: message, code }, { status }))
      .mockImplementation(async () => Response.json(snapshot(null))));
    mocks.inline = true;
    render(view(editor));
    await screen.findByText("Published article loaded");
    await editInline(user, "Preview title", "Renamed fixture");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    if (code) {
      await screen.findByText(/Your private draft changed in another tab/);
      expect(screen.queryByText(message)).toBeNull();
    } else {
      await waitFor(() => expect(screen.getAllByText(message)).toHaveLength(1));
    }
    expect(screen.getAllByText(/Draft refused by the server|Your private draft changed in another tab/)).toHaveLength(1);
  });

  it("backs up unsaved edits for this tab and offers them back after a reload", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(snapshot(null))));
    mocks.inline = true;
    const first = render(view(editor));
    await screen.findByText("Published article loaded");
    await editInline(user, "Preview summary", "Rewritten before the reload");
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    await waitFor(() => expect(window.sessionStorage.getItem("dosewiki:article-local-edits:fixture")).toContain("Rewritten before the reload"));
    first.unmount();

    render(view(editor));
    await screen.findByText("Unsaved edits from this browser session were found.");
    expect(screen.getByText("Public article")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Restore edits" }));
    expect(await screen.findByText("Rewritten before the reload")).toBeTruthy();
    expect(screen.queryByText("Unsaved edits from this browser session were found.")).toBeNull();
    expect(screen.getByText("Unsaved local edits")).toBeTruthy();
  });

  it("forgets the backup when dismissed or after the edits are saved", async () => {
    const user = userEvent.setup();
    const key = "dosewiki:article-local-edits:fixture";
    window.sessionStorage.setItem(key, JSON.stringify({
      slug: "fixture", owner: "first@example.test", baseHash: "public-revision", savedAt: "", article: { ...article, summary: "Left behind" },
    }));
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json(snapshot(null)))
      .mockResolvedValueOnce(Response.json({ ok: true, draftVersion: 2 }))
      .mockImplementation(async () => Response.json(snapshot(null))));
    mocks.inline = true;
    render(view(editor));
    await user.click(await screen.findByRole("button", { name: "Dismiss" }));
    expect(window.sessionStorage.getItem(key)).toBeNull();
    await editInline(user, "Preview summary", "Kept until saved");
    await waitFor(() => expect(window.sessionStorage.getItem(key)).toContain("Kept until saved"));
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Private draft saved. Published content has not changed.");
    await waitFor(() => expect(window.sessionStorage.getItem(key)).toBeNull());
  });
});

describe("save mode stays visible on the editor bar", () => {
  const posts = (request: ReturnType<typeof vi.fn>) => request.mock.calls
    .filter(([, init]) => init?.method === "POST")
    .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>);
  const modeSwitch = () => screen.getByRole("switch", { name: /^Save mode:/ });

  it("shows an admin's live or draft mode and switches it without opening the menu", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(snapshot(null))));
    render(view(state));
    expect(await screen.findByRole("switch", { name: "Save mode: Editing live" })).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
    await user.click(modeSwitch());
    expect(modeSwitch()).toHaveAccessibleName("Save mode: Private draft");
    expect(modeSwitch()).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("button", { name: "Save draft" })).toBeTruthy();
    expect(window.localStorage.getItem("dosewiki:article-autosave")).toBe("off");
    await user.click(screen.getByRole("button", { name: "Editing options" }));
    expect(screen.queryByRole("menuitemcheckbox")).toBeNull();
    expect(screen.queryByText(/Autosave is paused/)).toBeNull();
  });

  it("shows an editor a proposal badge instead of a live switch", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(snapshot(null))));
    render(view({ ...state, role: "editor" }));
    await screen.findByText("Published article loaded");
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText("Private draft · Admin review")).toBeTruthy();
  });

  it("explains a draft-paused live mode on the bar and discards the draft to resume live in one step", async () => {
    const user = userEvent.setup();
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json(snapshot(ownerSummary)))
      .mockResolvedValueOnce(Response.json({ discarded: true, draft: null, draftVersion: 1 }))
      .mockImplementation(async () => Response.json(snapshot(null)));
    vi.stubGlobal("fetch", request);
    render(view(state));
    expect(await screen.findByRole("switch", { name: "Save mode: Live paused" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/Live editing is paused while you have a saved private draft/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Publish draft" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Discard draft & resume live" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Discard your private article draft?" })).getByRole("button", { name: "Discard draft and resume live" }));
    await waitFor(() => expect(posts(request)).toEqual([expect.objectContaining({ action: "discardDraft" })]));
    expect(await screen.findByRole("switch", { name: "Save mode: Editing live" })).toBeTruthy();
    expect(screen.queryByText(/Live editing is paused/)).toBeNull();
    expect(screen.getByText("Public article")).toBeTruthy();
  });

  it("pauses live mode over unsaved edits and resumes once they are discarded", async () => {
    const user = userEvent.setup();
    const request = vi.fn(async () => Response.json(snapshot(null)));
    vi.stubGlobal("fetch", request);
    mocks.inline = true;
    render(view(state));
    await user.click(await screen.findByRole("switch", { name: "Save mode: Editing live" }));
    await user.click(screen.getByRole("button", { name: "Edit Preview title" }));
    const input = screen.getByRole("textbox", { name: "Edit Preview title" });
    fireEvent.change(input, { target: { value: "Renamed fixture" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await screen.findByText("Unsaved local edits");
    await user.click(modeSwitch());
    expect(modeSwitch()).toHaveAccessibleName("Save mode: Live paused");
    expect(screen.getByText("Live editing is paused until you publish or discard the edits already here.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Publish edits" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Discard edits" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Discard your unsaved edits?" })).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(modeSwitch()).toHaveAccessibleName("Save mode: Editing live"));
    expect(screen.queryByText(/Live editing is paused/)).toBeNull();
    expect(posts(request)).toHaveLength(0);
  });

  it("offers Resume live only when nothing is waiting to publish", () => {
    const base = { wantsLive: true, canPublish: true, ready: true, armed: false, hasDraft: false, hold: true, changeCount: 0 };
    expect(describeLivePause(base)?.resume).toBe("resume");
    expect(describeLivePause({ ...base, changeCount: 2 })?.resume).toBe("discardEdits");
    expect(describeLivePause({ ...base, hasDraft: true })?.resume).toBe("discardDraft");
    expect(describeLivePause({ ...base, armed: true })).toBeNull();
    expect(describeLivePause({ ...base, wantsLive: false })).toBeNull();
    expect(describeLivePause({ ...base, canPublish: false })).toBeNull();
  });
});

describe("article history from changed fields", () => {
  const history = [{
    revisionId: "rev-1", actorEmail: "other@example.test", createdAt: "2026-01-01T12:00:00.000Z",
    changes: [{ path: "summary", before: "Earlier wording", after: "Public article" }],
    summary: "Summary: tidy wording", baseHash: "earlier-revision", resultHash: "public-revision",
  }];

  it("renders history and the restore preview from changes alone", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("dosewiki:article-autosave", "off");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ...snapshot(null), history })));
    render(view(state));
    await screen.findByText("Published article loaded");
    await user.click(screen.getByRole("button", { name: /^Review/ }));
    const review = await screen.findByRole("dialog", { name: "Review article changes" });
    await user.click(within(review).getByRole("button", { name: "Article history" }));
    expect(within(review).getByText("Summary: tidy wording")).toBeVisible();
    expect(within(review).getByText("Earlier wording")).toBeVisible();
    await user.click(within(review).getByRole("button", { name: "Review restore" }));
    const restore = await screen.findByRole("dialog", { name: "Confirm live article restore" });
    expect(within(restore).getByTestId("article-change").textContent).toBe("Public article to Earlier wording");
  });
});
