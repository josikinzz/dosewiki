import { describe, expect, it } from "vitest";
import { reviewPublicationTargets } from "@/app/api/dev/translation-narrative/narrativeRoutes";
import { PUBLIC_DATA_CACHE_TAGS, publicTranslationTag } from "../data/publicData.cacheTags";
import { resolvePublicationEffects } from "./publicCacheContract";
import { isPublicationTarget, TRANSLATED_RECORD_KINDS } from "./publicationWire";

const KINDS = ["article", ...TRANSLATED_RECORD_KINDS] as const;

describe("translation publications", () => {
  it.each(KINDS)("expires only the translated %s in its own language", (kind) => {
    const targets = reviewPublicationTargets(kind, "example", "ru");
    expect(targets.every(isPublicationTarget)).toBe(true);
    const { paths, tags } = resolvePublicationEffects(targets);
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.filter(({ path }) => !path.startsWith("/ru/"))).toEqual([]);
    expect(tags).toContain(`data-public:translations:ru:${kind}:example`);
    const shared = new Set<string>(Object.values(PUBLIC_DATA_CACHE_TAGS));
    expect(tags.filter((tag) => shared.has(tag))).toEqual([]);
  });

  it.each(KINDS)("publishes nothing for a %s in a language without a public site", (kind) => {
    expect(reviewPublicationTargets(kind, "example", "ko")).toEqual([]);
  });

  it("expires the tag a profile reader carries when the job slug is lowercase", () => {
    const { tags } = resolvePublicationEffects(reviewPublicationTargets("profile", "alice", "ru"));
    expect(tags).toContain(publicTranslationTag("ru", "profile", "ALICE"));
  });

  it("refuses malformed translated records", () => {
    const target = { kind: "record-translation", recordKind: "report", slug: "example", locale: "ru" };
    expect(isPublicationTarget(target)).toBe(true);
    for (const change of [{ recordKind: "article" }, { locale: "ko" }, { slug: "../x" }, { dependency: "detail" }]) {
      expect(isPublicationTarget({ ...target, ...change })).toBe(false);
    }
  });
});
