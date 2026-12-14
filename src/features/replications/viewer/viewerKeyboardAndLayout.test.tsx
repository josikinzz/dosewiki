// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { resolveViewerReturnFocus } from "./ReplicationViewerOverlay";
import { seekKeyStep, ViewerTransport } from "./ViewerTransport";
import type { ReplicationViewerMediaItem } from "./viewerModel";

const item: ReplicationViewerMediaItem = {
  replication: {
    slug: "spiral-video",
    title: "Spiral",
    artist: "Artist",
    type: "video",
    format: "mp4",
    url: "https://cdn.example/spiral.mp4",
    duration: 63,
    has_audio: false,
  },
  effectName: null,
  effectSlug: null,
  effectCategories: [],
  artistProfileHref: null,
  avatarUrl: null,
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("seek slider keys", () => {
  it("keeps every arrow inside the slider", () => {
    expect(seekKeyStep("ArrowLeft")).toBe(-5);
    expect(seekKeyStep("ArrowDown")).toBe(-5);
    expect(seekKeyStep("ArrowRight")).toBe(5);
    expect(seekKeyStep("ArrowUp")).toBe(5);
    expect(seekKeyStep("Home")).toBe("start");
    expect(seekKeyStep("Enter")).toBeNull();
  });
});

describe("ViewerTransport", () => {
  function renderTransport() {
    const video = document.createElement("video");
    video.dataset.slug = item.replication.slug;
    video.play = vi.fn().mockResolvedValue(undefined);
    video.pause = vi.fn();
    return render(
      <ViewerTransport
        item={item}
        video={video}
        muted
        volume={1}
        onMutedChange={() => {}}
        onVolumeChange={() => {}}
        onInfo={() => {}}
        canRotate={false}
        fullscreenSupported={false}
      />,
    );
  }

  it("puts the seek bar in its own row above the playback buttons", () => {
    const { container } = renderTransport();
    const seekRow = container.querySelector("[data-viewer-seek-row]");
    const buttonsRow = container.querySelector("[data-viewer-buttons-row]");
    expect(seekRow).not.toBeNull();
    expect(buttonsRow).not.toBeNull();
    expect(seekRow!.nextElementSibling).toBe(buttonsRow);
    expect(seekRow!.contains(screen.getByRole("slider", { name: "Seek" }))).toBe(true);
    expect(buttonsRow!.querySelector("[role='slider']")).toBeNull();
    expect(seekRow!.querySelector("[data-viewer-clock]")).not.toBeNull();
  });

  it("does not let slider arrows reach the gallery shortcuts", () => {
    renderTransport();
    const shortcuts = vi.fn();
    window.addEventListener("keydown", shortcuts);
    const slider = screen.getByRole("slider", { name: "Seek" });
    for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) {
      fireEvent.keyDown(slider, { key });
    }
    window.removeEventListener("keydown", shortcuts);
    expect(shortcuts).not.toHaveBeenCalled();
  });
});

describe("resolveViewerReturnFocus", () => {
  it("returns to the remounted tile for the work that opened the viewer", () => {
    document.body.innerHTML = `
      <main><h1>Gallery</h1>
        <a href="/a" data-replication-tile="first">First</a>
        <a href="/b" data-replication-tile="second">Second</a>
      </main>`;
    const stale = document.createElement("a");
    expect(resolveViewerReturnFocus(stale, "second", null)?.textContent).toBe("Second");
  });

  it("prefers the connected opener and falls back to the heading only when the tile is gone", () => {
    document.body.innerHTML = `<main><h1>Gallery</h1><button>Opener</button></main>`;
    const opener = document.querySelector("button");
    expect(resolveViewerReturnFocus(opener, "missing", null)).toBe(opener);
    expect(resolveViewerReturnFocus(null, "missing", null)?.tagName).toBe("H1");
  });
});
