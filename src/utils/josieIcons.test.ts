import { expect, it } from "vitest";
import { iconSlug, substanceIconName } from "./josieIcons";

it.each([
  ["lsd", "substance:lsd"],
  ["/lsd", "substance:lsd"],
  ["/en/lsd", "substance:lsd"],
  ["/ru/2c-b/", "substance:2c-b"],
  ["/zh/5-meo-dmt?tab=dosage#effects", "substance:5-meo-dmt"],
  ["4-aco-det", "substance:4-aco-det"],
  ["4-AcO-DET", "substance:4-aco-det"],
  ["1cp-lsd", "substance:1cp-lsd"],
  ["1cP-LSD", "substance:1cp-lsd"],
  ["1-4-butanediol", "substance:1-4-butanediol"],
  ["1,4-Butanediol", "substance:1-4-butanediol"],
  ["2C-B", "substance:2c-b"],
  ["2C-E", "substance:2c-e"],
  ["3-MeO-PCP", "substance:3-meo-pcp"],
  ["5-MeO-DMT", "substance:5-meo-dmt"],
  ["  Psilocybin Mushrooms ", "substance:psilocybin-mushrooms"],
  ["psilocybin-mushrooms", "substance:psilocybin-mushrooms"],
  ["α-PVP", "substance:a-pvp"],
  ["a-PVP", "substance:a-pvp"],
  ["Alpha-PVP", "substance:a-pvp"],
  ["N,N-DMT", "substance:dmt"],
  ["DMT", "substance:dmt"],
  ["Cannabis", "substance:cannabis"],
  ["ALCOHOL", "substance:alcohol"],
  ["Brotizolam", "substance:brotizolam"],
  ["Atropine (Belladonna)", "substance:atropine"],
])("resolves %s to %s", (value, name) => {
  expect(substanceIconName(value)).toBe(name);
  expect(iconSlug(name)).toBe(`dose-substance-${name.slice("substance:".length)}`);
});

it.each([
  ["Shrooms", "substance:psilocybin-mushrooms"],
  ["Mushrooms", "substance:psilocybin-mushrooms"],
  ["Molly", "substance:mdma"],
  ["MDMA", "substance:mdma"],
  ["GHB", "substance:ghb"],
  ["DXM", "substance:dextromethorphan"],
  ["2CB", "substance:2c-b"],
  ["Salvia divinorum", "substance:salvia"],
  ["DPH", "substance:diphenhydramine"],
  ["MXE", "substance:methoxetamine"],
  ["DCK", "substance:deschloroketamine"],
  ["2F-DCK", "substance:2-fluorodeschloroketamine"],
  ["O-DSMT", "substance:o-desmethyltramadol"],
  ["Acetaminophen", "substance:paracetamol"],
  ["Datura stramonium", "substance:datura"],
  ["Psilocybin Mushroom", "substance:psilocybin-mushrooms"],
  ["THC", "substance:cannabis"],
  ["Syrian Rue", "substance:harmine"],
])("resolves the common name %s through the route aliases", (value, name) => {
  expect(substanceIconName(value)).toBe(name);
});

it("prefers a substance's own drawing over its route alias", () => {
  expect(substanceIconName("Lean")).toBe("substance:lean");
});

it.each(["", "   ", "/", "/en/", "MDMA + LSD", "Cannabis/Alcohol", "LSD and MDMA", "unknown-drug", "effect:euphoria"])(
  "returns undefined for %j",
  (value) => {
    expect(substanceIconName(value)).toBeUndefined();
  },
);
