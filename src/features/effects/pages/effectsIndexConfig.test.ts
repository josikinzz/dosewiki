import { expect, it } from "vitest";
import { FLAT_CATEGORIES, PARENT_CATEGORIES, selectIndexEffects } from "./effectsIndexConfig";

it("counts only effects and keeps untagged effects browsable", () => {
  const { effects, uncategorized } = selectIndexEffects([
    { slug: "geometry", tags: ["visual", "geometric"] },
    { slug: "identity-alteration", tags: [] },
    { slug: "geometry-video-script", tags: [] },
    { slug: "focus-enhancement", tags: ["cognitive"] },
  ]);
  expect(effects.map((effect) => effect.slug)).toEqual(["geometry", "identity-alteration", "focus-enhancement"]);
  expect(uncategorized.map((effect) => effect.slug)).toEqual(["identity-alteration", "focus-enhancement"]);
});

it("gives taste and smell their own landing points", () => {
  const smellTaste = PARENT_CATEGORIES.find((category) => category.key === "smell-taste");
  expect(smellTaste?.subcategories.map((subcategory) => subcategory.anchor)).toEqual(["taste", "smell"]);
  expect(FLAT_CATEGORIES.filter((category) => category.anchor).map((category) => category.anchor)).toEqual(["taste", "smell"]);
});
