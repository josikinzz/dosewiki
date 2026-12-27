import { expect, it } from "vitest";
import { findContributorProfileByAuthorName } from "./contributorProfileIdentity";

it("matches artist credits to the first profile that claims the name", () => {
  const profiles = [
    { displayName: "Ada", aliases: ["shared"], exclude_from_gallery: true },
    { displayName: "Shared", aliases: ["ADA", " Bee "], exclude_from_gallery: false },
  ];
  const excluded = (name: string) => findContributorProfileByAuthorName(profiles, name)?.exclude_from_gallery;
  expect(["ada", " SHARED ", "bee", "nobody", " "].map(excluded)).toEqual([true, true, false, undefined, undefined]);
});
