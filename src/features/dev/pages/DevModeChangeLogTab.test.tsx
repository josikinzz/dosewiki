// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { initialChangeLogEntries, type ChangeLogEntry } from "@/data/changelog/changeLog";
import { normalizeProfiles } from "@/data/userProfiles";
import { DevModeChangeLogTab } from "./DevModeChangeLogTab";
import { useDevChangelogFeed, type ChangelogFeedWindow } from "./useDevChangelogFeed";
import { useDevModeChangeLog } from "./useDevModeChangeLog";

vi.setConfig({ testTimeout: 15_000 });

const caffeine = { id: 1, title: "Caffeine", slug: "caffeine" };
const nicotine = { id: 2, title: "Nicotine", slug: "nicotine" };
const profiles = normalizeProfiles([{ key: "RIVER88", displayName: "River Okafor" }]);
const excerpt = "-old nicotine line\n+new nicotine line";
const bulk = {
  id: "bulk",
  createdAt: "2026-12-01T18:00:00Z",
  articles: [caffeine, nicotine],
  markdown: `# Caffeine · #1\n\n+other article\n\n# Nicotine · #2\n\n${excerpt}\n`,
  commit: { sha: "", url: "", message: "Dev editor update - Mixed source and text" },
  submittedBy: null,
} satisfies ChangeLogEntry;

function save(index: number, message = "Inline edit — summary"): ChangeLogEntry {
  return {
    ...bulk,
    id: `save-${index}`,
    articles: [nicotine],
    submittedBy: index % 5 === 0 ? "river88" : "OTHER",
    markdown: "-old text\n+source in prose",
    commit: { ...bulk.commit, message },
  };
}

function Tab({ entries, feedWindow }: { entries: ChangeLogEntry[]; feedWindow: ChangelogFeedWindow }) {
  const controller = useDevModeChangeLog({ changeLogEntries: entries, feedWindow, enableStickyPanels: false });
  return <DevModeChangeLogTab controller={controller} contributorProfiles={profiles} />;
}

function mount(entries: ChangeLogEntry[], archivedIds = new Set<string>()) {
  const feedWindow = {
    archivedIds, loadedCount: entries.length, hasMore: false, atServerCap: false,
    loading: false, loadMore: vi.fn(), error: null, retrying: false, retry: vi.fn(),
  };
  render(<Tab entries={entries} feedWindow={feedWindow} />);
}

