import { describe, expect, it } from "vitest";
import {
  distinctiveReportTags,
  getReportBackTarget,
  groupTripReports,
  splitReportParagraphs,
} from "./tripReportIndex";

const report = (slug: string, author: string, tripDate?: string, substance = "LSD") => ({
  slug,
  title: slug,
  featured: false,
  subject: { name: author, trip_date: tripDate },
  substances: [{ name: substance }],
});

describe("report back target", () => {
  const substanceBySlug = { "4-aco-det": { name: "4-AcO-DET" } };

  it("names a substance only when a valid from= origin is the destination", () => {
    expect(getReportBackTarget({ substanceBySlug, fromSubstanceSlug: "4-aco-det" })).toEqual({
      href: "/4-aco-det",
      label: "Back to 4-AcO-DET",
      substanceSlug: "4-aco-det",
    });
  });

  it.each([undefined, null, "", "unknown-slug", "constructor"])(
    "falls back to Reports for origin %j",
    (fromSubstanceSlug) => {
      expect(getReportBackTarget({ substanceBySlug, fromSubstanceSlug })).toEqual({
        href: "/reports",
        label: "Back to Reports",
      });
    },
  );
});

describe("date sorting", () => {
  const reports = [
    report("a-old", "nervewing", "2019-01-01"),
    report("a-new", "nervewing", "2023-06-01"),
    report("a-undated", "nervewing"),
    report("b-mid", "solace", "2021-01-01"),
    report("b-older", "solace", "2018-01-01"),
  ];
  const order = (direction: "asc" | "desc") =>
    groupTripReports(reports, "author", direction, "date").map((group) => [
      group.name,
      group.reports.map((entry) => entry.slug),
    ]);

  it("orders newest first inside and between author groups, undated last", () => {
    expect(order("desc")).toEqual([
      ["nervewing", ["a-new", "a-old", "a-undated"]],
      ["solace", ["b-mid", "b-older"]],
    ]);
  });

  it("orders oldest first inside groups and ranks groups by their earliest story", () => {
    expect(order("asc")).toEqual([
      ["solace", ["b-older", "b-mid"]],
      ["nervewing", ["a-old", "a-new", "a-undated"]],
    ]);
  });

  it("keeps title order inside groups for alphabetical sorts", () => {
    expect(groupTripReports(reports, "author", "desc", "alphabetical")[1].reports.map((entry) => entry.slug))
      .toEqual(["a-new", "a-old", "a-undated"]);
  });
});

describe("report paragraphs", () => {
  it("splits on blank lines and keeps single line breaks inside a paragraph", () => {
    expect(splitReportParagraphs("First line\nsame paragraph\n\n  \n\nSecond\r\n\r\nThird  ")).toEqual([
      "First line\nsame paragraph",
      "Second",
      "Third",
    ]);
  });

  it("returns nothing for whitespace-only text", () => {
    expect(splitReportParagraphs(" \n\n ")).toEqual([]);
  });
});

describe("opening tags", () => {
  it("drops tags that repeat the author, substances (any spelling) or route and keeps descriptors", () => {
    expect(
      distinctiveReportTags(["nervewing", "4-AcO-DET", "oral", "Mystical", "4 aco det", "Solo"], {
        authorName: "Nervewing",
        substances: [{ name: "4-AcO-DET", roa: "Oral" }],
      }),
    ).toEqual(["Mystical", "Solo"]);
  });
});
