import { describe, expect, it } from "vitest";
import { hasUnparsedComboTitle } from "./lib/config.mjs";
import {
  applyShowcaseArtistDiversity,
  computeCompositeQuality,
  detectComboStatus,
  rankPlaylistCandidates,
  validateHardTierMonotonicity,
} from "./lib/ranking.mjs";
import {
  applyValidatedRerankSelection,
  selectEligibleRerankPool,
} from "./lib/rerank.mjs";
import {
  applyEffectCuratorSelection,
  selectEffectCuratorPool,
  spacePromotedArtists,
} from "./lib/effect-curator.mjs";
import {
  cleanSubstanceSummary,
  selectSubstanceCuratorPool,
} from "./lib/substance-curator.mjs";

function makeScore(overrides = {}) {
  return {
    cacheKey: "k",
    scores: {
      craft_and_clarity: 4,
      taste_and_class: 4,
      phenomenological_realism: 4,
      showcase_hook: 4,
      observed_viewing_mode: "open-eye",
      detected_combo: false,
      detected_substances: [],
      is_meme_or_joke: false,
      is_heavy_watermark_or_text_overlay: false,
      is_unsettling_or_horror: false,
      is_low_effort_ai_slop: false,
      is_not_a_replication: false,
      aesthetic_family: "photoreal-oev",
      one_line_rationale: "Clean realistic visual.",
      ...overrides,
    },
  };
}

function makeRow(slug, overrides = {}) {
  return {
    slug,
    title: slug.replace(/-/g, " "),
    artist: "Artist A",
    type: "video",
    format: "mp4",
    viewing_mode: "open-eye",
    width: 1280,
    height: 720,
    r2_key: `media/${slug}.mp4`,
    title_drugs: [{ slug: "lsd", name: "LSD", class: "psychedelics" }],
    title_class_mentions: [],
    effect_slug: "drifting",
    effect_tags: [],
    content_tags: [],
    ...overrides,
  };
}

