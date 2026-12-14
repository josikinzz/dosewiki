// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DevShortcutsProvider, useDevShortcutList } from "@/features/dev/components/devShortcuts";
import { PlaylistsTab } from "./PlaylistsTab";
import { summaryOf, type OwnedPlaylist } from "./playlistsModel";

vi.setConfig({ testTimeout: 15_000 });

const endpoint = "/api/dev/replications/playlists";
const saved: OwnedPlaylist = {
  key: "study", title: "Study", editable: true, replication_slugs: ["one", "two"],
  updated_at: "2026-12-10T00:00:00Z", updated_by: null, owner_email: null,
};

function matches(...slugs: string[]) {
  return Response.json({
    candidates: slugs.map((slug) => ({
      slug, title: `Work ${slug}`, artist: "An artist", type: "image", thumbnail_url: null, url: null, duration: null,
    })),
  });
}

function ShortcutList() {
  const shortcuts = useDevShortcutList();
  return <output aria-label="Shortcuts">{shortcuts.map((shortcut) => shortcut.label).join(", ")}</output>;
}

function renderTab({
  playlist = saved,
  list = () => Response.json({ playlists: [summaryOf(playlist)] }),
  search = (_query: string): Response | Promise<Response> => matches("one", "two"),
  conflict = false,
} = {}) {
  const requests = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === endpoint && init?.method === "POST" && conflict) return Response.json({}, { status: 409 });
    if (init?.method) throw new Error("Unexpected write");
    if (url === endpoint) return list();
    if (url === `${endpoint}/${playlist.key}`) return Response.json({ playlist });
    if (url.startsWith("/api/dev/replications/playlist-candidates?")) {
      const params = new URL(url, window.location.origin).searchParams;
      const slugs = params.get("slugs");
      return slugs ? matches(...slugs.split(",")) : search(params.get("q") ?? "");
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal("fetch", requests);
  render(<DevShortcutsProvider><ShortcutList /><PlaylistsTab isAdmin={false} /></DevShortcutsProvider>);
  return requests;
}

