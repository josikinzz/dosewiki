import { describe, expect, it } from "vitest";
import { classes } from "@data/substances/chemicalIndexManual.json";
import { categories } from "@data/substances/psychoactiveIndexManual.json";
import { structurePanelHref, substanceSectionHref } from "./categoryLinks";

describe("Substance Index section destinations", () => {
  it("links every tree key, canonical name and declared alias to its detail page", () => {
    for (const { key, label, aliases } of classes) {
      for (const name of [key, label, ...(aliases ?? [])]) {
        expect(substanceSectionHref(name), name).toBe(`/chemical-classes/${key}`);
      }
    }
  });

  it.each([
    ["  SCALINES  ", "scaline"],
    ["Amphetamines", "amphetamine"],
    ["NBOMes", "nbome"],
    ["Modafinil-like", "diphenylmethanethiol"],
    ["Fentanyl analogues", "anilidopiperidine"],
    ["Benzodiazepines", "benzodiazepine"],
    ["Barbiturates", "barbiturate"],
    ["GABA analogues", "gabapentinoid"],
  ])("links %s to its chemical family", (name, key) => {
    expect(substanceSectionHref(name)).toBe(`/chemical-classes/${key}`);
  });

  it("leaves organizational and mixed groups without a chemical link", () => {
    const unlinked = new Set(["General", "Common", "Natural", "Synthetic", "Antihistamines",
      "Z-drugs", "Racetam and peptide-like", "Supplements and oneirogens"]);
    const routes = new Set(classes.map(({ key }) => `/chemical-classes/${key}`));
    for (const { sections } of categories) {
      for (const { label } of sections) {
        const href = substanceSectionHref(label);
        if (unlinked.has(label) || label.startsWith("Other ")) {
          expect(href, label).toBeUndefined();
        } else {
          expect(routes, label).toContain(href);
        }
      }
    }
    expect(substanceSectionHref("Unrecognized heading")).toBeUndefined();
  });
});

describe("Chemical structure panel destinations", () => {
  it("uses the psychoactive category even when the name is also a chemical class", () => {
    for (const { key } of categories) {
      expect(structurePanelHref(key)).toBe(`/category/${key}`);
    }
    expect(substanceSectionHref("Cannabinoid")).toBe("/chemical-classes/cannabinoid");
  });

  it("links the depressant grouping without guessing routes for other buckets", () => {
    expect(structurePanelHref("depressant")).toBe("/substances/group/depressants");
    expect(structurePanelHref("other")).toBeUndefined();
    expect(structurePanelHref("oneirogen")).toBeUndefined();
    expect(structurePanelHref("unknown")).toBeUndefined();
  });
});
