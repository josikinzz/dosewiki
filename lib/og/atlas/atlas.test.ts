import "./fontConfig";
import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { readFileSync } from "node:fs";
import { LOCALE_CODES } from "../../../src/i18n/localeRegistry.mjs";
import manifest from "../../../src/data/atlasSocialCardManifest.generated.json";
import { translateMessage } from "../../../src/i18n/serverMessages";
import { EFFECT_CATEGORY_DEFINITIONS } from "../../../src/data/effectCategoryDefinitions";
import * as copyBlocks from "../../next/copyBlocks";
import { atlasImage } from "./image";
import { renderCard } from "./render";
import { effectExcerpt, loadCard } from "./data";
import readerPages from "./readerPages.json";

describe("localized social images", () => {
  it("resolves every published card and each reader menu in its own edition", async () => {
    expect(Object.keys(manifest.cards).sort()).toEqual(
      [...LOCALE_CODES].sort(),
    );
    for (const [code, cards] of Object.entries(manifest.cards)) {
      for (const [path, url] of Object.entries(cards)) {
        expect(atlasImage(code, path, "title")).toEqual({
          path: url,
          width: 1200,
          height: 1200,
          alt: "title",
        });
        expect(url).toMatch(
          /^https:\/\/[^/]+\/media\/sha256\/[a-f0-9]{2}\/[a-f0-9]{64}\.jpg$/,
        );
      }
    }
    for (const [code, entries] of Object.entries(readerPages)) {
      expect(Object.keys(entries).sort()).toEqual(
        Object.keys(readerPages.ar).sort(),
      );
      for (const [path, entry] of Object.entries(entries)) {
        expect(atlasImage(code, path, "")?.path).toBe(
          "/api/social/v8/" + code + (path === "/" ? "/home" : path) + ".jpg",
        );
        expect(
          readFileSync("lib/og/atlas/art/" + entry.art + ".webp").length,
        ).toBeGreaterThan(1000);
      }
    }
  });
  it("shares category art and definitions, and resolves viewers without reflecting arbitrary queries", async () => {
    expect(atlasImage("fa", "/category/opioid", "")?.path).toBe(
      manifest.cards.fa["/substances/group/opioid"],
    );
    expect((await loadCard("ar", ["category", "psychedelic"]))?.body).toBe(
      readerPages.ar["/substances/group/psychedelic"].body,
    );
    expect(atlasImage("es", "/replications?viewer=example", "")?.path).toBe(
      "/api/social/v8/es/replications/example.jpg",
    );
    expect(atlasImage("es", "/search?q=private", "")?.path).toBe(
      "/api/social/v8/es/search.jpg",
    );
    expect(atlasImage("xx", "/", "")).toBeUndefined();
  });
  it("uses published effect category definitions in every edition without a page locale", async () => {
    const copy = vi.spyOn(copyBlocks, "getCopyByKeys").mockResolvedValue(
      copyBlocks.createCopyResolver([]),
    );
    try {
      for (const { slug, description } of EFFECT_CATEGORY_DEFINITIONS) {
        for (const locale of LOCALE_CODES) {
          const card = await loadCard(locale, ["effects", "category", slug]);
          expect(card?.body?.replace(/\s+/g, " ")).toBe(
            translateMessage(locale, description).replace(/\s+/g, " "),
          );
          if (locale !== "en") expect(card?.body).not.toBe(description);
        }
      }
      const visual = await loadCard("ar", ["effects", "category", "visual-effects"]);
      expect(visual?.body).toMatch(/^[\p{Script=Arabic}]/u);
      expect(await loadCard("ar", ["effects", "category", "missing"])).toBeNull();
    } finally {
      copy.mockRestore();
    }
  });

  it("renders edited category Markdown as plain text after choosing the translation", async () => {
    const copy = vi.spyOn(copyBlocks, "getCopyByKeys").mockResolvedValue(
      copyBlocks.createCopyResolver([{
        key: "effects-category-visual-effects",
        label: "Visual Effects description",
        group: "Effect categories",
        kind: "markdown",
        body: "**Visual effects** alter [sight](/effects).\n\n*Example* &amp; detail.",
      }]),
    );
    try {
      const path = ["effects", "category", "visual-effects"];
      expect((await loadCard("en", path))?.body).toBe("Visual effects alter sight. Example & detail.");
      const definition = EFFECT_CATEGORY_DEFINITIONS.find(({ slug }) => slug === path[2])!;
      expect((await loadCard("ar", path))?.body).toBe(translateMessage("ar", definition.description));
    } finally {
      copy.mockRestore();
    }
  });

  it("prefers the short definition and otherwise extracts one sentence", () => {
    expect(
      effectExcerpt({ summary: "Short.", description_raw: "Other." }, "en"),
    ).toBe("Short.");
    expect(effectExcerpt({ description_raw: "最初の文。次の文。" }, "ja")).toBe(
      "最初の文。",
    );
    expect(effectExcerpt({}, "en")).toBe("");
  });
  it("renders square JPEGs with mixed direction and escaped markup", async () => {
    for (const locale of ["ar", "es", "ja"] as const) {
      const image = await renderCard(
        {
          ...readerPages[locale]["/"],
          body: "5-HT2A & < > " + readerPages[locale]["/"].body,
        },
        locale,
      );
      expect(await sharp(image).metadata()).toMatchObject({
        format: "jpeg",
        width: 1200,
        height: 1200,
      });
    }
  }, 60000);
});
