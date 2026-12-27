import { expect, it } from "vitest";
import { selectIndexEffects } from "./effectsIndexConfig";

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
