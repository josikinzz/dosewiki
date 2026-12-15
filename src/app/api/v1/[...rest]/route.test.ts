import { describe, expect, it, vi } from "vitest";

vi.mock("@server/http/nextRateLimit", () => ({ enforceRateLimit: vi.fn().mockResolvedValue(null) }));

import { DELETE, GET, OPTIONS, POST } from "./route";

describe("unknown public API paths", () => {
  it.each([
    ["GET", GET],
    ["POST", POST],
    ["DELETE", DELETE],
  ])("answers %s with the JSON not_found error", async (_method, handler) => {
    const response = await handler(new Request("https://dose.wiki/api/v1/nope", { method: _method }));

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("link")).toBe('<https://dose.wiki/api/v1/openapi.json>; rel="service-desc"');
    const body = await response.json();
    expect(body).toEqual({
      error: { code: "not_found", message: expect.stringContaining("/api/v1/openapi.json") },
      meta: { api_version: "v1" },
    });
  });

  it("allows CORS preflight", () => {
    const response = OPTIONS();
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
  });
});
