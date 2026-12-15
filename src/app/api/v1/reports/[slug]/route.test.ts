import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getPublicReportBySlug: vi.fn(),
  getLocalizedPublicReportPage: vi.fn(),
  enforceRateLimit: vi.fn(),
}));

vi.mock("@server/data/publicData", () => ({ getPublicReportBySlug: mocks.getPublicReportBySlug }));
vi.mock("@server/translation/localizedRecords", () => ({
  getLocalizedPublicReportPage: mocks.getLocalizedPublicReportPage,
}));
vi.mock("@server/http/nextRateLimit", () => ({ enforceRateLimit: mocks.enforceRateLimit }));

const report = {
  _id: "private-id",
  slug: "drifting-night",
  title: "Drifting night",
  subject: { name: "Ana", trip_date: "2024" },
  substances: [{ name: "LSD", dose: "100 µg" }],
  onset: [{ time: "T+0:30", description: "Onset" }],
  peak: [],
  offset: [],
  tags: [],
  attribution_review: { reviewed_by: "editor@example.com", reviewed_at: "2026-01-01", decision: "assigned" },
  attribution_locked: true,
};

const call = async (url: string, slug: string) => {
  const { GET } = await import("./route");
  return GET(new Request(url), { params: Promise.resolve({ slug }) });
};

describe("public report detail API", () => {
  beforeEach(() => {
    mocks.getPublicReportBySlug.mockReset().mockResolvedValue(report);
    mocks.getLocalizedPublicReportPage.mockReset();
    mocks.enforceRateLimit.mockReset().mockResolvedValue(null);
  });

  it("serves the public projection without editorial attribution fields", async () => {
    const response = await call("https://dose.wiki/api/v1/reports/drifting-night", "drifting-night");

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    const body = await response.json();
    expect(body.meta).toEqual({ api_version: "v1" });
    expect(body.data).toMatchObject({
      slug: "drifting-night",
      license: "author-retained",
      url: "https://dose.wiki/reports/drifting-night",
      api_url: "https://dose.wiki/api/v1/reports/drifting-night",
    });
    for (const field of ["_id", "attribution_review", "attribution_locked"]) {
      expect(body.data).not.toHaveProperty(field);
    }
    expect(JSON.stringify(body)).not.toContain("editor@example.com");
  });

  it("returns the JSON error shape for an unknown report", async () => {
    mocks.getPublicReportBySlug.mockResolvedValue(null);
    const response = await call("https://dose.wiki/api/v1/reports/missing", "missing");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: { code: "not_found", message: "Report not found." },
      meta: { api_version: "v1" },
    });
  });
});
