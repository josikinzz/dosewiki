import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { makePublicRequest, makeRequest } from "./middleware.testHarness";

const mocks = vi.hoisted(() => ({ getToken: vi.fn() }));

vi.mock("next-auth/jwt", () => ({ getToken: mocks.getToken }));
vi.stubEnv("NEXT_PUBLIC_SITE_FLAVOR", "dosewiki");

const BROWSER_ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8";

function hostRequest(host: string, path: string, headers: Record<string, string> = {}) {
  vi.stubEnv("NEXT_PUBLIC_EDITOR_BUILD", "false");
  return new NextRequest(new Request(`https://${host}${path}`, { headers: { host, ...headers } }));
}

function rewrittenPath(response: Response): string | null {
  const target = response.headers.get("x-middleware-rewrite");
  return target ? new URL(target).pathname : null;
}

describe("agent Markdown routing", () => {
  beforeEach(() => {
    mocks.getToken.mockReset().mockResolvedValue(null);
  });

  it("rewrites .md and Markdown-preferring requests to the internal route, per locale", async () => {
    const { middleware } = await import("./middleware");
    expect(rewrittenPath(await middleware(makePublicRequest("/lsd.md")))).toBe("/agent-md/en/lsd");
    expect(rewrittenPath(await middleware(makePublicRequest("/index.md")))).toBe("/agent-md/en");
    expect(rewrittenPath(await middleware(makePublicRequest("/effects/visual-drifting", { accept: "text/markdown" }))))
      .toBe("/agent-md/en/effects/visual-drifting");
    expect(rewrittenPath(await middleware(hostRequest("zh.dose.wiki", "/lsd.md")))).toBe("/agent-md/zh-Hans/lsd");
    expect(rewrittenPath(await middleware(makePublicRequest("/read/ar/lsd.md")))).toBe("/agent-md/ar/lsd");
    expect(rewrittenPath(await middleware(makePublicRequest("/zh/lsd.md")))).toBe("/agent-md/en/_missing");
    expect(rewrittenPath(await middleware(makePublicRequest("/not-a-substance-xyz.md")))).toBe("/agent-md/en/_missing");
    // A negotiated request for an unknown page keeps the normal HTML not-found.
    expect(rewrittenPath(await middleware(makePublicRequest("/not-a-substance-xyz", { accept: "text/markdown" }))))
      .toBe("/_flavor-gated/not-found");
  });

  it("keeps HTML for browsers, existing .md routes, and pages without a Markdown view", async () => {
    const { middleware } = await import("./middleware");
    expect(rewrittenPath(await middleware(makePublicRequest("/lsd", { accept: BROWSER_ACCEPT })))).toBeNull();
    expect(rewrittenPath(await middleware(makePublicRequest("/glossary.md")))).toBeNull();
    expect(rewrittenPath(await middleware(makePublicRequest("/about", { accept: "text/markdown" })))).toBeNull();
  });

  it("refuses direct requests to internal routes", async () => {
    const { middleware } = await import("./middleware");
    for (const path of ["/agent-md/en/lsd", "/open-data/uncompressed/SubstanceIndex.json"]) {
      expect(rewrittenPath(await middleware(makePublicRequest(path)))).toBe("/_flavor-gated/not-found");
    }
  });

  it("serves plain open data only to clients that do not accept gzip", async () => {
    const { middleware } = await import("./middleware");
    expect(rewrittenPath(await middleware(makePublicRequest("/open-data/SubstanceIndex.json"))))
      .toBe("/open-data/uncompressed/SubstanceIndex.json");
    expect(rewrittenPath(await middleware(makePublicRequest("/open-data/zh-Hans/EffectIndex.json", { "accept-encoding": "identity" }))))
      .toBe("/open-data/uncompressed/zh-Hans/EffectIndex.json");
    expect(rewrittenPath(await middleware(makePublicRequest("/open-data/SubstanceIndex.json", { "accept-encoding": "gzip, br" })))).toBeNull();
  });
});

describe("public document discovery headers", () => {
  beforeEach(() => {
    mocks.getToken.mockReset().mockResolvedValue(null);
  });

  it("adds Link and Content-Language to HTML documents without Vary: Accept", async () => {
    const { middleware } = await import("./middleware");
    const response = await middleware(makePublicRequest("/lsd", { accept: BROWSER_ACCEPT }));
    const link = response.headers.get("link") ?? "";
    expect(link).toContain('</llms.txt>; rel="describedby"');
    expect(link).toContain('<https://dose.wiki/api/v1/openapi.json>; rel="service-desc"');
    expect(link).toContain('</.well-known/api-catalog>; rel="api-catalog"');
    expect(link).toContain('</sitemap.xml>; rel="sitemap"');
    expect(link).toContain('</lsd.md>; rel="alternate"; type="text/markdown"');
    expect(link).toContain('<https://dose.wiki/api/v1/substances/lsd>; rel="alternate"; type="application/json"');
    expect(response.headers.get("content-language")).toBe("en");
    expect(response.headers.get("vary") ?? "").not.toMatch(/accept(?!-)/i);
  });

  it("names the served language on mirrors and reader editions", async () => {
    const { middleware } = await import("./middleware");
    const mirror = await middleware(hostRequest("zh.dose.wiki", "/lsd"));
    expect(mirror.headers.get("content-language")).toBe("zh-Hans");
    expect(mirror.headers.get("link")).toContain("<https://dose.wiki/api/v1/substances/lsd?locale=zh-Hans>");
    const reader = await middleware(makePublicRequest("/read/ar/lsd"));
    expect(reader.headers.get("content-language")).toBe("ar");
    expect(reader.headers.get("link")).toContain('</read/ar/lsd.md>; rel="alternate"; type="text/markdown"');
  });

  it("adds no discovery headers to API, asset, RSC or editor responses", async () => {
    const { middleware } = await import("./middleware");
    expect((await middleware(makePublicRequest("/api/v1/substances"))).headers.get("link")).toBeNull();
    expect((await middleware(makePublicRequest("/lsd", { rsc: "1" }))).headers.get("link")).toBeNull();
    expect((await middleware(makePublicRequest("/.well-known/api-catalog"))).headers.get("link")).toBeNull();
    mocks.getToken.mockResolvedValue({ email: "editor@example.com", role: "editor" });
    const editor = await middleware(makeRequest("/lsd"));
    expect(editor.headers.get("link")).toBeNull();
    expect(editor.headers.get("content-language")).toBeNull();
    expect(rewrittenPath(await middleware(makeRequest("/lsd.md")))).toBeNull();
  });
});

describe("agent Markdown on Effect Index", () => {
  it("serves record Markdown and refuses reader editions", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_FLAVOR", "effectindex");
    vi.resetModules();
    mocks.getToken.mockReset().mockResolvedValue(null);
    try {
      const { middleware } = await import("./middleware");
      expect(rewrittenPath(await middleware(hostRequest("effectindex.com", "/effects/visual-drifting.md"))))
        .toBe("/agent-md/en/effects/visual-drifting");
      expect(rewrittenPath(await middleware(hostRequest("effectindex.com", "/read/ar/lsd.md")))).toBe("/agent-md/en/_missing");
      const html = await middleware(hostRequest("effectindex.com", "/effects/visual-drifting"));
      expect(html.headers.get("link")).toContain('</effects/visual-drifting.md>; rel="alternate"; type="text/markdown"');
    } finally {
      vi.stubEnv("NEXT_PUBLIC_SITE_FLAVOR", "dosewiki");
      vi.resetModules();
    }
  });
});
