// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DraftRecoveryProvider } from "@/features/dev/recovery/DraftRecoveryContext";
import { createDraftRecoveryStore, recoveryActorKey } from "@/features/dev/recovery/draftRecovery";
import { contentHash } from "../../../../../lib/proposals/contentHash";
import { emptyWritingDraft } from "./writingEditorModel";
import { WritingTab } from "./WritingTab";

vi.setConfig({ testTimeout: 15_000 });

const actor = "writer@example.com";
const row = {
  title: "Saved post", slug: "saved", kind: "blog", status: "draft", body_raw: "First paragraph", bodyFormat: "markdown",
  baseRevision: "a".repeat(64),
  history: [{ revision: "v1", createdAt: "2026-05-01", actorEmail: actor, before: { body_raw: "Earlier" }, after: { body_raw: "First paragraph", slug: "saved" } }],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
});

async function openWriting(canApprove = false, initialSlug = "about") {
  const posts: unknown[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      posts.push(JSON.parse(String(init.body)));
      return Response.json({ proposalId: "proposal-123456" });
    }
    if (url.includes("about")) return Response.json({ aboutMarkdown: "Live" });
    return Response.json(url.includes("?slug") ? { article: row } : { articles: [row] });
  });
  render(
    <DraftRecoveryProvider actor={actor}>
      <WritingTab contributorProfiles={[]} initialSlug={initialSlug} canApprove={canApprove} />
    </DraftRecoveryProvider>,
  );
  await screen.findByDisplayValue(initialSlug === "about" ? "Live" : row.title);
  return posts;
}

function click(name: string | RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
}

it("filters without replacing or converting the draft and asks only on actual replacement or keyboard submission", async () => {
  const posts = await openWriting();
  expect(screen.getByText(/Ask an admin to edit subjective effects/)).toBeVisible();
  click("New article");
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Original article" } });
  click(/^Blog posts/);
  expect(screen.getByText("Preview, as an article")).toBeVisible();
  expect(screen.getByText(/The page lives at \/articles\/original-article/)).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  click("New post");
  expect(screen.getByRole("dialog", { name: "Discard changes to Original article?" })).toBeVisible();
  click("Keep editing");
  fireEvent.keyDown(window, { key: "s", ctrlKey: true });
  expect(screen.getByRole("dialog", { name: "Submit “Original article” for review?" })).toBeVisible();
  expect(posts).toHaveLength(0);
  click("Keep editing");
  click("Submit for review");
  await screen.findByText("Submitted for review");
  expect(posts).toEqual([expect.objectContaining({ payload: { writing: expect.objectContaining({ kind: "article" }) } })]);
});

it("retains an existing post across filters and view switches, with errors visible outside folded details", async () => {
  const posts = await openWriting(false, "saved");
  click(/^Blog posts/);
  const body = screen.getByLabelText("Body") as HTMLTextAreaElement;
  expect(screen.getAllByRole("textbox").slice(0, 2)).toEqual([screen.getByLabelText("Title"), body]);
  fireEvent.change(body, { target: { value: "Edited paragraph" } });
  body.setSelectionRange(2, 6);
  body.scrollTop = 44;
  click(/^Articles/);
  expect(screen.getByText(/Open blog post/)).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  click("Preview");
  expect(body).not.toBeVisible();
  click("Write");
  expect(screen.getByLabelText("Body")).toBe(body);
  expect([body.selectionStart, body.selectionEnd, body.scrollTop]).toEqual([2, 6, 44]);
  click(/^Post details/);
  fireEvent.change(screen.getByLabelText("Cover image"), { target: { value: "invalid" } });
  click(/^Post details/);
  expect(screen.getByRole("button", { name: /^Post details/ })).toHaveTextContent("Use a full https://");
  expect(screen.getByRole("button", { name: "Submit for review" })).toBeDisabled();
  click(/^Post details/);
  fireEvent.change(screen.getByLabelText("Cover image"), { target: { value: "" } });
  const teaser = screen.getByLabelText("Teaser");
  fireEvent.change(teaser, { target: { value: "a".repeat(501) } });
  click(/^Post details/);
  expect(screen.getByRole("button", { name: /^Post details/ })).toHaveTextContent("500 characters or fewer");
  expect(screen.getByRole("button", { name: "Submit for review" })).toBeDisabled();
  click(/^Post details/);
  fireEvent.change(teaser, { target: { value: "Blurb" } });
  fireEvent.keyDown(body, { key: "s", metaKey: true });
  const dialog = screen.getByRole("dialog", { name: "Submit “Saved post” for review?" });
  expect(posts).toHaveLength(0);
  fireEvent.click(within(dialog).getByText("Submit for review"));
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0]).toMatchObject({ payload: { writing: { kind: "blog", body: "Edited paragraph" } } });
});

