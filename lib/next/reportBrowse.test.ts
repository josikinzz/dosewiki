import { describe, expect, it, vi } from "vitest";

vi.mock("@server/data/publicData", () => ({ getPublicReports: vi.fn() }));
vi.mock("@server/data/publicData.cache", () => ({ publicDataCache: (fn: unknown) => fn, PUBLIC_DATA_CACHE_REVALIDATE_SECONDS: 60 }));
vi.mock("@server/translation/localizedRecords", () => ({ getLocalizedLeaves: vi.fn(), getLocalizedLeavesRevision: vi.fn() }));
vi.mock("@server/translation/approvedTitles", () => ({ approvedTitles: vi.fn() }));

const { projectReportBrowsePage } = await import("./reportBrowse");

const card = (slug: string, title: string) => ({
  slug,
  title,
  featured: false,
  subject: { name: "Reader" },
  substances: [{ name: "LSD" }],
});

describe("report browse page", () => {
  const reports = [
    ...Array.from({ length: 44 }, (_, index) => card(`n-${String(index).padStart(2, "0")}`, `${index} numbered`)),
    card("t-1", "The tide"),
    card("t-2", "Two rooms"),
  ];

  it.each(["substance", "title", "author"] as const)("returns every matching report in one page in %s view", (view) => {
    const page = projectReportBrowsePage(reports as never, { view });
    expect(page.groups.flatMap((group) => group.reports.map((report) => report.slug)).sort()).toEqual(reports.map((report) => report.slug).sort());
    expect(page.groups.every((group) => group.reports.length === group.reportCount)).toBe(true);
    expect(page.nextCursor).toBeNull();
    expect(page.filteredTotal).toBe(46);
  });

  it("still starts a page at a title letter when a client passes its cursor", () => {
    const first = projectReportBrowsePage(reports as never, { view: "title" });
    expect(first.groupFacets.map(({ name, count }) => [name, count])).toEqual([["#", 44], ["T", 2]]);
    expect(first.groupFacets[0].startCursor).toBeNull();

    const jumped = projectReportBrowsePage(reports as never, { view: "title", cursor: first.groupFacets[1].startCursor });
    expect(jumped.groups.map((group) => [group.name, group.reports.map((report) => report.slug)])).toEqual([["T", ["t-1", "t-2"]]]);
    expect(jumped.nextCursor).toBeNull();
  });

  it("leaves start cursors out of other views", () => {
    const page = projectReportBrowsePage(reports as never, { view: "author" });
    expect(page.groupFacets.every((facet) => !("startCursor" in facet))).toBe(true);
  });
});
