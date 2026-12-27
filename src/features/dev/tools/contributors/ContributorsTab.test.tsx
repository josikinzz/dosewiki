// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ContributorsTab, type ContributorsTabProps } from "./ContributorsTab";

vi.setConfig({ testTimeout: 15_000 });

const profiles = ["Halcyon", "Mira", "Sam", "Zoe"].map((displayName) => ({
  key: displayName.toUpperCase(), displayName, aliases: [], bio: "", avatarUrl: null, links: [], hasCustomBio: false,
}));
const revision = "2026-09-15T12:00:00.000Z";
const nextRevision = "2026-09-15T12:01:00.000Z";

function setup(options: Partial<ContributorsTabProps> = {}, loseFirst = false) {
  const posts: string[] = [];
  const reads: string[] = [];
  const saved = new Map<string, Record<string, unknown>>();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      posts.push(String(init.body));
      const body = JSON.parse(String(init.body));
      saved.set(body.key, { ...body, updatedAt: nextRevision });
      if (loseFirst && posts.length === 1) throw new Error("Connection lost");
      return Response.json({ ok: true, revision: nextRevision });
    }
    const key = new URL(url, "https://example.org").searchParams.get("key")!;
    reads.push(key);
    const profile = profiles.find((entry) => entry.key === key);
    return Response.json({
      profile: { updatedAt: profile ? revision : null, ...profile, key, displayName: profile?.displayName ?? "New", ...saved.get(key) },
      works: [{ slug: "one", title: "First work" }],
      reports: [{ slug: "two", title: "First report", authorName: "Sam" }],
    });
  }));
  const user = userEvent.setup();
  const props = { profiles, canApprove: true, canEdit: true, isDirectoryLoading: false, sessionProfileKey: "SAM", ...options };
  const { rerender } = render(<ContributorsTab {...props} />);
  return { user, reads, posts, refresh: (profiles: ContributorsTabProps["profiles"]) => rerender(<ContributorsTab {...props} profiles={profiles} />) };
}

const button = (name: string) => screen.getByRole("button", { name });
const option = (name: string) => screen.getByRole("option", { name: new RegExp(name) });
const nameField = () => screen.findByRole("textbox", { name: "Display name" });
const change = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
async function confirmAction(label: string) {
  await waitFor(() => expect(button(label)).toBeEnabled());
  fireEvent.click(button(label));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: label }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("min-width"), addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Contributor roster", () => {
  it("keeps the auto-opened draft through matches, zero results and Escape, guarding an explicit switch", async () => {
    const { reads } = setup();
    const bio = await screen.findByRole("textbox", { name: "Bio" });
    change(bio, "Working draft");
    const search = screen.getByRole("searchbox");
    change(search, "Mira");
    expect(option("Mira")).toBeInTheDocument();
    expect(screen.getByText("Open: Halcyon")).toBeInTheDocument();
    fireEvent.click(button("Show in list"));
    expect(option("Halcyon")).toHaveAttribute("aria-selected", "true");
    change(search, "nobody");
    expect(screen.getByText("No profile matches that search.")).toBeInTheDocument();
    expect(button("Clear the search")).toBeInTheDocument();
    fireEvent.keyDown(search, { key: "Escape" });
    expect(search).toHaveValue("");
    expect(reads).toEqual(["HALCYON"]);
    fireEvent.click(option("Mira"));
    expect(screen.getByRole("dialog", { name: "Leave this profile?" })).toBeInTheDocument();
    fireEvent.click(button("Keep editing"));
    expect(bio).toHaveValue("Working draft");
    fireEvent.click(option("Mira"));
    fireEvent.click(button("Discard changes"));
    expect(await nameField()).toHaveValue("Mira");
  });

  it.each(["work", "report"])("pins a draft with only a %s order change", async (item) => {
    const { reads, refresh } = setup();
    await nameField();
    fireEvent.click(button(`Curate First ${item}`));
    refresh([{ ...profiles[0], key: "ADA", displayName: "Ada" }, ...profiles]);
    change(screen.getByRole("searchbox"), "Mira");
    expect(button(`Un-curate First ${item}`)).toBeInTheDocument();
    expect(reads).toEqual(["HALCYON"]);
    fireEvent.click(option("Mira"));
    expect(screen.getByRole("dialog", { name: "Leave this profile?" })).toBeInTheDocument();
  });

  it("keeps focus and the active option together for consecutive arrows until Enter", async () => {
    const { user } = setup();
    await nameField();
    const list = screen.getByRole("listbox");
    list.focus();
    for (const name of ["Mira", "Sam", "Zoe"]) {
      await user.keyboard("{ArrowDown}");
      await screen.findByDisplayValue(name);
      expect(list).toHaveFocus();
      expect(list).toHaveAttribute("aria-activedescendant", option(name).id);
    }
    await user.keyboard("{Enter}");
    expect(screen.getByRole("heading", { name: "Editing Zoe" })).toHaveFocus();
    await user.click(option("Mira"));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Editing Mira" })).toHaveFocus());
  });

  it("starts narrow screens in the list and supports explicit entry and return", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("max-width") }));
    const { user, reads } = setup();
    const list = screen.getByRole("listbox");
    const pane = screen.getByRole("region", { name: "Profile" });
    pane.scrollIntoView = vi.fn();
    list.focus();
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(reads).toEqual([]);
    await user.keyboard("{Enter}");
    expect(await nameField()).toHaveValue("Mira");
    await user.click(button("Back to list"));
    expect(list).toHaveFocus();
  });

  it("keeps the focused link and its error above a growing save bar and the on-screen keyboard", async () => {
    const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0 });
    const scrollBy = vi.fn();
    vi.stubGlobal("visualViewport", viewport);
    vi.stubGlobal("scrollBy", scrollBy);
    const { user } = setup({ canApprove: false, canEdit: false });
    await nameField();
    await user.click(button("Add link"));
    const label = screen.getByRole("textbox", { name: "Link 1 label" });
    const url = screen.getByRole("textbox", { name: "Link 1 URL" });
    const bar = document.querySelector<HTMLElement>('footer[aria-label="Save"]')!;
    change(label, "Portfolio");
    const error = document.getElementById(url.getAttribute("aria-describedby")!)!;
    vi.spyOn(url, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 640, 300, 44));
    vi.spyOn(error, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 690, 300, 24));
    vi.spyOn(bar, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 667, 390, 177));
    await user.tab();
    expect(url).toHaveFocus();
    await waitFor(() => expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 59 })));
    expect(bar.parentElement?.style.getPropertyValue("--profile-save-height")).toBe("177px");
    viewport.height = 460;
    viewport.dispatchEvent(new Event("resize"));
    await waitFor(() => expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 266 })));
  });
});