describe("replication playlist ordering engine", () => {
  it("detects unparsed combo titles alongside DB and vision-LLM flags", () => {
    expect(hasUnparsedComboTitle("325ug LSD Peak + Weed")).toBe(true);
    expect(hasUnparsedComboTitle("Candyflip visual replication")).toBe(true);
    expect(hasUnparsedComboTitle("DXM mixed with Benadryl")).toBe(true);
    expect(hasUnparsedComboTitle("200ug LSD in the forest")).toBe(false);
    expect(hasUnparsedComboTitle("Psilocybin Mushrooms open eye drifting")).toBe(false);

    const comboByTitle = detectComboStatus(
      makeRow("lsd-plus-weed", { title: "LSD + Weed Visuals" }),
      makeScore({ detected_combo: false }),
    );
    expect(comboByTitle.isCombo).toBe(true);
    expect(comboByTitle.sources).toContain("title");

    const comboByVision = detectComboStatus(
      makeRow("ambiguous", { title: "Peak night" }),
      makeScore({ detected_combo: true }),
    );
    expect(comboByVision.isCombo).toBe(true);
    expect(comboByVision.sources).toContain("vision-llm");
  });

  it("orders open-eye videos ahead of stills, closed-eye, combos, and memes on OEV playlists", () => {
    const members = [
      { row: makeRow("meme-vid", { artist: "M" }), provenance: { matchedVia: "specific_drug" } },
      { row: makeRow("combo-vid", { title: "LSD + Weed", artist: "C" }), provenance: { matchedVia: "specific_drug" } },
      { row: makeRow("cev-vid", { viewing_mode: "closed-eye", artist: "V" }), provenance: { matchedVia: "specific_drug" } },
      { row: makeRow("oev-still", { type: "image", format: "webp", artist: "S" }), provenance: { matchedVia: "specific_drug" } },
      { row: makeRow("oev-vid-great", { artist: "G" }), provenance: { matchedVia: "specific_drug" } },
      { row: makeRow("oev-vid-sloppy", { artist: "W" }), provenance: { matchedVia: "specific_drug" } },
      { row: makeRow("class-fallback-vid", { artist: "F" }), provenance: { matchedVia: "drug_class" } },
    ];

    const scoresBySlug = new Map([
      ["meme-vid", makeScore({ is_meme_or_joke: true, taste_and_class: 1 })],
      ["combo-vid", makeScore({ craft_and_clarity: 5, taste_and_class: 5, detected_combo: true })],
      ["cev-vid", makeScore({ observed_viewing_mode: "closed-eye", craft_and_clarity: 5, taste_and_class: 5 })],
      ["oev-still", makeScore({ craft_and_clarity: 5, taste_and_class: 5, phenomenological_realism: 4, showcase_hook: 4 })],
      ["oev-vid-great", makeScore({ craft_and_clarity: 5, taste_and_class: 5, phenomenological_realism: 5, showcase_hook: 5 })],
      ["oev-vid-sloppy", makeScore({ craft_and_clarity: 3, taste_and_class: 3, phenomenological_realism: 2, showcase_hook: 2 })],
      ["class-fallback-vid", makeScore({ craft_and_clarity: 5, taste_and_class: 5 })],
    ]);

    const ranked = rankPlaylistCandidates({
      members,
      scoresBySlug,
      playlist: { kind: "substance", slug: "lsd", title: "LSD" },
    });

    expect(ranked.map((c) => c.slug)).toEqual([
      "oev-vid-great",     // Best OEV video leads
      "oev-still",         // Iconic 5/5 OEV still beats sloppy 2/5 video
      "oev-vid-sloppy",    // Weak OEV video still before CEV
      "cev-vid",           // CEV after OEV
      "combo-vid",         // Combos pushed behind non-combos
      "class-fallback-vid",// drug_class fallback behind specific_drug
      "meme-vid",          // Memes deferred to very back
    ]);
    expect(validateHardTierMonotonicity(ranked)).toBe(true);
  });

  it("does not penalize closed-eye works on CEV-native effects or breakthrough drugs", () => {
    const members = [
      { row: makeRow("oev-mid", { viewing_mode: "open-eye", artist: "A" }) },
      { row: makeRow("cev-masterpiece", { viewing_mode: "closed-eye", artist: "B" }) },
    ];
    const scoresBySlug = new Map([
      ["oev-mid", makeScore({ craft_and_clarity: 3, taste_and_class: 3, phenomenological_realism: 3, showcase_hook: 3 })],
      ["cev-masterpiece", makeScore({ observed_viewing_mode: "closed-eye", craft_and_clarity: 5, taste_and_class: 5, phenomenological_realism: 5, showcase_hook: 5 })],
    ]);

    const rankedEffect = rankPlaylistCandidates({
      members,
      scoresBySlug,
      playlist: { kind: "effect", slug: "internal-hallucination", title: "Internal hallucination" },
    });
    expect(rankedEffect[0].slug).toBe("cev-masterpiece");

    const rankedDmt = rankPlaylistCandidates({
      members,
      scoresBySlug,
      playlist: { kind: "substance", slug: "dmt", title: "DMT" },
    });
    expect(rankedDmt[0].slug).toBe("cev-masterpiece");
  });

  it("does not penalize unsettling horror on dark-native playlists like shadow-people or diphenhydramine", () => {
    const row = makeRow("shadow-vid");
    const score = makeScore({ is_unsettling_or_horror: true, taste_and_class: 4, craft_and_clarity: 4 });
    const normalQ = computeCompositeQuality(row, score, { darkNative: false });
    const darkQ = computeCompositeQuality(row, score, { darkNative: true });
    expect(darkQ).toBeGreaterThan(normalQ + 20);
  });

  it("spaces repeated artists inside Top 12 without dropping any member", () => {
    const members = [
      { row: makeRow("a-1", { artist: "StingrayZ" }) },
      { row: makeRow("a-2", { artist: "StingrayZ" }) },
      { row: makeRow("a-3", { artist: "StingrayZ" }) },
      { row: makeRow("b-1", { artist: "Symmetric Vision" }) },
      { row: makeRow("c-1", { artist: "Josie" }) },
    ];
    const scoresBySlug = new Map([
      ["a-1", makeScore({ craft_and_clarity: 5, taste_and_class: 5, phenomenological_realism: 5, showcase_hook: 5 })],
      ["a-2", makeScore({ craft_and_clarity: 5, taste_and_class: 5, phenomenological_realism: 5, showcase_hook: 4 })],
      ["a-3", makeScore({ craft_and_clarity: 5, taste_and_class: 5, phenomenological_realism: 4, showcase_hook: 4 })],
      ["b-1", makeScore({ craft_and_clarity: 5, taste_and_class: 4, phenomenological_realism: 5, showcase_hook: 4 })],
      ["c-1", makeScore({ craft_and_clarity: 4, taste_and_class: 5, phenomenological_realism: 4, showcase_hook: 4 })],
    ]);

    const ranked = rankPlaylistCandidates({
      members,
      scoresBySlug,
      playlist: { kind: "effect", slug: "drifting", title: "Drifting" },
      applyDiversity: true,
    });

    expect(ranked.length).toBe(5);
    expect(new Set(ranked.map((c) => c.slug)).size).toBe(5);
    // First two slots should not both be StingrayZ when close peers exist
    expect(ranked[0].row.artist).toBe("StingrayZ");
    expect(ranked[1].row.artist).not.toBe("StingrayZ");
  });

  it("preserves hard tier invariants during Stage 3 contact-sheet reranking", () => {
    const members = [
      { row: makeRow("ok-1", { artist: "A" }), provenance: { matchedVia: "specific_drug" } },
      { row: makeRow("ok-2", { artist: "B" }), provenance: { matchedVia: "specific_drug" } },
      { row: makeRow("ok-3", { artist: "C" }), provenance: { matchedVia: "specific_drug" } },
      { row: makeRow("ok-4", { artist: "D" }), provenance: { matchedVia: "specific_drug" } },
      { row: makeRow("fallback-1", { artist: "E" }), provenance: { matchedVia: "drug_class" } },
    ];
    const scoresBySlug = new Map(members.map((m) => [m.row.slug, makeScore()]));
    const ranked = rankPlaylistCandidates({
      members,
      scoresBySlug,
      playlist: { kind: "substance", slug: "ketamine", title: "Ketamine" },
    });

    const pool = selectEligibleRerankPool(ranked, 24);
    // Only the 4 specific_drug items enter the rerank pool; drug_class fallback cannot be promoted
    expect(pool.map((c) => c.slug)).toEqual(["ok-1", "ok-2", "ok-3", "ok-4"]);

    const reranked = applyValidatedRerankSelection(ranked, pool.length, [4, 2, 1, 3], 12);
    expect(reranked.applied).toBe(true);
    expect(reranked.candidates.map((c) => c.slug)).toEqual([
      "ok-4",
      "ok-2",
      "ok-1",
      "ok-3",
      "fallback-1",
    ]);
    expect(validateHardTierMonotonicity(reranked.candidates)).toBe(true);
  });

  it("handles applyShowcaseArtistDiversity safely on small playlists", () => {
    const members = [{ row: makeRow("solo") }];
    const ranked = rankPlaylistCandidates({
      members,
      scoresBySlug: new Map([["solo", makeScore()]]),
      playlist: { kind: "effect", slug: "drifting", title: "Drifting" },
    });
    expect(applyShowcaseArtistDiversity(ranked).map((c) => c.slug)).toEqual(["solo"]);
  });

  it("includes both OEV and CEV works in the effect curator pool and pushes downranked items to the back of the eligible tier", () => {
    const members = [
      ...Array.from({ length: 12 }, (_, idx) => ({
        row: makeRow(`oev-${idx + 1}`, {
          viewing_mode: "open-eye",
          effect_slug: "drifting",
          effect_tags: ["visual-disconnection"],
          artist: `OevArtist${idx}`,
        }),
      })),
      {
        row: makeRow("cev-masterpiece-1", {
          viewing_mode: "closed-eye",
          effect_slug: "visual-disconnection",
          artist: "CevArtist1",
        }),
      },
      {
        row: makeRow("cev-masterpiece-2", {
          viewing_mode: "closed-eye",
          effect_slug: "visual-disconnection",
          artist: "CevArtist2",
        }),
      },
      {
        row: makeRow("anime-clip", {
          viewing_mode: "open-eye",
          effect_slug: "visual-disconnection",
          artist: "AnimeEdits",
        }),
      },
      {
        row: makeRow("combo-work", {
          title: "Ketamine + LSD",
          viewing_mode: "open-eye",
          effect_slug: "visual-disconnection",
          artist: "ComboArtist",
        }),
      },
    ];

    const scoresBySlug = new Map(
      members.map((m) => [
        m.row.slug,
        makeScore({
          observed_viewing_mode: m.row.viewing_mode,
          detected_combo: m.row.slug === "combo-work",
          craft_and_clarity: m.row.slug.startsWith("cev-") ? 5 : 4,
          taste_and_class: m.row.slug.startsWith("cev-") ? 5 : 4,
          phenomenological_realism: m.row.slug.startsWith("cev-") ? 5 : 4,
          showcase_hook: 4,
        }),
      ]),
    );

    const playlist = {
      kind: "effect",
      slug: "visual-disconnection",
      title: "Visual disconnection",
      summary: "Visual disconnection is the experience of becoming distanced from one's sense of vision.",
    };
    const ranked = rankPlaylistCandidates({ members, scoresBySlug, playlist });

    // Even with a small poolCap=8 on an OEV-default effect, CEV primary masterpieces enter the pool
    const { eligibleCount, pool } = selectEffectCuratorPool(ranked, playlist, 8);
    expect(eligibleCount).toBe(15); // all 15 non-combo works
    expect(pool.some((c) => c.slug === "cev-masterpiece-1")).toBe(true);
    expect(pool.some((c) => c.slug === "cev-masterpiece-2")).toBe(true);
    expect(pool.some((c) => c.slug === "combo-work")).toBe(false);

    const cevIdx1 = pool.findIndex((c) => c.slug === "cev-masterpiece-1") + 1;
    const cevIdx2 = pool.findIndex((c) => c.slug === "cev-masterpiece-2") + 1;
    const animeIdx = pool.findIndex((c) => c.slug === "anime-clip") + 1;
    expect(animeIdx).toBeGreaterThan(0);

    const outcome = applyEffectCuratorSelection(
      ranked,
      eligibleCount,
      pool,
      [cevIdx1, cevIdx2],
      [animeIdx],
    );
    expect(outcome.applied).toBe(true);
    expect(outcome.candidates.length).toBe(ranked.length);
    expect(outcome.candidates[0].slug).toBe("cev-masterpiece-1");
    expect(outcome.candidates[1].slug).toBe("cev-masterpiece-2");
    // Anime clip pushed to the back of the eligible tier, right before combo-work
    expect(outcome.candidates[14].slug).toBe("anime-clip");
    expect(outcome.candidates[15].slug).toBe("combo-work");
    expect(outcome.downrankedSlugs).toEqual(["anime-clip"]);
    expect(validateHardTierMonotonicity(outcome.candidates)).toBe(true);
  });

  it("caps single-artist dominance in the effect curator pool and spaces promoted artists", () => {
    const members = [
      ...Array.from({ length: 8 }, (_, idx) => ({
        row: makeRow(`sv-${idx + 1}`, { artist: "Symmetric Vision", effect_slug: "drifting" }),
      })),
      ...Array.from({ length: 6 }, (_, idx) => ({
        row: makeRow(`other-${idx + 1}`, { artist: `Artist${idx + 1}`, effect_slug: "drifting" }),
      })),
    ];
    const scoresBySlug = new Map(
      members.map((m) => [
        m.row.slug,
        makeScore({
          craft_and_clarity: m.row.slug.startsWith("sv-") ? 5 : 4,
          taste_and_class: m.row.slug.startsWith("sv-") ? 5 : 4,
          phenomenological_realism: 5,
          showcase_hook: 5,
        }),
      ]),
    );
    const playlist = { kind: "effect", slug: "drifting", title: "Drifting", summary: "Drifting" };
    const ranked = rankPlaylistCandidates({ members, scoresBySlug, playlist });

    const { pool } = selectEffectCuratorPool(ranked, playlist, 10);
    const svInPool = pool.filter((c) => c.artistKey === "symmetric vision").length;
    expect(svInPool).toBeLessThanOrEqual(4);

    const spaced = spacePromotedArtists([
      ...ranked.filter((c) => c.artistKey === "symmetric vision").slice(0, 5),
      ...ranked.filter((c) => c.artistKey !== "symmetric vision").slice(0, 4),
    ]);
    expect(spaced[0].artistKey).toBe("symmetric vision");
    expect(spaced[1].artistKey).not.toBe("symmetric vision");
  });

  it("never lets uninspected low-quality slop jump ahead of downranked high-craft works", () => {
    const members = [
      { row: makeRow("good-1", { artist: "A" }) },
      { row: makeRow("good-2", { artist: "B" }) },
      { row: makeRow("good-3", { artist: "C" }) },
      { row: makeRow("good-4", { artist: "D" }) },
      { row: makeRow("slop-uninspected", { artist: "E" }) },
    ];
    const scoresBySlug = new Map([
      ["good-1", makeScore({ craft_and_clarity: 5, taste_and_class: 5 })],
      ["good-2", makeScore({ craft_and_clarity: 5, taste_and_class: 5 })],
      ["good-3", makeScore({ craft_and_clarity: 5, taste_and_class: 5 })],
      ["good-4", makeScore({ craft_and_clarity: 5, taste_and_class: 5 })],
      ["slop-uninspected", makeScore({ craft_and_clarity: 1, taste_and_class: 1, is_low_effort_ai_slop: true })],
    ]);
    const playlist = { kind: "effect", slug: "external-hallucination", title: "External hallucination", summary: "External" };
    const ranked = rankPlaylistCandidates({ members, scoresBySlug, playlist });
    const { eligibleCount, pool } = selectEffectCuratorPool(ranked, playlist, 4);
    const outcome = applyEffectCuratorSelection(ranked, eligibleCount, pool, [1], [2, 3, 4]);
    expect(outcome.applied).toBe(true);
    // Slop (Q < 58) stays at the very back, AFTER downranked high-craft works
    expect(outcome.candidates[outcome.candidates.length - 1].slug).toBe("slop-uninspected");
    expect(outcome.candidates[0].slug).toBe(pool[0].slug);
  });

  it("lets museum-grade stills beat weaker videos on effect playlists and always includes top stills in the curator pool", () => {
    const members = [
      ...Array.from({ length: 12 }, (_, idx) => ({
        row: makeRow(`vid-${idx + 1}`, {
          type: "video",
          viewing_mode: "closed-eye",
          effect_slug: "autonomous-entity",
          artist: `VidArtist${idx}`,
        }),
      })),
      {
        row: makeRow("iconic-still", {
          type: "image",
          format: "webp",
          viewing_mode: "closed-eye",
          effect_slug: "autonomous-entity",
          artist: "VisionaryMaster",
        }),
      },
    ];
    const scoresBySlug = new Map(
      members.map((m) => [
        m.row.slug,
        m.row.slug === "iconic-still"
          ? makeScore({
              observed_viewing_mode: "closed-eye",
              craft_and_clarity: 5,
              taste_and_class: 5,
              phenomenological_realism: 5,
              showcase_hook: 5,
            })
          : makeScore({
              observed_viewing_mode: "closed-eye",
              craft_and_clarity: 3,
              taste_and_class: 4,
              phenomenological_realism: 4,
              showcase_hook: 4,
            }),
      ]),
    );
    const playlist = {
      kind: "effect",
      slug: "autonomous-entity",
      title: "Autonomous entity",
      summary: "Contact with seemingly sentient beings.",
    };
    const ranked = rankPlaylistCandidates({ members, scoresBySlug, playlist });
    expect(ranked[0].slug).toBe("iconic-still");

    const { pool } = selectEffectCuratorPool(ranked, playlist, 8);
    expect(pool.some((c) => c.slug === "iconic-still")).toBe(true);
  });

  it("cleans citation markup from substance summaries and keeps drug_class fallbacks out of the substance curator pool", () => {
    expect(
      cleanSubstanceSummary(
        "Dextromethorphan is a dissociative[cite:abc-123][citation-needed] linked to [[ketamine|Ketamine]].",
      ),
    ).toBe("Dextromethorphan is a dissociative linked to Ketamine.");

    const members = [
      ...Array.from({ length: 6 }, (_, idx) => ({
        row: makeRow(`dxm-oev-${idx + 1}`, { viewing_mode: "open-eye", artist: `Oev${idx}` }),
        provenance: { matchedVia: "specific_drug" },
      })),
      {
        row: makeRow("dxm-still-great", { type: "image", format: "webp", viewing_mode: "open-eye", artist: "StillA" }),
        provenance: { matchedVia: "specific_drug" },
      },
      {
        row: makeRow("dxm-cev-great", { viewing_mode: "closed-eye", artist: "CevA" }),
        provenance: { matchedVia: "specific_drug" },
      },
      {
        row: makeRow("class-fallback-item", { viewing_mode: "open-eye", artist: "FallbackA" }),
        provenance: { matchedVia: "drug_class" },
      },
    ];
    const scoresBySlug = new Map(
      members.map((m) => [
        m.row.slug,
        makeScore({
          observed_viewing_mode: m.row.viewing_mode,
          craft_and_clarity: 5,
          taste_and_class: 5,
          phenomenological_realism: 5,
          showcase_hook: 4,
        }),
      ]),
    );
    const ranked = rankPlaylistCandidates({
      members,
      scoresBySlug,
      playlist: { kind: "substance", slug: "dextromethorphan", title: "DXM" },
    });
    const { eligibleCount, pool } = selectSubstanceCuratorPool(ranked, 6);
    expect(eligibleCount).toBe(8);
    expect(pool.some((c) => c.slug === "class-fallback-item")).toBe(false);
    expect(pool.some((c) => c.slug === "dxm-still-great")).toBe(true);
    expect(pool.some((c) => c.slug === "dxm-cev-great")).toBe(true);
  });
});
