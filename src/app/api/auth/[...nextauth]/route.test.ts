import { beforeEach, describe, expect, it, vi } from "vitest";

const { handlerMock } = vi.hoisted(() => ({
  handlerMock: vi.fn(async () => new Response("next-auth passthrough")),
}));

vi.mock("next-auth", () => ({
  default: vi.fn(() => handlerMock),
}));

vi.mock("@auth", () => ({
  authOptions: { providers: [] },
}));

import { POST } from "./route";

const AUTH_ORIGIN = "https://dev.dose.wiki/api/auth/";

function contextFor(nextauth: string[]) {
  return { params: Promise.resolve({ nextauth }) };
}

function formRequest(segments: string[], ip: string, username = "member"): Request {
  return new Request(`${AUTH_ORIGIN}${segments.join("/")}`, {
    method: "POST",
    headers: { "x-forwarded-for": ip },
    body: new URLSearchParams({ csrfToken: "test", username, password: "guess" }),
  });
}

function jsonRequest(segments: string[], ip: string, username: string): Request {
  return new Request(`${AUTH_ORIGIN}${segments.join("/")}`, {
    method: "POST",
    headers: { "x-forwarded-for": ip, "content-type": "application/json" },
    body: JSON.stringify({ csrfToken: "test", username, password: "guess" }),
  });
}

async function expectRateLimited(response: Response) {
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBeTruthy();
  const body = (await response.json()) as { url?: string };
  expect(new URL(body.url ?? "").pathname).toBe("/sign-in");
  expect(new URL(body.url ?? "").searchParams.get("error")).toBe("RateLimited");
}

describe("credentials callback rate limiting", () => {
  beforeEach(() => {
    handlerMock.mockClear();
  });

  it("allows the policy budget of credential attempts then answers 429 in the NextAuth client shape", async () => {
    const ip = "192.0.2.55";
    const segments = ["callback", "credentials"];

    for (let index = 0; index < 10; index += 1) {
      const response = await POST(formRequest(segments, ip, `budget-${index}`), contextFor(segments));
      expect(response.status).toBe(200);
    }
    expect(handlerMock.mock.calls.length).toBe(10);

    await expectRateLimited(await POST(formRequest(segments, ip, "budget-extra"), contextFor(segments)));
    expect(handlerMock.mock.calls.length).toBe(10);

    const otherIp = await POST(formRequest(segments, "192.0.2.57", "budget-other"), contextFor(segments));
    expect(otherIp.status).toBe(200);
  });

  it.each([
    [["callback", "credentials", "x"]],
    [["callback", "Credentials"]],
    [["callback", "credentials%2F"]],
  ])("shares one per-IP budget across callback path variants such as %j", async (variant) => {
    const ip = `198.51.100.${variant.join("").length}`;
    const canonical = ["callback", "credentials"];

    for (let index = 0; index < 5; index += 1) {
      expect((await POST(formRequest(canonical, ip, `variant-${index}`), contextFor(canonical))).status).toBe(200);
      expect((await POST(formRequest(variant, ip, `variant-alt-${index}`), contextFor(variant))).status).toBe(200);
    }
    const passthroughCalls = handlerMock.mock.calls.length;

    await expectRateLimited(await POST(formRequest(variant, ip, "variant-extra"), contextFor(variant)));
    await expectRateLimited(await POST(formRequest(canonical, ip, "variant-extra"), contextFor(canonical)));
    expect(handlerMock.mock.calls.length).toBe(passthroughCalls);
  });

  it.each([
    ["URL-encoded", formRequest],
    ["JSON", jsonRequest],
  ] as const)("throttles one username across rotating IPs for %s bodies", async (label, build) => {
    const segments = ["callback", "credentials"];
    const username = `target-${label.toLowerCase()}`;

    for (let index = 0; index < 20; index += 1) {
      const casing = index % 2 === 0 ? username : ` ${username.toUpperCase()} `;
      const response = await POST(build(segments, `203.0.113.${index}`, casing), contextFor(segments));
      expect(response.status).toBe(200);
    }
    const passthroughCalls = handlerMock.mock.calls.length;

    await expectRateLimited(await POST(build(segments, "203.0.113.200", username), contextFor(segments)));
    await expectRateLimited(await POST(build(["callback", "credentials", "x"], "203.0.113.201", username.toUpperCase()), contextFor(["callback", "credentials", "x"])));
    expect(handlerMock.mock.calls.length).toBe(passthroughCalls);

    expect((await POST(build(segments, "203.0.113.202", `${username}-other`), contextFor(segments))).status).toBe(200);
  });

  it("refuses an oversized credential body without running NextAuth", async () => {
    const segments = ["callback", "credentials"];
    const request = new Request(`${AUTH_ORIGIN}callback/credentials`, {
      method: "POST",
      headers: { "x-forwarded-for": "192.0.2.90", "content-type": "application/x-www-form-urlencoded" },
      body: `username=${"a".repeat(20_000)}&password=guess`,
    });

    expect((await POST(request, contextFor(segments))).status).toBe(413);
    expect(handlerMock).not.toHaveBeenCalled();
  });

  it("passes malformed JSON through to NextAuth after counting the per-IP attempt", async () => {
    const segments = ["callback", "credentials"];
    const request = new Request(`${AUTH_ORIGIN}callback/credentials`, {
      method: "POST",
      headers: { "x-forwarded-for": "192.0.2.91", "content-type": "application/json" },
      body: "{not json",
    });

    expect((await POST(request, contextFor(segments))).status).toBe(200);
    expect(handlerMock).toHaveBeenCalledTimes(1);
  });

  it.each([[["signout"]], [["session"]]])("leaves %j outside the credential budget", async (segments) => {
    const ip = `192.0.2.${segments[0].length + 100}`;
    for (let index = 0; index < 25; index += 1) {
      expect((await POST(formRequest(segments, ip, "unlimited"), contextFor(segments))).status).toBe(200);
    }
    expect(handlerMock).toHaveBeenCalledTimes(25);
  });
});