describe("Profile publication", () => {
  it("keeps the original confirmation, body and operation ID across edits and a read-only check", async () => {
    const { posts } = setup({}, true);
    const name = await nameField();
    change(name, "Original name");
    change(screen.getByRole("textbox", { name: "Bio" }), "Confirmed bio");
    fireEvent.click(screen.getByRole("checkbox", { name: /Archival profile/ }));
    await confirmAction("Save profile");
    change(name, "Later name");
    expect(screen.getByText("Unconfirmed save for Original name (HALCYON)")).toBeInTheDocument();
    fireEvent.click(button("Check saved version"));
    const check = await screen.findByRole("dialog");
    expect(await within(check).findByText("Confirmed bio")).toBeInTheDocument();
    fireEvent.click(button("Back to edits"));
    expect(name).toHaveValue("Later name");
    expect(posts).toHaveLength(1);
    fireEvent.keyDown(window, { ctrlKey: true, key: "s" });
    const retry = await screen.findByRole("dialog", { name: "Retry the original save for Original name?" });
    expect(retry).toHaveTextContent("the name, bio and archival flag");
    expect(retry).toHaveTextContent("Archival profile: off to on.");
    fireEvent.click(within(retry).getByRole("button", { name: "Retry original save" }));
    await screen.findByText(/Confirmed the original save for Original name/);
    expect(posts).toEqual([posts[0], posts[0]]);
    expect(JSON.parse(posts[0])).toMatchObject({ key: "HALCYON", displayName: "Original name", expectedUpdatedAt: revision, operationId: expect.any(String) });
    // The receipt arrives before the profile reload supplies the next revision.
    await screen.findByRole("heading", { name: "Editing Original name" });
    expect(name).toHaveValue("Later name");
    expect(button("Save profile")).toBeEnabled();
    await confirmAction("Save profile");
    expect(JSON.parse(posts[2])).toMatchObject({ displayName: "Later name", expectedUpdatedAt: nextRevision });
    expect(JSON.parse(posts[2]).operationId).not.toBe(JSON.parse(posts[0]).operationId);
  });

  it("never carries a lost response into a different person's save", async () => {
    const { posts } = setup({}, true);
    change(await nameField(), "Original");
    await confirmAction("Save profile");
    change(await nameField(), "Halcyon");
    fireEvent.click(option("Mira"));
    expect(screen.getByRole("dialog")).toHaveTextContent("original save may already be live");
    fireEvent.click(button("Discard changes"));
    expect(await nameField()).toHaveValue("Mira");
    change(await nameField(), "New Mira");
    await confirmAction("Save profile");
    expect(JSON.parse(posts[1])).toMatchObject({ key: "MIRA", displayName: "New Mira", expectedUpdatedAt: revision });
    expect(JSON.parse(posts[1]).operationId).not.toBe(JSON.parse(posts[0]).operationId);
  });

  it("keeps edits and retry identity when the saved version cannot be read", async () => {
    const { posts } = setup({}, true);
    const name = await nameField();
    change(name, "Original");
    await confirmAction("Save profile");
    change(name, "");
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: "Read failed" }, { status: 503 }));
    fireEvent.click(button("Check saved version"));
    expect(await screen.findByText("Read failed")).toBeInTheDocument();
    fireEvent.click(button("Back to edits"));
    await confirmAction("Retry original save");
    expect(posts).toEqual([posts[0], posts[0]]);
    expect(name).toHaveValue("");
    expect(button("Save profile")).toBeDisabled();
  });

  it("explains a first save and links the missing name to its field", async () => {
    setup({ canEdit: false, canApprove: false, profiles: [], sessionProfileKey: "NEW" });
    const name = await nameField();
    expect(name).toBeRequired();
    expect(screen.getByText(/Your first save publishes/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /View public profile/ })).toBeNull();
    change(name, "  ");
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription(/Enter a display name/);
    expect(button("Save profile")).toBeDisabled();
    fireEvent.click(button("Add a display name before saving."));
    expect(name).toHaveFocus();
    change(name, "Ada");
    expect(name).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByText("Enter a display name.")).toBeNull();
    expect(button("Save profile")).toBeEnabled();
  });

  it("describes limited access before opening a read-only profile", async () => {
    setup({ canApprove: false, viewerEmail: "sam@example.org" });
    expect(screen.getByText(/Open a profile to view it/)).toBeInTheDocument();
    expect(await nameField()).toBeDisabled();
    expect(screen.getByText(/No one has claimed/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /View public profile/ })).toHaveAttribute("href", "/contributors/halcyon");
  });
});
