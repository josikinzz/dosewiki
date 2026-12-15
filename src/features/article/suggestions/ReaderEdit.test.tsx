// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditAction, ReaderEdit, useEditSlots } from "./ReaderEdit";
import { changeExcerpt, type SuggestionSource } from "./suggestion";

vi.mock("next/navigation", () => ({ useSelectedLayoutSegments: () => [] }));

const source: SuggestionSource = {
  slug: "example", locale: "en", title: "Example", revision: "a".repeat(64),
  fields: [
    { path: "title", label: "Title", section: "identification", text: "Example" },
    { path: "summary", label: "Summary", section: "summary", text: "First description" },
    { path: "history_culture.content", label: "History", section: "history_culture", text: "Original" },
  ],
};

function Article() {
  const slots = useEditSlots();
  return <>
    <EditAction />
    <input aria-label="Other article control" />
    {slots?.field?.("title", "Example")}
    {slots?.section?.("introduction")}
    {slots?.section?.("history-culture")}
    <a href="/another">Next article</a>
  </>;
}

function setup() {
  const fetch = vi.spyOn(globalThis, "fetch");
  render(<ReaderEdit slug="example"><Article /></ReaderEdit>);
  return { fetch, user: userEvent.setup() };
}
afterEach(() => vi.restoreAllMocks());

describe("reader edit mode", () => {
  it("only loads after Edit, keeps the article mounted, and retains drafts through a failed submission", async () => {
    const { user, fetch } = setup();
    const control = screen.getByLabelText("Other article control");
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockResolvedValueOnce(Response.json(source))
      .mockResolvedValueOnce(Response.json({ ok: true }))
      .mockResolvedValueOnce(Response.json({ ok: true, id: "private", status: "received" }, { status: 202 }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const summary = await screen.findByRole("textbox", { name: "Edit Summary" });
    expect(summary).toHaveFocus();
    expect(summary).toHaveValue("First description");
    expect(fetch).toHaveBeenCalledWith("/api/article-feedback/fields?slug=example&locale=en");
    await user.type(summary, " revised");
    await user.click(screen.getByRole("button", { name: "Edit History and culture" }));
    const history = screen.getByRole("textbox", { name: "Edit History" });
    await user.type(history, " update");
    await user.click(screen.getByRole("button", { name: /Review 2/ }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText(/Why this change/), "Explanation");
    const submit = dialog.getByRole("button", { name: "Submit edits" });
    await user.click(submit);
    expect(await dialog.findByRole("alert")).toHaveTextContent("Your edits are still here");
    await user.click(submit);
    await user.click(await dialog.findByRole("button", { name: "Back to article" }));
    expect(screen.getByLabelText("Other article control")).toBe(control);
    expect(fetch).toHaveBeenCalledTimes(3);
    const [, init] = fetch.mock.calls[1];
    expect(fetch.mock.calls[2]).toEqual(fetch.mock.calls[1]);
    expect(JSON.parse(String(init?.body)).edit).toEqual({
      revision: source.revision, locale: "en", note: "Explanation",
      changes: [{ path: "summary", next: "First description revised" }, { path: "history_culture.content", next: "Original update" }],
    });
  });

  it("allows retry on a failed read and guards unsent work on navigation and cancel", async () => {
    const { user, fetch } = setup();
    fetch.mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(Response.json(source));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(await screen.findByRole("button", { name: "Retry" }));
    await user.click(await screen.findByRole("button", { name: "Edit Title" }));
    const title = screen.getByRole("textbox", { name: "Edit Title" });
    fireEvent.change(title, { target: { value: "New title" } });
    await user.click(screen.getByRole("link", { name: "Next article" }));
    await user.click(await screen.findByRole("button", { name: "Keep editing" }));
    expect(title).toHaveValue("New title");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(await screen.findByRole("button", { name: "Discard edits" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps both ends of a changed passage and leaves adjacent emoji intact", () => {
    const prefix = "A".repeat(4000) + "🌱" + "x".repeat(64);
    const suffix = "y".repeat(64) + "🌱" + "B".repeat(4000);
    const result = changeExcerpt({ ...source.fields[1], text: prefix + "old" + suffix, next: prefix + "new" + suffix });
    expect(result.before).toBe("…🌱" + "x".repeat(64) + "old" + "y".repeat(64) + "🌱…");
    expect(result.after).toBe(result.before.replace("old", "new"));
  });
});
