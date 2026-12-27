// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  LazyReplicationViewerOverlay,
  type LazyReplicationViewerOverlayProps,
} from "./LazyReplicationViewerOverlay";

type ViewerCollection = LazyReplicationViewerOverlayProps["collection"];

const collection: ViewerCollection = {
  kind: "gallery",
  grouping: "effect",
  label: "Gallery",
  sourcePath: "/replications",
  groups: [
    {
      key: "drifting",
      label: "Drifting",
      items: [
        {
          effectSlug: "drifting",
          effectName: "Drifting",
          effectCategories: [],
          artistProfileHref: null,
          avatarUrl: null,
          replication: {
            slug: "drifting-1",
            title: "Drifting 1",
            artist: "Test Artist",
            type: "image",
            format: "jpg",
            url: "https://media.example.com/drifting-1.jpg",
          },
        },
      ],
    },
  ],
};

describe("LazyReplicationViewerOverlay", () => {
  it("renders a lightweight accessible loading dialog without locking body pointer-events and closes on Escape", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const pendingCollection = new Promise<ViewerCollection>(() => {});

    render(
      <LazyReplicationViewerOverlay
        open
        onOpenChange={onOpenChange}
        collection={collection}
        resolveCollection={() => pendingCollection}
        initialSlug="drifting-1"
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Replication viewer" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Loading the selected work");
    expect(document.body.style.pointerEvents).not.toBe("none");
    expect(document.body.hasAttribute("data-scroll-locked")).toBe(false);

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });
});
