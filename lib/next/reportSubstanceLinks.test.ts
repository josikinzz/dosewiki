import { expect, it, vi } from "vitest";
import { getReportBackTarget } from "@/features/reports/domain/tripReportIndex";
import { buildReportSubstanceLinks } from "./reportSubstanceLinks";
import { loadReportRoute, loadReportsIndexRoute } from "./routeLoaders.reports";

vi.mock("@server/data/publicData", () => ({
  getPublicReportBySlug: async () => ({
    title: "A story",
    introduction: "An account",
    substances: [{ name: "DCK" }, { name: "Direct" }],
  }),
  getPublicSubstances: async () => [
    { slug: "deschloroketamine", title: "Deschloroketamine", priority: "high", indexCategories: [] },
    { slug: "lsd", title: "LSD", priority: "normal", indexCategories: [] },
    { slug: "direct", title: "Direct", priority: "low", indexCategories: [] },
    { slug: "hidden", title: "Hidden", priority: "high", indexCategories: ["Hidden"] },
    { slug: "obscure", title: "Obscure", priority: "normal", indexCategories: ["Obscure"] },
  ],
}));
vi.mock("@server/translation/localizedRecords", () => ({}));
vi.mock("./reportBrowse", () => ({
  getReportBrowsePage: async () => ({
    total: 2,
    groups: [],
    substanceOptions: ["DCK", "Acid", "Direct", "Hidden", "Obscure", "Missing"].map((name) => ({ name, count: 1 })),
  }),
}));

it("resolves only the listed article destinations for the whole reports archive", async () => {
  const { pageProps } = await loadReportsIndexRoute();
  expect(pageProps.substanceLinks).toEqual({ DCK: "/deschloroketamine", Acid: "/lsd" });
});

it("preserves a direct article origin without publishing that destination on the report", async () => {
  const result = await loadReportRoute("a-story");
  if (result.kind !== "ok") throw new Error("Report unavailable");
  const { substanceBySlug, substanceLinks } = result.pageProps;
  expect(substanceLinks).toEqual({ DCK: "/deschloroketamine" });
  expect(getReportBackTarget({ substanceBySlug, fromSubstanceSlug: "direct" }).href).toBe("/direct");
  expect(getReportBackTarget({ substanceBySlug, fromSubstanceSlug: "unknown" }).href).toBe("/reports");
});

it("prefers real slugs, accepts unique titles and rejects ambiguous, missing and inherited names", () => {
  const names = ["DCK", " 2C-B ", "2cb", "Shared", "Molly", "Variant title", "constructor"];
  const links = buildReportSubstanceLinks(names.map((name) => ({ name })), [
    { slug: "dck", name: "DCK" },
    { slug: "deschloroketamine", name: "Deschloroketamine" },
    { slug: "2c-b", name: "2C-B" },
    { slug: "one", name: "Shared" },
    { slug: "two", name: "Shared" },
    { slug: "article", name: "Variant title" },
  ]);
  expect(links).toEqual({
    DCK: "/dck", "2C-B": "/2c-b", "2cb": "/2c-b", "Variant title": "/article",
  });
});

it("links the recorded botanical name and avoids inferring destinations from shared icons or similar names", () => {
  const names = ["Datura stramonium", "Syrian Rue", "THC", "3-MeO-PCiPr"];
  const links = buildReportSubstanceLinks(names.map((name) => ({ name })), [
    { slug: "datura", name: "Datura" },
    { slug: "harmine", name: "Harmine" },
    { slug: "cannabis", name: "Cannabis" },
    { slug: "3-meo-pcpr", name: "3-MeO-PCPr" },
  ]);
  expect(links).toEqual({ "Datura stramonium": "/datura" });
});
