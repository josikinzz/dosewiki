import { describe, expect, it } from "vitest";
import { renderMarkdownDocument, siteLicense } from "./document";
import { renderEffectBody, renderSubstanceBody } from "./renderers";
import { buildLlmsFullTxt } from "./llmsFull";
import { buildApiCatalog } from "./discovery";
import { SITE_FLAVOR_CONFIGS } from "../../src/config/siteFlavor";

const reference = (id: string, title: string) => ({
  id,
  type: "journal_article" as const,
  title,
  authors: ["Doe, J."],
  year: 2020,
  url: `https://example.org/${id}`,
  sourceType: "primary_literature" as const,
  quality: "high" as const,
});

describe("agent Markdown renderers", () => {
  it("numbers substance citations in reading order and lists them", () => {
    const body = renderSubstanceBody({
      title: "Example",
      summary: "Example is a test substance [cite:b] with a second claim [cite:a].",
      classification: { psychoactive_class: ["Psychedelic"], chemical_class: [] },
      dosage: {
        routes: [{
          route: "Oral",
          bioavailability: "",
          bioavailability_notes: "",
          notes: "",
          dose_ranges: {
            threshold: { min: 10, max: null, unit: "µg" },
            light: { min: 25, max: 75, unit: "µg" },
            moderate: { min: null, max: null, unit: "µg" },
            strong: { min: null, max: null, unit: "µg" },
            heavy: { min: null, max: 300, unit: "µg" },
          },
        }],
        plateau_dosing: null,
      },
      references: [reference("a", "Alpha study"), reference("b", "Beta study")] as never,
    });
    expect(body).toContain("## Summary\n\nExample is a test substance [1] with a second claim [2].");
    expect(body).toContain("| Light | 25-75 µg |");
    expect(body).toContain("| Heavy | up to 300 µg |");
    expect(body).not.toContain("Moderate");
    const references = body.slice(body.indexOf("## References"));
    expect(references.indexOf("Beta study")).toBeLessThan(references.indexOf("Alpha study"));
    expect(references).toContain("<https://example.org/b>");
  });

  it("converts effect vcode with numbered refs and links", () => {
    const body = renderEffectBody({
      name: "Drifting",
      slug: "drifting",
      description_raw: "[p]Surfaces [b]move[/b] slowly[ref to=\"1\"][/ref]. See [int-link to=\"/effects/morphing\"]morphing[/int-link].[/p]",
      citations: [{ text: "A source", url: "https://example.org/source" }],
    }, { origin: "https://dose.wiki" });
    expect(body).toContain("Surfaces **move** slowly[1]. See [morphing](https://dose.wiki/effects/morphing).");
    expect(body).toContain("1. A source <https://example.org/source>");
  });

  it("writes YAML front matter with translation status and the disclaimer", () => {
    const doc = renderMarkdownDocument({
      title: "LSD \"quoted\"",
      type: "substance",
      canonical: "https://zh.dose.wiki/lsd",
      englishUrl: "https://dose.wiki/lsd",
      locale: "zh-Hans",
      translation: {
        status: "machine_translated",
        segments: { total: 4, human_reviewed: 1, human_needs_recheck: 0, machine_translated: 3, untranslated: 0 },
        reviewed_at: null,
      },
      apiUrl: "https://dose.wiki/api/v1/substances/lsd?locale=zh-Hans",
      license: siteLicense(SITE_FLAVOR_CONFIGS.dosewiki),
    }, "Body");
    expect(doc.startsWith("---\ntitle: \"LSD \\\"quoted\\\"\"\n")).toBe(true);
    expect(doc).toContain("  status: machine_translated\n");
    expect(doc).toContain("    machine_translated: 3\n");
    expect(doc).toContain('disclaimer: "Educational harm-reduction information, not medical advice"');
    expect(siteLicense(SITE_FLAVOR_CONFIGS.effectindex)).toContain("CC BY-NC-SA 4.0");
  });

  it("bounds /llms-full.txt and says when it truncates", () => {
    const entries = Array.from({ length: 200 }, (_, index) => ({ name: `Item ${index}`, path: `/item-${index}`, summary: "x".repeat(50) }));
    const text = buildLlmsFullTxt({
      siteName: "dose.wiki",
      description: "d",
      base: "https://dose.wiki",
      locale: "en",
      license: "CC0",
      sections: [{ heading: "Substances", entries }],
      maxBytes: 4_000,
    });
    expect(new TextEncoder().encode(text).length).toBeLessThan(4_400);
    expect(text).toContain("[Item 0](https://dose.wiki/item-0.md)");
    expect(text).toContain("[Truncated at 4000 bytes.");
  });

  it("builds an RFC 9727 linkset", () => {
    const [entry] = buildApiCatalog("https://dose.wiki").linkset;
    expect(entry.anchor).toBe("https://dose.wiki/api/v1");
    expect(entry["service-desc"][0]).toEqual({ href: "https://dose.wiki/api/v1/openapi.json", type: "application/vnd.oai.openapi+json" });
    expect(entry["service-doc"].map((link) => link.href)).toContain("https://dose.wiki/llms.txt");
  });
});
