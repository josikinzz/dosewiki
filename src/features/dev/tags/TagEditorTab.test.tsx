// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { SubstanceArticle } from "@/schema";
import { buildTagRegistry } from "@/data/tags/tagRegistry";
import { useDevArticlesState } from "../context/useDevArticlesState";
import type { DevCommitControls } from "../pages/useDevModeSaveActions";
import { TagEditorTab } from "./TagEditorTab";
import { tagChanges } from "./tagEditorModel";

vi.setConfig({ testTimeout: 15_000 });

const source = "Benzodiazepines";
const target = "Depressants";
const summary = "Merged “Benzodiazepines” into “Depressants” · 2 articles changed · 9 total";
const originals = ["Alprazolam", "Diazepam", "C", "D", "E", "F", "G", "H", "I"].map((title, index) => ({
  title,
  slug: title.toLowerCase(),
  index_categories: index < 2 ? [source, target] : [target],
})) as unknown as SubstanceArticle[];

const fetchRegistry = vi.fn();
const hydrateArticlesNow = vi.fn();
const requestCommit = vi.fn();
const scroll = vi.fn();
let editor: ReturnType<typeof useDevArticlesState>;

vi.mock("../context/DevModeContext", () => ({
  useDevMode: () => ({ ...editor, articleHydration: { hydrateArticlesNow } }),
}));

