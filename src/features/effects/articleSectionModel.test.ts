import { describe, expect, it } from "vitest";
import {
  buildEffectArticleModel,
  getEffectArticleTocItems,
  type SubjectiveEffectArticle,
} from "./articleSectionModel";
import { splitIntensityLevels } from "./articleOpening";
import type { VCodeNode } from "./vcode/types";

const p = (...children: (string | VCodeNode)[]): VCodeNode => ({ name: "p", properties: {}, children });
const image = (title: string): VCodeNode => ({ name: "captioned-image", properties: { title }, children: [] });
const level = (n: number): VCodeNode => ({
  name: "headered-textbox",
  properties: { label: `Level ${n}`, header: `Stage ${n}` },
  children: [`Description of level ${n}.`],
});

const definition =
  "Geometry is the experience of a person's field of vision becoming partially or completely encompassed by ever-shifting, colourful, and complex geometric patterns, form constants, phosphenes, shapes, fractals, and colours.";
const summary =
  "Geometry is the experience of a person's field of vision becoming partially or completely encompassed by fast-moving, colourful, and extremely complex geometric patterns, form constants, shapes, fractals, and colours.";

const geometryContent: (string | VCodeNode)[] = [
  image("Level 4 example"),
  p(definition),
  p("Geometry is rarely motionless."),
  p(
    "It is most commonly induced by psychedelics.",
    image("Open eye example"),
    "This effect is capable of manifesting itself across seven different levels of intensity.",
  ),
  "\n\n",
  ...[1, 2, 3, 4, 5, 6, 7].flatMap((n) => [level(n), "\n\n"]),
];

function effect(overrides: Partial<SubjectiveEffectArticle>): SubjectiveEffectArticle {
  return { slug: "geometry", name: "Geometry", tags: ["visual"], summary, description_raw: "", ...overrides };
}

describe("splitIntensityLevels", () => {
  it("moves the run of levels and its introduction under one heading", () => {
    const split = splitIntensityLevels(geometryContent);

    expect(split?.before).toHaveLength(4);
    expect(split?.before[3]).toEqual(p("It is most commonly induced by psychedelics.", image("Open eye example")));
    expect(split?.levels[0]).toEqual(
      p("This effect is capable of manifesting itself across seven different levels of intensity."),
    );
    expect(split?.levels.filter((node) => typeof node !== "string" && node.name === "headered-textbox")).toHaveLength(7);
  });

  it("ignores an article without a run of levels", () => {
    expect(splitIntensityLevels([p("Watery eyes are a physical effect."), level(1)])).toBeNull();
  });
});

describe("buildEffectArticleModel", () => {
  it("lists Levels once in the contents when the article has a run of levels", () => {
    const model = buildEffectArticleModel({ effect: effect({ description_ast: geometryContent }) });
    const toc = getEffectArticleTocItems(model);

    expect(toc.map((item) => item.id)).toEqual(["overview", "levels"]);
    expect(toc[1].label).toBe("Levels");
    expect(model.hero.lead).toBeUndefined();
    expect(model.hero.summary).toBe(summary);
  });

  it("omits hero.lead whenever a full description exists, even if the summary is worded differently", () => {
    const model = buildEffectArticleModel({
      effect: effect({
        slug: "watery-eyes",
        name: "Watery eyes",
        summary: "A tearing response sometimes reported alongside yawning on tryptamines.",
        description_ast: [p("Watery eyes are a physical effect which results in continuous streaming of the tear ducts.")],
        external_links: [{ title: "Tears", url: "https://en.wikipedia.org/wiki/Tears" }],
      }),
    });
    const toc = getEffectArticleTocItems(model);

    expect(toc.map((item) => item.id)).toEqual(["overview", "sources"]);
    expect(toc[1].label).toBe("Further Reading");
    expect(model.hero.lead).toBeUndefined();
    expect(model.hero.summary).toContain("tearing response");
  });

  it("falls back to hero.lead when an effect has no description body", () => {
    const model = buildEffectArticleModel({
      effect: effect({
        slug: "stub-effect",
        name: "Stub effect",
        summary: "Short summary only.",
        description_raw: "",
      }),
    });

    expect(model.hero.lead).toBe("Short summary only.");
    expect(model.hero.summary).toBe("Short summary only.");
  });

  it("names the sources References when papers are cited", () => {
    const model = buildEffectArticleModel({
      effect: effect({
        description_ast: [p(definition)],
        citations: [{ text: "Abraham, H. D. (1983).", url: "https://example.org/abraham" }],
      }),
    });

    const toc = getEffectArticleTocItems(model);
    expect(toc[toc.length - 1]).toMatchObject({ id: "sources", label: "References" });
  });
});
