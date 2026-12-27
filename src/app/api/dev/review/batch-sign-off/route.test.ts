import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  describeRoleFloor,
  installProtectedRouteMocks,
  resetRouteMocks,
  routeMocks,
} from "@/test/routeHarness";

const publication = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  revalidateSavedPaths: vi.fn().mockResolvedValue([]),
}));

vi.mock("next/cache", () => ({ revalidatePath: publication.revalidatePath }));
vi.mock("../../../save-article/revalidateSavedPaths", () => ({
  revalidateSavedPaths: publication.revalidateSavedPaths,
}));

installProtectedRouteMocks();
const { POST } = await import("./route");

function signOffRequest(items: unknown) {
  return new Request("https://dose.wiki/api/dev/review/batch-sign-off", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://dose.wiki" },
    body: JSON.stringify({ items }),
  });
}

const items = [{ slug: "2c-b", publishedRevision: "a1b2c3" }, { slug: "lsd", publishedRevision: "d4e5f6" }];

describe("batch review sign-off route", () => {
  beforeEach(() => {
    publication.revalidatePath.mockClear();
    publication.revalidateSavedPaths.mockClear();
    resetRouteMocks("admin", { email: "admin@example.com", name: "Admin" });
    vi.stubEnv("DATA_WRITES_FROZEN", "0");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("passes each slug and loaded revision to the admin sign-off mutation and reports what it skipped", async () => {
    routeMocks.mutation.mockResolvedValue({
      signed: ["2c-b"],
      skipped: [{ slug: "lsd", reason: "The article changed after you loaded it. Review the new version." }],
      reviews: { "2c-b": { status: "completed", notes: "", reviewed_revision: "a1b2c3" } },
    });
    const response = await POST(signOffRequest(items));

    expect(response.status).toBe(200);
    expect(routeMocks.mutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ actorEmail: "admin@example.com", items }),
    );
    expect(publication.revalidatePath).toHaveBeenCalledExactlyOnceWith("/about/coverage");
    expect(publication.revalidateSavedPaths).toHaveBeenCalledExactlyOnceWith(["/2c-b"], "manual");
    await expect(response.json()).resolves.toMatchObject({ signed: ["2c-b"], skipped: [{ slug: "lsd" }] });
  });

  it("refuses an empty, oversized or malformed batch before touching Postgres", async () => {
    const oversized = Array.from({ length: 51 }, (_, index) => ({ slug: `s-${index}`, publishedRevision: "abc" }));
    for (const body of [[], oversized, [{ slug: "lsd" }], [{ slug: "../x", publishedRevision: "abc" }]]) {
      expect((await POST(signOffRequest(body))).status).toBe(400);
    }
    expect(routeMocks.mutation).not.toHaveBeenCalled();
  });

  it("answers 503 while writes are frozen without calling the mutation", async () => {
    vi.stubEnv("DATA_WRITES_FROZEN", "1");
    const response = await POST(signOffRequest(items));

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ code: "DATA_WRITES_FROZEN" });
    expect(routeMocks.mutation).not.toHaveBeenCalled();
  });
});

describeRoleFloor({
  floor: "admin",
  refused: "editor",
  calls: [{ name: "POST", call: () => POST(signOffRequest(items)) }],
});