function Harness({ destination = "proposal" }: { destination?: DevCommitControls["destination"] }) {
  editor = useDevArticlesState(originals);
  const count = editor.articles.filter((article, index) => article !== editor.getOriginalArticles()[index]).length;
  return (
    <TagEditorTab
      commit={{
        destination, notice: null, rebase: null, isSaving: false, hasPendingChanges: count > 0,
        blockedReason: null, canCommit: count > 0, requestCommit, dismissNotice: vi.fn(), health: null, dialog: null,
        scope: count ? [{ id: "articles", label: "Articles", count, countLabel: String(count), diff: "tags" }] : [],
      }}
      hasDatasetChanges={count > 0}
      datasetMarkdown="+ tags"
      onCopyDatasetMarkdown={async () => {}}
      onDownloadDatasetMarkdown={vi.fn()}
    />
  );
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  vi.stubGlobal("fetch", fetchRegistry);
  fetchRegistry.mockResolvedValue({ ok: true, json: async () => ({ ok: true, entries: originals }) });
  hydrateArticlesNow.mockResolvedValue({ ok: true, articles: originals });
  HTMLElement.prototype.scrollIntoView = scroll;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

async function prepareMerge() {
  const user = userEvent.setup();
  render(<Harness />);
  const input = await screen.findByLabelText("New label");
  await user.clear(input);
  await user.type(input, "depressants");
  expect(input).toHaveAccessibleDescription(/leaves “Depressants” on 9 articles in total/);
  expect(scroll.mock.instances).toContain(input.closest("form"));
  return user;
}

it("reveals the merge before Enter and keeps its identity in staged changes, review and Undo after export", async () => {
  const user = await prepareMerge();
  expect(screen.queryByLabelText("Result")).toBeNull();
  expect(screen.getByText(/No changes staged/)).toBeVisible();
  expect(screen.getByRole("link", { name: /in Substances/ })).toHaveAttribute("href", "/dev/articles");
  await user.keyboard("{Enter}");
  const undo = await screen.findByRole("button", { name: "Undo merge" });
  expect(editor.articles[0].index_categories).toEqual([target]);
  expect(screen.getByRole("list", { name: "Tags changed" })).toHaveTextContent(summary);
  expect(screen.getByText(summary, { selector: "footer span" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Review changes" }));
  expect(screen.getByText("Working changes")).toHaveFocus();
  await user.click(screen.getByRole("button", { name: /Submit for review/ }));
  const review = render(requestCommit.mock.calls[0][0]);
  expect(review.container).toHaveTextContent(summary);
  await user.click(screen.getByRole("button", { name: /Show the full diff/ }));
  await user.click(screen.getByRole("button", { name: "Download .diff" }));
  expect(await screen.findByText("Dataset diff downloaded.")).toBeVisible();
  expect(undo).toBeEnabled();
  await user.click(undo);
  expect(await screen.findByText(/Merge undone/)).toBeVisible();
  expect(editor.articles).toEqual(originals);
  expect(screen.queryByRole("list", { name: "Tags changed" })).toBeNull();
});

it("retains Undo after a failed edit and replaces it only on success", async () => {
  const user = await prepareMerge();
  await user.click(screen.getByRole("button", { name: /Merge into/ }));
  await screen.findByRole("button", { name: "Undo merge" });
  const input = screen.getByLabelText("New label");
  await user.clear(input);
  await user.type(input, "Sedatives");
  hydrateArticlesNow.mockResolvedValueOnce({ ok: false });
  await user.keyboard("{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent(/could not be loaded/);
  expect(screen.getByRole("button", { name: "Undo merge" })).toBeEnabled();
  await user.keyboard("{Enter}");
  await user.click(await screen.findByRole("button", { name: "Undo rename" }));
  expect(await screen.findByText(/Rename undone/)).toBeVisible();
  expect(screen.getByRole("list", { name: "Tags changed" })).toHaveTextContent(summary);
  expect(screen.queryByRole("button", { name: /Undo/ })).toBeNull();
});

it("restores only unchanged articles and identifies the skipped article", async () => {
  const user = await prepareMerge();
  await user.keyboard("{Enter}");
  const undo = await screen.findByRole("button", { name: "Undo merge" });
  act(() => editor.updateArticleAt(1, { ...editor.articles[1], index_categories: ["Edited"] }));
  await user.click(undo);
  expect(await screen.findByText(/Restored 1 of 2. Diazepam changed/)).toBeVisible();
  expect(editor.articles[0]).toBe(originals[0]);
  expect(editor.articles[1].index_categories).toEqual(["Edited"]);
  expect(screen.queryByText(/Merge undone/)).toBeNull();
  expect(screen.queryByText(summary)).toBeNull();
});

it("never infers a merge from overlapping article sets alone", () => {
  const before = buildTagRegistry([{ ...originals[0], index_categories: [source] }, originals[2]]);
  const after = buildTagRegistry([{ ...originals[0], index_categories: [target] }, originals[2]]);
  expect(tagChanges(before, after).map((change) => change.kind)).toEqual(["gone", "count"]);
});

it.each(["proposal", "production"] as const)("explains %s removal before and after confirmation", async (destination) => {
  const user = userEvent.setup();
  render(<Harness destination={destination} />);
  await user.click(await screen.findByRole("tab", { name: "Remove" }));
  const guidance = destination === "proposal" ? /Submit your changes for review/ : /commit to production/;
  expect(screen.getByText(guidance, { selector: "p" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Remove from 2 articles" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText("Alprazolam")).toBeVisible();
  expect(dialog.getByText("Diazepam")).toBeVisible();
  expect(dialog.getByText(guidance)).toBeVisible();
  await user.click(dialog.getByRole("button", { name: "Remove from 2 articles" }));
  expect(await screen.findByText(/Taken off 2 articles/)).toHaveTextContent(guidance);
});

it("keeps the last list with a retry when automatic refresh fails", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  await screen.findByRole("listbox");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  fetchRegistry.mockResolvedValueOnce({ ok: false, status: 503 });
  act(() => editor.updateArticleAt(0, { ...originals[0], index_categories: ["Edited"] }));
  act(() => editor.markChangesSaved());
  expect(await screen.findByRole("alert")).toHaveTextContent(/list shows what loaded before/);
  expect(screen.getByRole("listbox")).toHaveTextContent(source);
  await user.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(fetchRegistry).toHaveBeenCalledTimes(3);
  expect(log).toHaveBeenCalledWith("Unable to load the tag registry.", expect.any(Error));
});

it("retains the merge and single-step Undo across diff copy and an empty field", async () => {
  const user = await prepareMerge();
  await user.keyboard("{Enter}");
  await screen.findByRole("button", { name: "Undo merge" });
  await user.click(screen.getByRole("button", { name: /Show the full diff/ }));
  await user.click(screen.getByRole("button", { name: "Copy diff" }));
  expect(await screen.findByText("Dataset diff copied to clipboard.")).toBeVisible();
  await user.click(screen.getByRole("button", { name: /Chemical class/ }));
  expect(screen.getByRole("list", { name: "Tags changed" })).toHaveTextContent(summary);
  await user.click(screen.getByRole("button", { name: "Undo merge" }));
  expect(await screen.findByLabelText("New label")).toHaveValue(source);
  expect(screen.queryByRole("button", { name: /Undo/ })).toBeNull();
});

it("reports every skipped article if none can safely be restored", async () => {
  const user = await prepareMerge();
  await user.keyboard("{Enter}");
  const undo = await screen.findByRole("button", { name: "Undo merge" });
  act(() => editor.replaceArticles(editor.articles.map((article) => ({ ...article }))));
  await user.click(undo);
  expect(await screen.findByRole("alert")).toHaveTextContent("Restored 0 of 2. Alprazolam, Diazepam changed");
  expect(editor.articles[0].index_categories).toEqual([target]);
  expect(screen.queryByRole("button", { name: /Undo/ })).toBeNull();
});

it("combines explicit merges into one destination and counts shared articles once", () => {
  const before = buildTagRegistry([
    { ...originals[0], index_categories: [source, "Other"] },
    originals[1],
    originals[2],
  ]);
  const after = buildTagRegistry(originals.slice(0, 3).map((article) => ({ ...article, index_categories: [target] })));
  expect(tagChanges(before, after, [
    { field: "index_categories", fromTag: source, toTag: target, affectedCount: 2 },
    { field: "index_categories", fromTag: "Other", toTag: target, affectedCount: 1 },
  ])).toEqual([expect.objectContaining({
    kind: "merged", tag: target, from: [source, "Other"], affectedCount: 2, before: 2, after: 3,
  })]);
});

it("keeps search, keyboard selection and return focus working with the short-window list", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  const list = await screen.findByRole("listbox");
  expect(list.style.maxHeight).toContain("clamp(9rem");
  await user.keyboard("/");
  const search = screen.getByRole("searchbox", { name: "Search tags" });
  expect(search).toHaveFocus();
  await user.type(search, "depr");
  expect(screen.getByText(/Your search hides this tag/)).toBeVisible();
  await user.keyboard("{Escape}");
  expect(search).toHaveValue("");
  list.focus();
  await user.keyboard("{ArrowDown}");
  expect(screen.getByRole("option", { selected: true })).toHaveTextContent(target);
  await user.click(screen.getByRole("button", { name: "Back to list" }));
  expect(list).toHaveFocus();
  expect(scroll.mock.instances).toContain(list);
});

it("clears draft merge history and Undo when the saved articles become the baseline", async () => {
  const user = await prepareMerge();
  await user.keyboard("{Enter}");
  await screen.findByRole("button", { name: "Undo merge" });
  fetchRegistry.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, entries: editor.articles }) });
  act(() => editor.markChangesSaved());
  await waitFor(() => expect(screen.getByRole("listbox")).not.toHaveTextContent(source));
  expect(screen.queryByRole("button", { name: /Undo/ })).toBeNull();
  expect(screen.queryByText(summary)).toBeNull();
  expect(screen.queryByRole("list", { name: "Tags changed" })).toBeNull();
});
