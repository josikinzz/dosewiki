// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ReplicationStudioTab } from "./ReplicationStudioTab";
import { publicationSummary, SelectedWorks } from "./SelectedWorks";
import type { StudioRow } from "./replicationStudioModel";

vi.setConfig({ testTimeout: 15_000 });

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSelectedLayoutSegments: () => null }));
vi.mock("./useReplicationCorpus", () => ({ useReplicationCorpus: () => corpus }));

const effects = [
  { name: "Drifting", slug: "drifting" },
  { name: "Color Enhancement", slug: "color-enhancement" },
];

const first: StudioRow = {
  id: "one", slug: "first-work", title: "First work", artist: "Curator", artist_url: null,
  type: "image", format: "png", role: "replication", publication_state: "published",
  effect_name: "Drifting", effect_slug: "drifting", effect_tags: [], credit_line: null,
  thumbnail_url: "/small.png", url: "/art.png", duration: null, file_size: null, created_at: "",
};
const second: StudioRow = {
  ...first, id: "two", slug: "second-work", title: "Second work", publication_state: "unpublished",
  effect_name: "Color Enhancement", effect_slug: "color-enhancement", rights_status: "creator-retained",
  source_url: "https://example.org/original",
};
const corpus = {
  load: { status: "ready" }, rows: [first, second], effects, artists: ["Curator"],
  effectNames: new Map(effects.map(({ slug, name }) => [slug, name])),
  busy: false, feedback: null, setFeedback: vi.fn(), saveSingle: vi.fn(),
  applyBulk: vi.fn().mockResolvedValue(true), publishRows: vi.fn(), reload: vi.fn(),
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
});

function studio(initialWidth = 1440, rows = [first, second]) {
  let width = initialWidth;
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      const breakpoint = query.match(/min-width: (\d+)px/);
      return breakpoint ? width >= Number(breakpoint[1]) : false;
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }));
  corpus.rows = rows;
  render(<ReplicationStudioTab />);
  return (next: number) => act(() => {
    width = next;
    listeners.forEach((listener) => listener());
  });
}

function card(name: RegExp) {
  return within(screen.getByRole("listbox", { name: "Replications" })).getByRole("option", { name });
}

function selectRange() {
  fireEvent.click(card(/First work/));
  fireEvent.click(card(/Second work/), { shiftKey: true });
}

