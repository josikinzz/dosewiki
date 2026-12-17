import { describe, expect, it } from "vitest";
import { acceptsGzip, prefersMarkdown } from "./negotiation";
import { agentRouteForPath, apiUrlForRoute, markdownPathFor, markdownRequestFor } from "./routes";

describe("prefersMarkdown", () => {
  it.each([
    ["text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,*/*;q=0.8", false],
    ["*/*", false],
    [null, false],
    ["text/markdown", true],
    ["text/markdown, text/html;q=0.9", true],
    ["text/html, text/markdown;q=0.9", false],
    ["text/markdown;q=0.5, */*;q=0.1", true],
    ["text/markdown;q=0.5, text/*;q=0.8", false],
    ["text/markdown;q=0", false],
  ])("%s -> %s", (accept, expected) => {
    expect(prefersMarkdown(accept)).toBe(expected);
  });
});

describe("acceptsGzip", () => {
  it.each([
    ["gzip, deflate, br", true],
    ["br;q=1.0, gzip;q=0.8", true],
    ["gzip;q=0", false],
    ["identity", false],
    ["*", true],
    ["*;q=0", false],
    [null, false],
    ["", false],
  ])("%s -> %s", (header, expected) => {
    expect(acceptsGzip(header)).toBe(expected);
  });
});

describe("markdown request mapping", () => {
  const request = (pathname: string, markdownPreferred = false, rsc = false, method = "GET") =>
    markdownRequestFor({ pathname, method, markdownPreferred, rsc });

  it("maps .md paths to their page path and leaves existing .md routes alone", () => {
    expect(request("/lsd.md")).toEqual({ sourcePath: "/lsd", viaExtension: true });
    expect(request("/index.md")).toEqual({ sourcePath: "/", viaExtension: true });
    expect(request("/read/ar/index.md")).toEqual({ sourcePath: "/read/ar", viaExtension: true });
    expect(request("/effects/visual-drifting.md")).toEqual({ sourcePath: "/effects/visual-drifting", viaExtension: true });
    expect(request("/glossary.md")).toBeNull();
    expect(request("/api/v1/x.md")).toBeNull();
    expect(request("/lsd.md", false, false, "POST")).toBeNull();
  });

  it("negotiates only extensionless page paths, never RSC or internal paths", () => {
    expect(request("/lsd", true)).toEqual({ sourcePath: "/lsd", viaExtension: false });
    expect(request("/lsd", false)).toBeNull();
    expect(request("/lsd", true, true)).toBeNull();
    expect(request("/llms.txt", true)).toBeNull();
    expect(request("/api/v1/substances", true)).toBeNull();
    expect(request("/agent-md/en/lsd", true)).toBeNull();
  });

  it("recognises record and index paths", () => {
    expect(agentRouteForPath("/")).toEqual({ kind: "home" });
    expect(agentRouteForPath("/LSD")).toEqual({ kind: "substance", slug: "lsd" });
    expect(agentRouteForPath("/about")).toBeNull();
    expect(agentRouteForPath("/effects/category/visual")).toBeNull();
    expect(agentRouteForPath("/reports/submit")).toBeNull();
    expect(agentRouteForPath("/replications/artist")).toBeNull();
    expect(agentRouteForPath("/category/psychedelic")).toEqual({ kind: "category", key: "psychedelic" });
    expect(agentRouteForPath("/effects")).toEqual({ kind: "index", index: "effects" });
  });

  it("builds Markdown and API alternates", () => {
    expect(markdownPathFor("/")).toBe("/index.md");
    expect(markdownPathFor("/read/ar")).toBe("/read/ar/index.md");
    expect(markdownPathFor("/read/ar/lsd")).toBe("/read/ar/lsd.md");
    const locales = ["en", "zh-Hans", "ru"];
    expect(apiUrlForRoute({ kind: "substance", slug: "lsd" }, "zh-Hans", locales)).toBe("https://dose.wiki/api/v1/substances/lsd?locale=zh-Hans");
    expect(apiUrlForRoute({ kind: "effect", slug: "x" }, "ar", locales)).toBe("https://dose.wiki/api/v1/effects/x");
    expect(apiUrlForRoute({ kind: "home" }, "en", locales)).toBeNull();
  });
});
