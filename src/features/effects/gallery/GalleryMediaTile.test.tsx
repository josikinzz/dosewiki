// @vitest-environment jsdom
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { PublicGalleryReplicationPreview } from "@/types/replications";
import { GalleryMediaTile } from "./GalleryMediaTile";

function makeReplication(
  overrides: Partial<PublicGalleryReplicationPreview> = {},
): PublicGalleryReplicationPreview {
  return {
    _id: "rep-1",
    slug: "drifting-example",
    title: "Drifting Example",
    type: "image",
    format: "jpg",
    url: "https://media.example.com/drifting.jpg",
    thumbnail_url: "https://media.example.com/drifting-thumb.jpg",
    width: 800,
    height: 600,
    artist_name: "Test Artist",
    effect_slugs: ["drifting"],
    substance_slugs: ["lsd"],
    ...overrides,
  } as PublicGalleryReplicationPreview;
}

describe("GalleryMediaTile", () => {
  it("renders a static skeleton placeholder without animate-pulse while lazy image is pending, then reveals on load", () => {
    const { container } = render(
      <GalleryMediaTile
        replication={makeReplication()}
        viewerHref="/replications?work=drifting-example"
      />,
    );

    const img = container.querySelector("img");
    expect(img).not.toBeNull();

    const placeholder = container.querySelector(".theme-skeleton-pulse");
    expect(placeholder).not.toBeNull();
    expect(placeholder?.className).not.toContain("animate-pulse");
    expect(container.querySelector(".animate-pulse")).toBeNull();
    expect(img?.className).toContain("opacity-0");

    fireEvent.load(img!);
    expect(container.querySelector(".theme-skeleton-pulse")).toBeNull();
    expect(img?.className).toContain("opacity-100");
  });

  it("clears the placeholder and shows fallback without pulsing when an image fails to load", () => {
    const { container } = render(
      <GalleryMediaTile
        replication={makeReplication({ slug: "stalled-work", title: "Stalled Work" })}
        viewerHref="/replications?work=stalled-work"
      />,
    );

    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    expect(container.querySelector(".animate-pulse")).toBeNull();

    fireEvent.error(img!);
    expect(container.querySelector(".theme-skeleton-pulse")).toBeNull();
    expect(container.querySelector(".animate-pulse")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
  });
});