describe("Replication Studio inspector", () => {
  it("keeps a dirty single draft, validation, caret and discard guard across both layout changes", async () => {
    const resize = studio();
    fireEvent.click(card(/First work/));
    const artist = screen.getByLabelText("Artist");
    fireEvent.change(artist, { target: { value: "My edit" } });
    fireEvent.change(screen.getByLabelText("Source"), { target: { value: "invalid" } });
    artist.focus();
    (artist as HTMLInputElement).setSelectionRange(2, 3);
    for (const width of [1000, 1440]) {
      resize(width);
      const input = screen.getByLabelText<HTMLInputElement>("Artist");
      expect(input).toHaveValue("My edit");
      expect(input).toHaveFocus();
      expect([input.selectionStart, input.selectionEnd]).toEqual([2, 3]);
      expect(screen.getByText("Unsaved changes")).toBeVisible();
      expect(screen.getByText(/Enter a full address/)).toBeVisible();
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    }
    fireEvent.click(card(/Second work/));
    fireEvent.click(await screen.findByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText("Artist")).toHaveValue("My edit");
    expect(corpus.saveSingle).not.toHaveBeenCalled();
  });

  it("retains the bulk draft at 1023 and 1024 and discards only on confirmation", async () => {
    const resize = studio();
    selectRange();
    const artist = screen.getByLabelText("Set artist for all");
    artist.focus();
    fireEvent.change(artist, { target: { value: "New credit" } });
    for (const width of [1024, 1023, 1024, 390]) {
      resize(width);
      expect(screen.getByLabelText("Set artist for all")).toHaveValue("New credit");
      expect(screen.getByLabelText("Set artist for all")).toHaveFocus();
      expect(screen.getByRole("button", { name: "Apply to 2" })).toBeEnabled();
    }
    fireEvent.click(screen.getByRole("button", { name: "Close the inspector" }));
    fireEvent.click(await screen.findByRole("button", { name: "Discard changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    resize(1440);
    selectRange();
    expect(screen.getByLabelText("Set artist for all")).toHaveValue("");
    expect(corpus.applyBulk).not.toHaveBeenCalled();
  });

  it("keeps hidden targets visible by name, explains publication and applies without publishing", async () => {
    studio();
    expect(screen.getByText("Saves update published works immediately.")).toBeVisible();
    expect(screen.queryByText("2 works")).toBeNull();
    selectRange();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search replications" }), { target: { value: "Drifting" } });
    expect(screen.getByText(/2 selected · 1 hidden by filters/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Show selected" }));
    const popover = await screen.findByRole("dialog", { name: "Selected works" });
    expect(popover).toHaveTextContent("Second work");
    expect(popover).toHaveTextContent("Unpublished · Hidden by filters");
    fireEvent.keyDown(popover, { key: "Escape" });
    fireEvent.change(screen.getByLabelText("Set artist for all"), { target: { value: "New credit" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply to 2" }));
    const dialog = await screen.findByRole("dialog", { name: "Apply to 2 works?" });
    expect(dialog).toHaveTextContent("1 published work updates immediately. 1 stays unpublished.");
    expect(dialog).toHaveTextContent("Artist: New credit");
    expect(dialog).toHaveTextContent("First work");
    expect(dialog).toHaveTextContent("Second work");
    fireEvent.click(within(dialog).getByRole("button", { name: "Apply to 2" }));
    await waitFor(() => expect(corpus.applyBulk).toHaveBeenCalledWith([first, second], { artist: "New credit" }));
    expect(corpus.publishRows).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Publish 1" }));
    const publish = await screen.findByRole("dialog", { name: "Publish Second work?" });
    expect(publish).not.toHaveTextContent("First work");
  });

  it("keeps every name in large batches and accounts for suppressed duplicates", () => {
    const rows = Array.from({ length: 10 }, (_, index) => ({ ...first, id: String(index), title: `Work ${index}` }));
    rows[9].publication_state = "duplicate-suppressed";
    render(<SelectedWorks rows={rows} hiddenIds={new Set()} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(10);
    expect(publicationSummary(rows)).toBe("9 published works update immediately. 1 duplicate stays suppressed.");
  });

  it("traps sheet focus, scopes shortcuts, exposes keyboard matches and returns to the selected card", async () => {
    const user = userEvent.setup();
    studio(390);
    const original = card(/First work/);
    await user.click(original);
    const sheet = await screen.findByRole("dialog", { name: /Inspector/ });
    expect(screen.getByRole("button", { name: "Close the inspector" })).toHaveFocus();
    expect(original.closest('[aria-hidden="true"]')).not.toBeNull();
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(sheet).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard("/[ArrowRight]");
    expect(sheet).toHaveTextContent("First work");
    const tags = screen.getByRole("combobox", { name: "Other effects shown" });
    await user.type(tags, "n");
    await user.keyboard("[ArrowDown][ArrowDown]");
    const matches = screen.getByRole("listbox", { name: "Matching effects" });
    const option = within(matches).getByRole("option", { name: /Color Enhancement/ });
    expect(tags).toHaveAttribute("aria-activedescendant", option.id);
    expect(option).toHaveAttribute("aria-selected", "true");
    expect(option.querySelector("button")).toBeNull();
    expect(tags).toHaveFocus();
    await user.keyboard("[Escape]");
    expect(tags).not.toHaveAttribute("aria-activedescendant");
    expect(sheet).toBeVisible();
    await user.keyboard("[ArrowDown][Enter]");
    expect(screen.getByRole("button", { name: "Remove tag Drifting" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Revert" }));
    await user.keyboard("[Escape]");
    await waitFor(() => expect(original).toHaveFocus());
  });

  it("distinguishes the empty library from a search with no matches", () => {
    studio(1440, []);
    expect(screen.getByText("No works yet. Use Upload to add the first one.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search replications" }), { target: { value: "missing" } });
    expect(screen.getByText("No replications match these filters.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeVisible();
  });
});

describe("Replication previews", () => {
  it("keeps grid crops and shows the full image in the inspector", () => {
    studio();
    const work = card(/First work/);
    expect(within(work).getByRole("img")).toHaveClass("object-cover");
    fireEvent.click(work);
    const full = screen.getByLabelText("Preview First work");
    expect(full).toHaveAttribute("src", "/art.png");
    expect(full).toHaveClass("object-contain");
    fireEvent.error(full);
    expect(full).toHaveAttribute("src", "/small.png");
    fireEvent.error(full);
    expect(screen.getByText("Image preview unavailable.")).toBeVisible();
  });

  it("creates a user-controlled audio player only for a selected work with a media source", () => {
    studio(390, [
      { ...first, type: "audio", format: "mp3", url: "/audio/Auditory Hallucinations - Distorted Forest.mp3" },
      { ...second, type: "audio", format: "mp3", url: null },
    ]);
    expect(document.querySelector("audio")).toBeNull();
    fireEvent.click(card(/First work/));
    const player = screen.getByLabelText("Preview First work");
    expect(player.tagName).toBe("AUDIO");
    expect(player).toHaveAttribute("controls");
    expect(player).toHaveAttribute("preload", "none");
    expect(player).not.toHaveAttribute("autoplay");
    fireEvent.error(player);
    expect(screen.getByText("Audio preview unavailable.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Close the inspector" }));
    fireEvent.click(card(/Second work/));
    expect(document.querySelector("audio")).toBeNull();
    expect(screen.getByText("Audio preview unavailable.")).toBeVisible();
  });

  it("uses the studio video rendition and falls back to the original when it fails", async () => {
    const fetch = vi.fn(async () => Response.json({ previewUrl: "/preview.mp4" }));
    vi.stubGlobal("fetch", fetch);
    studio(1440, [{ ...first, type: "video", url: "/original.mp4", format: "mp4" }]);
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(card(/First work/));
    const video = await screen.findByLabelText("Preview First work");
    expect(video).toHaveAttribute("src", "/preview.mp4");
    expect(video).toHaveClass("object-contain");
    expect(video).toHaveAttribute("controls");
    fireEvent.error(video);
    expect(video).toHaveAttribute("src", "/original.mp4");
    fireEvent.error(video);
    expect(screen.getByText("Video preview unavailable.")).toBeVisible();
  });

  it("plays local clips on demand and releases their URLs on discard, clear and unmount", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const revoke = vi.fn();
    const create = vi.fn((blob: Blob) => `blob:${(blob as File).name}`);
    vi.stubGlobal("URL", class extends URL {
      static createObjectURL = create;
      static revokeObjectURL = revoke;
    });
    studio();
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const add = async (...files: File[]) => {
      await act(async () => { fireEvent.change(input, { target: { files } }); });
    };
    const audio = new File(["audio"], "one.mp3", { type: "audio/mpeg" });
    const video = new File(["video"], "two.mp4", { type: "video/mp4" });
    await add(audio, video);
    const incoming = within(screen.getByRole("region", { name: "Incoming" }));
    const audioPlayer = incoming.getByLabelText("Preview one.mp3");
    const videoPlayer = incoming.getByLabelText("Preview two.mp4");
    expect(audioPlayer).toHaveAttribute("src", "blob:one.mp3");
    expect(videoPlayer).toHaveAttribute("src", "blob:two.mp4");
    for (const player of [audioPlayer, videoPlayer]) {
      expect(player).toHaveAttribute("controls");
      expect(player).not.toHaveAttribute("autoplay");
    }
    fireEvent.error(videoPlayer);
    expect(incoming.getByText("Video preview unavailable.")).toBeVisible();
    expect(revoke).not.toHaveBeenCalled();
    fireEvent.click(incoming.getAllByRole("button", { name: "Discard" })[0]);
    expect(revoke).toHaveBeenCalledWith("blob:one.mp3");
    expect(revoke).toHaveBeenCalledTimes(1);
    fireEvent.click(incoming.getByRole("button", { name: "Clear tray" }));
    expect(revoke).toHaveBeenCalledWith("blob:two.mp4");
    await add(new File(["audio"], "three.mp3", { type: "audio/mpeg" }));
    cleanup();
    expect(revoke).toHaveBeenCalledWith("blob:three.mp3");
    expect(revoke).toHaveBeenCalledTimes(3);
    expect(fetch).not.toHaveBeenCalled();
  });
});