it("links admins to effects, reviews sparse history and confirms admin saves", async () => {
  const posts = await openWriting(true, "saved");
  expect(screen.getByRole("link", { name: /^effects index/ })).toHaveAttribute("href", "/effects");
  click(/writer@example.com/);
  const review = screen.getByLabelText("Review document changes");
  expect(review).toHaveTextContent("Body");
  expect(review).toHaveTextContent("Earlier");
  expect(review).not.toHaveTextContent("Address");
  expect(screen.getByText("Details").parentElement).not.toHaveAttribute("open");
  fireEvent.change(screen.getByLabelText("Body"), { target: { value: "New text" } });
  fireEvent.keyDown(window, { key: "s", ctrlKey: true });
  expect(screen.getByRole("dialog", { name: "Save “Saved post” as a draft?" })).toBeVisible();
  expect(posts).toHaveLength(0);
});

it("preserves an unanswered legacy checkpoint and migrates it once to the chosen kind", async () => {
  const store = createDraftRecoveryStore(recoveryActorKey(actor)!);
  const draft = { ...emptyWritingDraft(), title: "Found text", slug: "found" };
  store.write({ tool: "writing", record: "new", baseline: contentHash(null), draft });
  await openWriting();
  click("New article");
  click(/^About page/);
  expect(store.read("writing", "new")?.draft).toEqual(draft);
  click("New article");
  click("Restore as blog post");
  expect(screen.getByText("Preview, as a blog post")).toBeVisible();
  expect(store.read("writing", "new")).toBeNull();
  expect(store.read("writing", "new:blog")?.draft).toEqual(draft);
  expect(store.read("writing", "new:article")).toBeNull();
  cleanup();
  await openWriting();
  click("New article");
  expect(screen.queryByText("Restore")).toBeNull();
  click(/^Blog posts/);
  click("New post");
  click("Restore");
  expect(screen.getByLabelText("Title")).toHaveValue("Found text");
});

it("checkpoints a new article under its original kind after browsing blog posts", async () => {
  const store = createDraftRecoveryStore(recoveryActorKey(actor)!);
  await openWriting();
  click("New article");
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "My article" } });
  click(/^Blog posts/);
  fireEvent(window, new Event("pagehide"));
  expect(store.read("writing", "new:article")?.draft).toMatchObject({ title: "My article" });
  expect(store.read("writing", "new:blog")).toBeNull();
  expect(store.read("writing", "new")).toBeNull();
  click("New post");
  click("Discard changes");
  expect(screen.getByText("Preview, as a blog post")).toBeVisible();
  expect(screen.getByLabelText("Title")).toHaveValue("");
  expect(store.read("writing", "new:article")).toBeNull();
});

it("keeps a legacy pending save bound to the original operation and destination", async () => {
  const store = createDraftRecoveryStore(recoveryActorKey(actor)!);
  const draft = { ...emptyWritingDraft(), title: "Blog draft", slug: "blog-draft" };
  const pending = { body: JSON.stringify({ ...draft, kind: "blog", intent: "save-unpublished" }), id: "original-id" };
  store.write({ tool: "writing", record: "new", baseline: contentHash(null), draft, pending });
  const posts = await openWriting(true);
  click("New article");
  expect(screen.queryByText("Restore as article")).toBeNull();
  click("Restore as blog post");
  expect(store.read("writing", "new:blog")?.pending).toEqual(pending);
  expect(screen.getByLabelText("Title")).toBeDisabled();
  expect(screen.getByText("Retry publication confirmation")).toBeVisible();
  expect(posts).toHaveLength(0);
});
