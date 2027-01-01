import { describe, expect, it } from "vitest";
import { getMechanismPath, parseMechanismEntry } from "@/features/article/components/sections/pharmacologyMechanisms";
import { publicHref } from "@/utils/publicHref";
import { normalizeMechanisms } from "../../schema";
import { movedMechanism } from "../config/publishedMechanisms";
import { deriveMechanismRouteData } from "./mechanismRouteDerivation";

const derive = (labels: Record<string, string[]>) =>
  deriveMechanismRouteData(
    Object.entries(labels).map(([displayName, tags]) => ({
      displayName,
      priority: null,
      indexCategories: [],
      mechanisms: normalizeMechanisms(tags),
      record: displayName,
    })),
  );

const articleHref = (label: string) => {
  const { base, qualifier } = parseMechanismEntry(label);
  return getMechanismPath(base, qualifier)?.href;
};

describe("mechanism routes", () => {
  it.each([
    "binding affinity; do not relabel as 5-HT2A or infer agonism from this assay",
    "agonist",
    "Uptake inhibitor",
    "positive allosteric modulator",
    "high-efficacy agonist",
    "partial agonist in this assay",
    "Uptake inhibitor and partial releasing agent",
    "preferential binding",
    "MAO-A interaction not detected",
    "3-Hydroxyphenazepam is a GABA-A receptor positive allosteric modulator.",
  ])("keeps the note %s off the site and unlinked", (label) => {
    expect(derive({ A: [label] }).mechanismSummaries).toEqual([]);
    expect(articleHref(label)).toBeUndefined();
  });

  it("merges duplicate wordings and forwards their old addresses", () => {
    const { mechanismMap } = derive({
      A: ["NMDA receptor antagonist (noncompetitive)", "Melatonin receptor 1 agonist (full)"],
      B: ["NMDA receptor antagonist (non-competitive)", "Melatonin MT1 receptor agonist"],
    });
    expect([...mechanismMap.keys()]).toEqual(["nmda-receptor-antagonist", "melatonin-mt1-receptor-agonist"]);
    expect(mechanismMap.get("nmda-receptor-antagonist")?.qualifiers.map(({ key, records }) => [key, records.size]))
      .toEqual([["non-competitive", 2]]);
    expect(movedMechanism("melatonin-receptor-1-agonist")?.mechanismSlug).toBe("melatonin-mt1-receptor-agonist");
    expect(movedMechanism("nmda-receptor-antagonist", "noncompetitive")?.qualifierSlug).toBe("non-competitive");
    expect(movedMechanism("nmda-receptor-antagonist")).toBeNull();
  });

  it("keeps opioid receptor types apart", () => {
    const { mechanismMap } = derive({
      A: ["μ-opioid receptor agonist (full)"],
      B: ["κ-opioid receptor agonist"],
      C: ["kappa-opioid receptor agonist"],
    });
    expect([...mechanismMap].map(([slug, entry]) => [slug, entry.name, entry.records.size])).toEqual([
      ["mu-opioid-receptor-agonist", "μ-opioid receptor agonist", 1],
      ["kappa-opioid-receptor-agonist", "κ-opioid receptor agonist", 2],
    ]);
  });

  it("files an unrecognised qualifier under the general mechanism", () => {
    const { mechanismMap } = derive({ A: ["5-HT2B receptor agonist (unverified individually in abstract)"] });
    expect(mechanismMap.get("5-ht2b-receptor-agonist")?.qualifiers.map(({ label }) => label)).toEqual(["General"]);
  });

  it("gives an article link the address of a page that exists", () => {
    const labels = [
      "5-HT2A receptor agonist (partial)",
      "5-HT2A receptor partial agonist",
      "TAAR1 agonist (trace amine-associated receptor)",
      "Dopamine transporter uptake inhibitor",
      "Voltage-gated calcium channel α2δ subunit ligand",
      "Serotonin reuptake inhibitor (selective, SSRI)",
    ];
    const { mechanismMap } = derive({ A: labels });
    const pages = [...mechanismMap].flatMap(([slug, { qualifiers }]) => [
      publicHref.mechanism(slug),
      ...qualifiers.map(({ key }) => publicHref.mechanism(slug, key)),
    ]);
    for (const label of labels) expect(pages).toContain(articleHref(label));
  });
});
