import { describe, expect, it } from "vitest";
import { buildLimitResponse } from "./nextRateLimit";

const policy = { name: "publicContentApiRead", windowMs: 60_000, max: 120 } as const;

describe("rate-limit responses", () => {
  it("answers /api/v1 with the API error schema and RateLimit headers", async () => {
    const response = buildLimitResponse("/api/v1/substances/lsd", policy, 12);
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({
      error: { code: "rate_limited", message: "Too many requests. Please try again later." },
      meta: { api_version: "v1" },
    });
    expect(response.headers.get("retry-after")).toBe("12");
    expect(response.headers.get("ratelimit")).toBe('"publicContentApiRead";r=0;t=12');
    expect(response.headers.get("ratelimit-policy")).toBe('"publicContentApiRead";q=120;w=60');
    expect(response.headers.get("cdn-cache-control")).toBe("no-store");
  });

  it("keeps the plain body outside the public API", async () => {
    const response = buildLimitResponse("/api/glossary-feedback", policy, 0);
    expect(await response.json()).toEqual({ error: "Too many requests. Please try again later." });
    expect(response.headers.get("retry-after")).toBe("1");
  });
});
