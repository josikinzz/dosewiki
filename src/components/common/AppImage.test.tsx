// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { hasRemoteMatch } from "next/dist/shared/lib/match-remote-pattern";
import { expect, it } from "vitest";
import { OPTIMIZED_REMOTE_IMAGE_PATTERNS, isOptimizedRemoteImage } from "../../../lib/next/remoteImagePolicy";
import { ContributorAvatar } from "@/components/layout/PublicPagePrimitives";

const CONVEX_AVATAR = "https://glad-minnow-656.convex.cloud/api/storage/73ef2c19-561f-40d6-b247-8dbc3edcf572";
const remotePatterns = OPTIMIZED_REMOTE_IMAGE_PATTERNS.map((pattern) => ({ ...pattern }));

it("serves a Convex storage avatar at its drawn size through the image optimizer", () => {
  render(<ContributorAvatar imageUrl={CONVEX_AVATAR} name="Lyrea" size="xs" />);
  const image = screen.getByRole("img", { name: "Lyrea avatar" });
  const src = new URL(image.getAttribute("src")!, "https://dose.wiki");
  expect(src.pathname).toBe("/_next/image");
  expect(src.searchParams.get("url")).toBe(CONVEX_AVATAR);
  expect(Number(src.searchParams.get("w"))).toBeLessThanOrEqual(96);
  expect(image.getAttribute("srcset")).toMatch(/ 1x, .* 2x$/);
  expect(image.getAttribute("loading")).toBe("lazy");
});

it("keeps a plain image for hosts the optimizer will not fetch", () => {
  const unknown = "https://avatars.example.org/u/1.png";
  render(<ContributorAvatar imageUrl={unknown} name="Guest" size="xs" />);
  expect(screen.getByRole("img", { name: "Guest avatar" }).getAttribute("src")).toBe(unknown);
});

it("routes to the optimizer only URLs that next.config allows it to fetch", () => {
  const cases = [
    CONVEX_AVATAR,
    "https://glad-minnow-656.convex.cloud/api/storage/abc?width=10",
    "https://glad-minnow-656.convex.cloud/other/abc",
    "http://glad-minnow-656.convex.cloud/api/storage/abc",
    "https://evil.example/api/storage/abc",
    "https://a.b.convex.cloud/api/storage/abc",
  ];
  for (const candidate of cases) {
    if (isOptimizedRemoteImage(candidate)) {
      expect(hasRemoteMatch([], remotePatterns, new URL(candidate)), candidate).toBe(true);
    }
  }
  expect(cases.filter(isOptimizedRemoteImage)).toEqual([CONVEX_AVATAR]);
});
