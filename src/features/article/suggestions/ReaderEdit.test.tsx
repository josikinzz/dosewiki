// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UiLocaleProvider } from "@/i18n/client";
import { ArticleOpening } from "../components/ArticleReadingFlow.client";
import frame from "../InlineField.module.css";
import { useEditSlots } from "../EditSlots";
import { EditAction, ReaderEdit } from "./ReaderEdit";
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
    {slots?.field?.("summary", <p>First description</p>, "div")}
    <nav><a href="#introduction">Introduction</a></nav>
    {slots?.section?.("introduction")}
    {slots?.field?.("history_culture.content", "Original")}
    {slots?.field?.("duration.routes[0].stages.peak", "1-2 hours")}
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
    // The first click also transforms the lazy editor module on a cold test worker.
    await act(() => vi.dynamicImportSettled());
    await user.click(await screen.findByRole("button", { name: "Edit Summary" }));
    const summary = await screen.findByRole("textbox", { name: "Edit Summary" });
    expect(summary).toHaveFocus();
    expect(summary).toHaveValue("First description");
    expect(fetch).toHaveBeenCalledWith("/api/article-feedback/fields?slug=example&locale=en");
    await user.type(summary, " revised");
    await user.click(screen.getByRole("button", { name: "Edit History" }));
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
    await waitFor(() => expect(title).toHaveFocus());
    await user.click(screen.getByRole("button", { name: "Exit" }));
    await user.click(await screen.findByRole("button", { name: "Discard edits" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps Edit and the summary composer available on empty public articles only", async () => {
    const { rerender, container } = render(<ArticleOpening />);
    expect(container).toBeEmptyDOMElement();
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({
      ...source, fields: source.fields.map((field) => ({ ...field, text: "" })),
    }));
    rerender(<ReaderEdit slug="example"><ArticleOpening /></ReaderEdit>);
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(await screen.findByRole("button", { name: "Edit Summary" }));
    expect(await screen.findByRole("textbox", { name: "Edit Summary" })).toHaveFocus();
  });

  it("keeps drafts through history navigation until discard, with focus restored on review close", async () => {
    const user = userEvent.setup();
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json(source));
    const page = <ReaderEdit key="example" slug="example"><Article /></ReaderEdit>;
    const other = <ReaderEdit key="other" slug="other"><Article /></ReaderEdit>;
    const { rerender } = render(page);
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(await screen.findByRole("button", { name: "Edit Summary" }));
    const summary = await screen.findByRole("textbox", { name: "Edit Summary" });
    await user.type(summary, " edited");
    await user.click(screen.getByRole("button", { name: /Review 1/ }));
    await user.type(await screen.findByLabelText(/Why this change/), "My note");
    await user.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(summary).toHaveFocus());

    // Next replaces the page on same-document history traversal.
    fireEvent.popState(window);
    rerender(other);
    expect(screen.queryByRole("textbox", { name: "Edit Summary" })).toBeNull();
    fireEvent.popState(window);
    rerender(page);
    const restored = await screen.findByRole("textbox", { name: "Edit Summary" });
    expect(restored).toHaveValue("First description edited");
    expect(fetch).toHaveBeenCalledOnce();
    await user.click(screen.getByRole("button", { name: /Review 1/ }));
    expect(await screen.findByLabelText(/Why this change/)).toHaveValue("My note");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(restored).toHaveFocus());
    await user.click(screen.getByRole("button", { name: "Exit" }));
    await user.click(await screen.findByRole("button", { name: "Discard edits" }));
    rerender(other);
    rerender(page);
    expect(screen.getByRole("button", { name: "Edit" })).toBeVisible();
  });

  it("isolates editions and keeps a pending submission locked across remounts", async () => {
    const user = userEvent.setup();
    let accept!: (response: Response) => void;
    const receipt = new Promise<Response>((resolve) => { accept = resolve; });
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json(source))
      .mockReturnValueOnce(receipt);
    const page = (locale: "es" | "en") => (
      <UiLocaleProvider locale={locale}><ReaderEdit slug="example"><Article /></ReaderEdit></UiLocaleProvider>
    );
    const { rerender } = render(page("en"));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(await screen.findByRole("button", { name: "Edit Summary" }));
    await user.type(await screen.findByRole("textbox", { name: "Edit Summary" }), " revised");
    await user.click(screen.getByRole("button", { name: /Review 1/ }));
    await user.click(await screen.findByRole("button", { name: "Submit edits" }));
    rerender(page("es"));
    expect(screen.queryByRole("dialog")).toBeNull();
    rerender(page("en"));
    expect(await screen.findByRole("button", { name: "Sending" })).toBeDisabled();
    accept(Response.json({ ok: true, id: "receipt", status: "received" }, { status: 202 }));
    expect(await screen.findByText("Edits submitted")).toBeVisible();
    rerender(page("es"));
    rerender(page("en"));
    expect(screen.getByRole("button", { name: "Edit" })).toBeVisible();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("replaces passages, groups typing into undo steps, and cancels only the current visit", async () => {
    const { user, fetch } = setup();
    fetch.mockResolvedValueOnce(Response.json({ ...source, fields: [...source.fields,
      { path: "history_culture.addition", section: "history_culture", label: "New information", text: "" },
    ] }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(await screen.findByRole("button", { name: "Edit Summary" }));
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByText("First description", { selector: "p" })).toBeNull();
    const input = screen.getByRole("textbox", { name: "Edit Summary" });
    await user.type(input, " changed");
    await user.click(screen.getByLabelText("Other article control"));
    expect(screen.getByText("First description changed")).toBeVisible();
    expect(screen.getByText("Introduction")).toHaveClass(frame.changedSection);
    await user.click(screen.getByRole("button", { name: "Edit Summary" }));
    await user.type(screen.getByLabelText("Edit Summary"), " again{Escape}");
    expect(screen.getByText("First description changed")).toBeVisible();
    await user.click(screen.getByRole("button", { name: /Add information/ }));
    await user.type(screen.getByRole("textbox", { name: "Edit History and culture" }), "New detail");
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("button", { name: "Review 1 edit" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Redo" }));
    expect(screen.getByRole("button", { name: "Review 2 edits" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Undo · Summary" }));
    expect(screen.getByText("Introduction")).not.toHaveClass(frame.changedSection);
    await user.click(screen.getByRole("button", { name: "Your edits" }));
    expect(screen.getByText("New information", { exact: false })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Exit" }));
    await user.click(await screen.findByRole("button", { name: "Discard edits" }));
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("preserves incomplete ranges, validates bounds, and reviews the corrected values", async () => {
    const { user, fetch } = setup();
    fetch.mockResolvedValueOnce(Response.json({ ...source, fields: [...source.fields, {
      path: "duration.routes[0].stages.peak", section: "dosage", label: "Peak", text: "1-2 hours",
      range: { min: 1, max: 2, unit: "hours" },
    }] })).mockResolvedValueOnce(Response.json({ ok: true, status: "received", id: "test" }, { status: 202 }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(await screen.findByRole("button", { name: "Edit Peak" }));
    fireEvent.change(screen.getByLabelText("Maximum"), { target: { value: "0" } });
    expect(screen.getByRole("button", { name: "Done" })).toBeDisabled();
    await user.click(screen.getByLabelText("Other article control"));
    await user.click(screen.getByRole("button", { name: "Check range" }));
    expect(screen.getByLabelText("Maximum")).toHaveValue("0");
    fireEvent.change(screen.getByLabelText("Maximum"), { target: { value: "3" } });
    await user.click(screen.getByRole("button", { name: "Review 1 edit" }));
    const review = within(await screen.findByRole("dialog"));
    await user.click(review.getByRole("button", { name: "Submit edits" }));
    await user.click(await review.findByRole("button", { name: "Back to article" }));
    expect(JSON.parse(String(fetch.mock.calls[1][1]?.body)).edit.changes).toEqual([
      { path: "duration.routes[0].stages.peak", next: "1-3 hours" },
    ]);
  });

  it("undoes an invalid range in one step after reopening it, and sends an explicit removal", async () => {
    const { user, fetch } = setup();
    const path = "duration.routes[0].stages.peak";
    fetch.mockResolvedValueOnce(Response.json({ ...source, fields: [...source.fields, {
      path, section: "dosage", label: "Peak", text: "1-2 hours", range: { min: 1, max: 2, unit: "hours" },
    }] })).mockResolvedValueOnce(Response.json({ ok: true, status: "received", id: "test" }, { status: 202 }));
    const click = async (name: string) => user.click(await screen.findByRole("button", { name }));
    await click("Edit");
    await click("Edit Peak");
    fireEvent.change(screen.getByLabelText("Maximum"), { target: { value: "0" } });
    await user.click(screen.getByLabelText("Other article control"));
    await click("Check range");
    await click("Undo");
    expect(screen.getByRole("button", { name: "Review" })).toBeDisabled();
    await click("Edit Peak");
    expect(screen.getByLabelText("Maximum")).toHaveValue("2");
    fireEvent.change(screen.getByLabelText("Minimum"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Maximum"), { target: { value: "" } });
    expect(screen.getByRole("button", { name: "Done" })).toBeDisabled();
    await click("Suggest removal");
    await click("Edit Peak");
    await click("Restore range");
    expect(screen.getByLabelText("Minimum")).toHaveValue("1");
    await click("Suggest removal");
    await click("Review 1 edit");
    expect(screen.getByRole("dialog").querySelector("del")).toHaveTextContent("1-2 hours");
    await click("Submit edits");
    await click("Back to article");
    expect(JSON.parse(String(fetch.mock.calls[1][1]?.body)).edit.changes).toEqual([{ path, next: "" }]);
  });

  it("returns focus to Your edits when a temporary extra field disappears", async () => {
    const { user, fetch } = setup();
    fetch.mockResolvedValueOnce(Response.json({ ...source, fields: [...source.fields, {
      path: "identification.cas_number", section: "identification", label: "CAS", text: "Original CAS",
    }] }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const more = (await screen.findAllByRole("button", { name: "More fields" }))[0];
    await user.click(more);
    await user.click(screen.getByRole("button", { name: "Edit CAS" }));
    await user.type(screen.getByRole("textbox", { name: "Edit CAS" }), " revised");
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(more);
    const drawer = screen.getByRole("button", { name: "Your edits" });
    await user.click(drawer);
    await user.click(screen.getByRole("button", { name: /Original CAS revised/ }));
    expect(screen.getByRole("textbox", { name: "Edit CAS" })).toHaveFocus();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(drawer).toHaveFocus());
    await user.click(screen.getByRole("button", { name: "Exit" }));
    await user.click(await screen.findByRole("button", { name: "Discard edits" }));
  });

  it("keeps both ends of a changed passage and leaves adjacent emoji intact", () => {
    const prefix = "A".repeat(4000) + "🌱" + "x".repeat(64);
    const suffix = "y".repeat(64) + "🌱" + "B".repeat(4000);
    const result = changeExcerpt({ ...source.fields[1], text: prefix + "old" + suffix, next: prefix + "new" + suffix });
    expect(result.before).toBe("…🌱" + "x".repeat(64) + "old" + "y".repeat(64) + "🌱…");
    expect(result.after).toBe(result.before.replace("old", "new"));
  });
});
