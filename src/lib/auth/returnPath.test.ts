import { describe, expect, it } from "vitest";
import { safeAuthRedirect, safeAuthReturnPath } from "./returnPath";

describe("safeAuthReturnPath", () => {
  it.each([
    ["/dev", "/dev"],
    ["/dev/people?tab=invites#top", "/dev/people?tab=invites#top"],
    ["/replications?viewer=infinite-torus-space&type=video", "/replications?viewer=infinite-torus-space&type=video"],
    ["/dev/./people", "/dev/people"],
  ])("keeps the same-origin path %s", (value, expected) => {
    expect(safeAuthReturnPath(value)).toBe(expected);
  });

  it.each([
    "//evil.example",
    "/.//evil.example",
    "/%2e//evil.example",
    "/dev/..//evil.example?a=1",
    "/dev/../..//evil.example",
    "/%2F/evil.example",
    "/\\evil.example",
    "https://evil.example/dev",
    "/sign-in",
    "/api/auth/signout",
  ])("falls back for %s", (value) => {
    expect(safeAuthReturnPath(value)).toBe("/dev");
  });

  it("never returns a path a browser reads as another host", () => {
    const hostile = ["/.//evil.example", "/%2e//evil.example", "/dev/..//evil.example", "/a/..//evil.example/x?y#z"];
    for (const value of hostile) {
      const target = new URL(safeAuthReturnPath(value), "https://dev.dose.wiki");
      expect(target.origin, value).toBe("https://dev.dose.wiki");
    }
  });
});

describe("safeAuthRedirect", () => {
  it("resolves a dot-segment path that collapses to a protocol-relative one onto the fallback", () => {
    expect(safeAuthRedirect("/.//evil.example", "https://dev.dose.wiki")).toBe("https://dev.dose.wiki/dev");
  });

  it("keeps an ordinary same-origin destination", () => {
    expect(safeAuthRedirect("/dev/people", "https://dev.dose.wiki")).toBe("https://dev.dose.wiki/dev/people");
  });
});