beforeEach(() => {
  window.history.replaceState({}, "", "/dev/playlists");
  vi.stubGlobal("CSS", { ...globalThis.CSS, escape: (text: string) => text });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const nameField = () => screen.getByRole("textbox", { name: "Name" });
const searchField = () => screen.getByRole("searchbox", { name: "Search works" });
const change = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const dialog = () => within(screen.getByRole("dialog"));
const order = () => within(screen.getByRole("list", { name: "Playlist order" }))
  .getAllByRole("listitem").map((row) => row.dataset.playlistEntry);

async function openStudy() {
  fireEvent.click(await screen.findByRole("button", { name: /Study/ }));
  await screen.findByText("Work one");
}

it("keeps a new draft and its exact order until the curator explicitly confirms discard", async () => {
  renderTab();
  await screen.findByText("Study");
  click("New playlist");
  change(nameField(), "Study list");
  change(searchField(), "art");
  fireEvent.click(await screen.findByRole("button", { name: "Add all 2" }));
  click("Move Work two up");
  click("Discard edits");
  expect(screen.getByRole("dialog")).toHaveTextContent("Study list");
  expect(screen.getByRole("dialog")).toHaveTextContent("clears the new draft");
  click("Keep editing");
  expect(nameField()).toHaveValue("Study list");
  expect(order()).toEqual(["two", "one"]);
  click("Discard edits");
  click("Discard changes");
  expect(nameField()).toHaveValue("");
  expect(screen.queryByRole("list", { name: "Playlist order" })).toBeNull();
  expect(button("Discard edits")).toBeDisabled();
});

it("reviews the new first work, keeps gallery copies and restores the saved playlist on discard", async () => {
  renderTab();
  await openStudy();
  change(nameField(), "Other name");
  click("Move Work two up");
  click("Save playlist");
  expect(screen.getByRole("dialog")).toHaveTextContent("First work: Work two.");
  expect(screen.getByRole("dialog")).toHaveTextContent("galleries that already copied it stay as they are");
  click("Cancel");
  click("Discard edits");
  expect(screen.getByRole("dialog")).toHaveTextContent("restores the saved version of “Study”");
  click("Discard changes");
  expect(nameField()).toHaveValue("Study");
  expect(order()).toEqual(["one", "two"]);
  expect(button("Save playlist")).toBeDisabled();
  click("Remove Work one");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(order()).toEqual(["two"]);
});

it("guards edits made after a failed switch when retrying the other playlist", async () => {
  const other = { ...summaryOf(saved), key: "other", title: "Other" };
  const requests = renderTab({ list: () => Response.json({ playlists: [summaryOf(saved), other] }) });
  await openStudy();
  requests.mockResolvedValueOnce(Response.json({ error: "Unavailable" }, { status: 503 }));
  click(/Other/);
  await screen.findByRole("button", { name: "Try again" });
  change(nameField(), "New edits");
  click("Try again");
  expect(screen.getByRole("dialog")).toHaveTextContent("New edits");
  click("Keep editing");
  expect(nameField()).toHaveValue("New edits");
});

it("keeps stale matches unavailable through debounce, late success, failure and retry", async () => {
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => { finish = resolve; });
  const search = vi.fn()
    .mockReturnValueOnce(matches("one", "three", "four"))
    .mockReturnValueOnce(pending)
    .mockReturnValueOnce(Response.json({ error: "Offline" }, { status: 503 }))
    .mockReturnValueOnce(matches("five", "six"));
  renderTab({ search });
  await openStudy();
  const field = searchField();
  change(field, " Blue   sky ");
  expect(await screen.findByRole("button", { name: "Add all 2" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Add Work one" })).toBeNull();
  change(field, "blue sky");
  expect(button("Add Work three")).toBeEnabled();
  change(field, "slow");
  const expectNoMatches = () => {
    expect(screen.queryByRole("list", { name: "Search results" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Add (all|Work)/ })).toBeNull();
  };
  expect(screen.getByText("Searching")).toBeVisible();
  expectNoMatches();
  await waitFor(() => expect(search).toHaveBeenCalledWith("slow"));
  change(field, "next");
  expect(await screen.findByText(/Search failed: Offline/)).toBeVisible();
  await act(async () => finish(matches("late")));
  expectNoMatches();
  expect(order()).toEqual(["one", "two"]);
  click("Try again");
  expect(screen.getByText("Searching")).toBeVisible();
  expectNoMatches();
  fireEvent.click(await screen.findByRole("button", { name: "Add Work five" }));
  expect(order()).toEqual(["one", "two", "five"]);
  fireEvent.keyDown(field, { key: "Escape" });
  expectNoMatches();
  expect(search.mock.calls.flat()).toEqual(["blue sky", "slow", "next", "next"]);
});

it("uses the button validation and focuses the described Name field for both save shortcuts", async () => {
  const requests = renderTab();
  await screen.findByText("Study");
  click("New playlist");
  const input = nameField();
  change(input, "!!!");
  expect(button("Create playlist")).toBeDisabled();
  expect(input).toHaveAttribute("aria-invalid", "true");
  expect(input).toHaveAccessibleDescription(/Use letters or numbers in the name/);
  for (const modifier of [{ ctrlKey: true }, { metaKey: true }]) {
    searchField().focus();
    expect(fireEvent.keyDown(searchField(), { key: "s", ...modifier })).toBe(false);
    expect(input).toHaveFocus();
    expect(screen.queryByRole("dialog")).toBeNull();
  }
  expect(requests).toHaveBeenCalledTimes(1);
  change(input, "Study list");
  expect(input).not.toHaveAttribute("aria-invalid");
  expect(button("Create playlist")).toBeEnabled();
  fireEvent.keyDown(input, { key: "s", ctrlKey: true });
  expect(dialog().getByRole("button", { name: "Create playlist" })).toBeEnabled();
});

it("jumps to the single search field from a long playlist and describes the matching move controls", async () => {
  renderTab({ playlist: { ...saved, replication_slugs: ["one", ...Array.from({ length: 22 }, (_, i) => `art-${i}`)] } });
  await openStudy();
  expect(order()).toHaveLength(20);
  const jump = button("Add works");
  expect(jump).toHaveTextContent("/");
  fireEvent.click(jump);
  expect(searchField()).toHaveFocus();
  expect(screen.getByText(/Drag the handle or open/)).toHaveClass("sm:hidden");
  expect(screen.getByText(/use the arrows/)).toHaveClass("hidden", "sm:inline");
  expect(button("More for Work one")).toBeEnabled();
  jump.focus();
  fireEvent.keyDown(jump, { key: "/" });
  expect(searchField()).toHaveFocus();
});

it("leaves read-only playlists without edit controls", async () => {
  renderTab({ playlist: { ...saved, editable: false } });
  await openStudy();
  expect(screen.getByRole("heading", { name: "Viewing Study" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Add works" })).toBeNull();
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(screen.queryByText(/use the arrows/)).toBeNull();
});

it.each([8, 9])("advertises filter only when present at %i playlists", async (count) => {
  const playlists = Array.from({ length: count }, (_, i) => ({ ...summaryOf(saved), key: `list-${i}`, title: `List ${i}` }));
  renderTab({ list: () => Response.json({ playlists }) });
  await screen.findByText("List 0");
  const shortcuts = screen.getByLabelText("Shortcuts");
  const filter = screen.queryByRole("searchbox", { name: "Filter playlists" });
  if (count === 8) {
    expect(shortcuts).toBeEmptyDOMElement();
    expect(filter).toBeNull();
    expect(fireEvent.keyDown(document.body, { key: "/" })).toBe(true);
  } else {
    await waitFor(() => expect(shortcuts).toHaveTextContent("Filter playlists"));
    fireEvent.keyDown(document.body, { key: "/" });
    expect(filter).toHaveFocus();
  }
});

it.each([{}, { playlists: "invalid" }, { playlists: [null] }])("offers retry for malformed data %j and accepts an empty array", async (invalid) => {
  const list = vi.fn().mockReturnValueOnce(Response.json(invalid)).mockReturnValueOnce(Response.json({ playlists: [] }));
  renderTab({ list });
  expect(await screen.findByText("Could not load playlists")).toBeVisible();
  expect(screen.queryByText("No playlists yet")).toBeNull();
  click("Try again");
  expect(await screen.findByText("No playlists yet")).toBeVisible();
});

it("keeps a copyable snapshot of the latest local order through a conflict reload", async () => {
  renderTab({ conflict: true });
  await openStudy();
  change(nameField(), "Local title");
  click("Save playlist");
  fireEvent.click(dialog().getByRole("button", { name: "Save playlist" }));
  await screen.findByRole("button", { name: "Load the latest version" });
  click("Move Work two up");
  click("Load the latest version");
  const snapshot = () => dialog().getByRole("textbox", { name: "Draft name and work order" });
  const expected = "Local title\n1. Work two (two)\n2. Work one (one)";
  expect(snapshot()).toHaveValue(expected);
  click("Load latest");
  await screen.findByRole("button", { name: "View previous draft" });
  expect(order()).toEqual(["one", "two"]);
  click("View previous draft");
  expect(snapshot()).toHaveValue(expected);
});