function Feed() {
  const { changeLogEntries, feedWindow } = useDevChangelogFeed({});
  return <Tab entries={changeLogEntries} feedWindow={feedWindow} />;
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const search = () => screen.getByRole("searchbox");
const changeType = () => screen.getByRole("combobox", { name: "Change type" });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

describe("Change log", () => {
  it.each([0, 1])("keeps a failed older page retryable with %i matching loaded saves", async (matches) => {
    const rows = Array.from({ length: 130 }, (_, index) => {
      const target = index < matches || index === 120;
      const entry = save(index, target ? "Added a source — Field notes" : "Removed a source — Other");
      return { ...entry, entryId: entry.id, message: entry.commit.message };
    });
    const fetchHistory = vi.fn()
      .mockResolvedValueOnce(Response.json(rows.slice(0, 100)))
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(Response.json(rows));
    vi.stubGlobal("fetch", fetchHistory);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    render(<QueryClientProvider client={client}><Feed /></QueryClientProvider>);
    await screen.findByText("Latest 100 saves");
    fireEvent.change(search(), { target: { value: "Field notes" } });
    fireEvent.change(changeType(), { target: { value: "source" } });
    fireEvent.click(button("Load older saves"));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not load older saves");
    expect(alert).toHaveTextContent(`Results cover ${100 + initialChangeLogEntries.length} loaded saves.`);
    expect(screen.queryAllByRole("article")).toHaveLength(matches);
    expect(screen.queryByText(/That is every/)).toBeNull();
    expect(search()).toHaveValue("Field notes");
    expect(changeType()).toHaveValue("source");

    fireEvent.change(search(), { target: { value: "" } });
    expect(button("Show 20 more")).toBeVisible();
    expect(alert).toBeVisible();
    fireEvent.change(search(), { target: { value: "Field notes" } });
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await screen.findByText(`${matches + 1} of ${130 + initialChangeLogEntries.length} loaded saves match`);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getAllByRole("article")).toHaveLength(matches + 1);
    expect(search()).toHaveValue("Field notes");
    expect(changeType()).toHaveValue("source");
    expect(fetchHistory.mock.calls.map(([url]) => url)).toEqual([
      "/api/editor/changelog?limit=100", "/api/editor/changelog?limit=200", "/api/editor/changelog?limit=200",
    ]);
  });

  it("matches the byline and stored key, and keeps the exact Saved by picker", async () => {
    const user = userEvent.setup();
    mount(Array.from({ length: 30 }, (_, index) => save(index)));
    expect(button("Open 20 visible saves")).toBeVisible();
    fireEvent.keyDown(window, { key: "/" });
    expect(search()).toHaveFocus();
    for (const query of ["River Okafor", "Okafor", "River", "river88", " RIVER   OKAFOR "]) {
      fireEvent.change(search(), { target: { value: query } });
      expect(screen.getByText("6 of 30 loaded saves match")).toBeVisible();
      expect(screen.getAllByText("by River Okafor")).toHaveLength(6);
    }
    fireEvent.click(button("Clear the search"));
    HTMLElement.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    await user.click(screen.getByRole("combobox", { name: "Saved by" }));
    await user.click(await screen.findByRole("option", { name: /River Okafor/ }));
    expect(screen.getByText("By River Okafor")).toBeVisible();
    expect(screen.getAllByRole("article")).toHaveLength(6);
  });

  it("filters by summary kind even for mixed saves, counts folded filters and clears them", () => {
    mount([save(0, "Added a source — Journal"), save(1, "Removed a source — Report"), save(2), bulk]);
    fireEvent.change(changeType(), { target: { value: "source" } });
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(button(/Added a source/)).toBeVisible();
    expect(button(/Removed a source/)).toBeVisible();
    expect(button(/Filters.*1 active/)).toBeVisible();
    expect(screen.getByRole("group", { name: "Active filters, 1" })).toHaveTextContent("Source changes");
    fireEvent.click(button("Remove the change type filter"));
    expect(changeType()).toHaveDisplayValue("All changes");
    fireEvent.change(changeType(), { target: { value: "prose" } });
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(button(/reworded/i)).toBeVisible();
    fireEvent.change(changeType(), { target: { value: "bulk" } });
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(button(/Updated 2 articles/)).toBeVisible();
    fireEvent.click(button(/Clear all/));
    expect(changeType()).toHaveDisplayValue("All changes");
    expect(screen.getAllByRole("article")).toHaveLength(4);
  });

  it("keeps a blank custom range open and restores Any date on chip removal", () => {
    mount([bulk]);
    fireEvent.click(button("Custom"));
    expect(screen.getByLabelText("From")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-01-01" } });
    fireEvent.click(button("Remove the date filter"));
    expect(button("Any date")).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByLabelText("From")).toBeNull();
  });

  it("distinguishes missing attribution from archive provenance", () => {
    mount([bulk, save(0)], new Set(["save-0"]));
    expect(button(/Author not recorded/)).not.toHaveTextContent("Archive");
    expect(button(/by River Okafor/)).toHaveTextContent("Archive");
    expect(screen.getByTitle("From the site archive")).toBeVisible();
  });

  it("copies and downloads exactly the preview, then switches both actions to the full save", async () => {
    const user = userEvent.setup();
    const copy = vi.spyOn(navigator.clipboard, "writeText");
    const downloads: string[] = [];
    const createObjectURL = vi.fn((_blob: Blob) => "blob:diff");
    vi.stubGlobal("URL", class extends URL {
      static createObjectURL = createObjectURL;
      static revokeObjectURL = vi.fn();
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    mount([bulk]);
    await user.click(button(/Updated 2 articles/));
    await user.click(button(/Nicotine.*show only its saves/));
    expect(screen.queryByText("+other article")).toBeNull();
    expect(screen.getByText("+new nicotine line")).toBeVisible();
    await user.click(button("Copy Nicotine diff"));
    expect(copy).toHaveBeenLastCalledWith(excerpt);
    expect(screen.getByText("Copied Nicotine diff to clipboard.")).toBeVisible();
    await user.click(button("Download Nicotine diff"));
    expect(screen.getByText("Download started for Nicotine diff.")).toBeVisible();

    await user.click(button("Show the whole save"));
    expect(screen.getByText("+other article")).toBeVisible();
    await user.click(button("Copy full save (2 articles)"));
    expect(copy).toHaveBeenLastCalledWith(bulk.markdown);
    expect(screen.getByText("Copied full save (2 articles) to clipboard.")).toBeVisible();
    await user.click(button("Download full save (2 articles)"));
    expect(screen.getByText("Download started for full save (2 articles).")).toBeVisible();
    expect(downloads).toEqual([
      "changelog-nicotine-2026-12-01T18-00-00Z.diff",
      "changelog-full-save-2-articles-2026-12-01T18-00-00Z.diff",
    ]);
    const texts = await Promise.all(createObjectURL.mock.calls.map(([blob]) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    })));
    expect(texts).toEqual([excerpt, bulk.markdown]);
    await user.click(button(/Caffeine.*show only its saves/));
    expect(button("Copy Caffeine diff")).toBeVisible();
    expect(screen.queryByText("Download started for full save (2 articles).")).toBeNull();
    expect(screen.queryByText("+new nicotine line")).toBeNull();
  });

  it("keeps a filtered article accessible beyond the first six in a bulk save", () => {
    const others = Array.from({ length: 12 }, (_, index) => ({
      id: index + 3, title: `Article ${index}`, slug: `article-${index}`,
    }));
    const articles = [caffeine, ...others, nicotine];
    mount([{
      ...bulk,
      articles,
      markdown: articles.map(({ title }) => `# ${title}\n+${title} edit`).join("\n\n"),
    }]);
    fireEvent.click(button(/Updated 14 articles/));
    fireEvent.click(button("Show 8 more articles"));
    const pivot = button(/Nicotine.*show only its saves/);
    pivot.focus();
    fireEvent.click(pivot);
    expect(pivot).toHaveFocus();
    fireEvent.click(button("Show fewer articles"));
    expect(button(/Nicotine.*show only its saves/)).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("link", { name: /Open Nicotine article/ })).toBeVisible();
    expect(button("Copy Nicotine diff")).toBeVisible();
    fireEvent.click(button("Show the whole save"));
    expect(button("Download full save (14 articles)")).toBeVisible();
    fireEvent.click(button("Show only Nicotine"));
    expect(button("Download Nicotine diff")).toBeVisible();
  });

  it("requires a deliberate switch to the whole save if the article cannot be isolated", () => {
    mount([{ ...bulk, markdown: "# Caffeine\n+other article" }]);
    fireEvent.click(button(/Updated 2 articles/));
    fireEvent.click(button(/Nicotine.*show only its saves/));
    expect(screen.getByText(/no separate diff for Nicotine/)).toBeVisible();
    expect(screen.queryByRole("button", { name: /^(Copy|Download)/ })).toBeNull();
    fireEvent.click(button("Show the whole save"));
    expect(button("Copy full save (2 articles)")).toBeVisible();
  });
});
