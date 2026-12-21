import { z } from "zod";
import { callOpenRouterChat } from "../../../lib/openrouter-sdk.mjs";
import {
  EFFECT_CURATOR_POOL_CAP,
  applyEffectCuratorSelection,
  buildFilmstripSheets,
} from "./effect-curator.mjs";
import { extractJsonFromText } from "./scoring.mjs";

export const SUBSTANCE_CURATOR_VERSION = "substance-filmstrip-v2.1";
export const SUBSTANCE_CURATOR_POOL_CAP = EFFECT_CURATOR_POOL_CAP;

const MAX_PER_ARTIST_IN_POOL = 4;
const MIN_QUOTA_QUALITY = 55;

const SubstanceCuratorResponseSchema = z.object({
  ranked_indices: z.array(z.number().int().min(1)).min(1),
  downranked_indices: z.array(z.number().int().min(1)).default([]),
  editorial_note: z.string().min(1).max(2000),
});

const SUBSTANCE_CURATOR_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["ranked_indices", "downranked_indices", "editorial_note"],
  properties: {
    ranked_indices: {
      type: "array",
      items: { type: "integer", minimum: 1 },
      minItems: 1,
    },
    downranked_indices: {
      type: "array",
      items: { type: "integer", minimum: 1 },
    },
    editorial_note: { type: "string" },
  },
};

export const SUBSTANCE_CURATOR_SYSTEM_PROMPT = `You are the Visual Curator for dose.wiki, an encyclopedic reference on psychoactive substances and subjective effects.

You are curating the replication gallery for a single psychoactive substance page. You will receive the substance's name and its short intro summary, followed by numbered candidate replications shown as 4-frame filmstrips (for videos and animated GIFs, sampled evenly from start to finish) or single panels (for still images), along with brief metadata.

Approach this curation from a relaxed, intuitive, museum-grade editorial state of mind rather than rigid rules:
- Iconic, believable lived experience first: A reader landing on this substance's page wants to immediately see what this drug genuinely looks and feels like to experience in real life. Lead with the best-looking, classiest, most realistic and faithful replications of THIS substance.
- Single immersive scenes over grids or diagrams: Strongly prefer cohesive, single-frame first-person POV scenes and genuine visionary art over multi-panel comparison grids, rows/grids of faces or headshots, before-and-after split charts, collages, or diagrams. Trust your own eyes on the filmstrip sheet over any glowing Stage 1 text score: if an image is a multi-panel grid, split-screen comparison, collage, UI screenshot, or anime/cartoon clip, ALWAYS put it in downranked_indices rather than ranked_indices.
- Downrank non-experiential or flashy-but-fake works: Put multi-panel grids/collages, before/after comparison charts, anime or cartoon clips, video-game footage, meme edits, generic "cool trippy GIFs", festival VJ / kaleidoscope screensavers, and overly gimmicky or low-effort edits into downranked_indices, along with anything that feels clearly off-character for this substance.
- Natural perspective and medium, guided by the substance:
  - Generally, realistic, cool-looking open-eye replications make the most compelling and relatable opening showcase for most substances.
  - However, treat this loosely and let the drug's character guide you: on breakthrough or deeply visionary substances (like DMT, 5-MeO-DMT, salvia, ayahuasca, changa) or heavy dissociative hole experiences (like ketamine or high-dose DXM), extraordinary closed-eye / hyperspace / internal pieces should freely lead or sit right near the top.
  - Treat videos and still images fairly: motion is a nice plus when it enhances realism, not a hard override — a stunning, realistic still image should easily beat a mediocre, blurry, or less convincing video.
  - Respect the natural atmosphere of darker substances (such as deliriants like diphenhydramine or datura, or dim/detached dissociative scenes) while keeping ordinary psychedelics refined and tasteful.
- Curated rhythm: Slot #1 should be an unforgettable flagship replication for this drug. Keep artist and visual variety lively across the opening dozen, and prefer focused single-substance depictions over cluttered multi-drug blends.

Return ONLY strict JSON matching the schema:
- ranked_indices: ordered 1-based indices of the best genuine replications from #1 flagship onward (include up to 24 strong picks — aim for at least 12 strong picks whenever the pool has enough genuine works).
- downranked_indices: 1-based indices of candidates in the pool that are multi-panel grids/collages/comparison charts, NOT realistic lived-experience replications (anime, cartoons, generic trippy GIFs/VJ loops, memes), or clearly off-character for this substance. Never place the same index in both lists.
- editorial_note: a concise note explaining why your top picks fit this substance and what you downranked (if anything).`;

export function cleanSubstanceSummary(raw) {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/\[cite:[^\]]+\]/gi, "")
    .replace(/\[citation-needed\]/gi, "")
    .replace(/\[ref:[^\]]+\]/gi, "")
    .replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function hardTierSignature(candidate) {
  const t = candidate.tiers;
  return `${t.safetyTier}:${t.provenanceTier}:${t.comboTier}`;
}

function qualityVideoScore(candidate) {
  const videoBonus =
    candidate.mediaKindLabel === "video" ? 0.5 : candidate.mediaKindLabel === "gif" ? 0.25 : 0;
  return candidate.compositeQuality + videoBonus;
}

/**
 * Builds a balanced, artist-diverse candidate pool strictly inside the leading
 * hard tier (so specific_drug/curated matches stay ahead of drug_class fallbacks,
 * and combos/memes stay out) while exposing top open-eye works, museum-grade stills,
 * closed-eye/mixed works, AND current Stage-2 front-runners to the curator.
 */
export function selectSubstanceCuratorPool(
  rankedCandidates,
  poolCap = SUBSTANCE_CURATOR_POOL_CAP,
) {
  if (rankedCandidates.length < 4) return { eligibleCount: 0, pool: [] };
  const leadSig = hardTierSignature(rankedCandidates[0]);
  const eligible = [];
  for (const candidate of rankedCandidates) {
    if (hardTierSignature(candidate) !== leadSig) break;
    eligible.push(candidate);
  }
  if (eligible.length < 4) return { eligibleCount: eligible.length, pool: [] };
  if (eligible.length <= poolCap) {
    return { eligibleCount: eligible.length, pool: [...eligible] };
  }

  const picked = [];
  const seen = new Set();
  const artistPoolCounts = new Map();
  const addUpTo = (list, limit, { enforceArtistCap = true } = {}) => {
    let added = 0;
    for (const candidate of list) {
      if (picked.length >= poolCap || added >= limit) break;
      if (seen.has(candidate.slug)) continue;
      if (
        enforceArtistCap &&
        candidate.artistKey &&
        (artistPoolCounts.get(candidate.artistKey) ?? 0) >= MAX_PER_ARTIST_IN_POOL
      ) {
        continue;
      }
      seen.add(candidate.slug);
      picked.push(candidate);
      if (candidate.artistKey) {
        artistPoolCounts.set(candidate.artistKey, (artistPoolCounts.get(candidate.artistKey) ?? 0) + 1);
      }
      added += 1;
    }
  };

  const byPureQuality = [...eligible].sort((a, b) => {
    const diff = qualityVideoScore(b) - qualityVideoScore(a);
    if (diff !== 0) return diff;
    return a.slug.localeCompare(b.slug);
  });

  // 1. Top open-eye works (quality-gated)
  const oev = byPureQuality.filter(
    (c) => c.viewingMode === "open-eye" && c.compositeQuality >= MIN_QUOTA_QUALITY,
  );
  addUpTo(oev, Math.min(10, Math.ceil(poolCap * 0.32)));

  // 2. Top still images so extraordinary stills always get inspected alongside videos
  const stills = byPureQuality.filter(
    (c) => c.mediaKindLabel === "image" && c.compositeQuality >= MIN_QUOTA_QUALITY,
  );
  addUpTo(stills, Math.min(8, Math.ceil(poolCap * 0.25)));

  // 3. Top closed-eye / mixed works (quality-gated)
  const cevOrMixed = byPureQuality.filter(
    (c) =>
      (c.viewingMode === "closed-eye" || c.viewingMode === "mixed") &&
      c.compositeQuality >= MIN_QUOTA_QUALITY,
  );
  addUpTo(cevOrMixed, Math.min(8, Math.ceil(poolCap * 0.25)));

  // 4. Fill remaining slots from Stage 2 leading order (guarantees current front-runners are inspected)
  addUpTo(eligible, poolCap);

  // 5. Fallback fill by pure quality (uncapped if artist variety exhausted)
  addUpTo(byPureQuality, poolCap, { enforceArtistCap: false });

  return { eligibleCount: eligible.length, pool: picked };
}

export async function curateSubstancePlaylistWithFilmstrips({
  playlist,
  rankedCandidates,
  apiKey,
  mediaBaseUrl,
  model,
  filmstripCacheDir = null,
  poolCap = SUBSTANCE_CURATOR_POOL_CAP,
}) {
  const { eligibleCount, pool } = selectSubstanceCuratorPool(rankedCandidates, poolCap);
  if (pool.length < 4) {
    return {
      applied: false,
      candidates: rankedCandidates,
      editorialNote: null,
      downrankedSlugs: [],
      usage: null,
      reason: "pool-too-small",
      sheetBuffers: [],
    };
  }

  const sheetBuffers = await buildFilmstripSheets(pool, mediaBaseUrl, filmstripCacheDir);

  const manifestLines = pool.map((c, idx) => {
    const s = c.scoreRecord?.scores;
    const num = String(idx + 1).padStart(2, "0");
    const prov = c.provenance?.matchedVia ? ` | ${c.provenance.matchedVia}` : "";
    const scoresText = s
      ? `Q=${c.compositeQuality} (taste=${s.taste_and_class}, craft=${s.craft_and_clarity}, real=${s.phenomenological_realism})`
      : `Q=${c.compositeQuality}`;
    return `[${num}] ${c.mediaKindLabel.toUpperCase()} | ${c.viewingMode}${prov} | ${scoresText} | "${c.row.title}" by ${c.row.artist || "Unknown"} — ${s?.one_line_rationale || ""}`;
  });

  const summaryText = cleanSubstanceSummary(playlist.summary) || `${playlist.title} (psychoactive substance).`;

  const promptText = [
    `Substance: ${playlist.title} (${playlist.slug})`,
    `Intro Summary: ${summaryText}`,
    "",
    `Below are ${pool.length} candidate replications across ${sheetBuffers.length} filmstrip sheet(s). Each video/GIF row shows 4 evenly spaced frames from start to finish; still images show a single panel.`,
    `Rank the best, classiest, most believable lived-experience replications for "${playlist.title}" in ranked_indices, and put any multi-panel grids/collages, before/after charts, non-experiential works (anime, cartoons, generic trippy GIFs/VJ loops, memes), or off-character works in downranked_indices:`,
    "",
    ...manifestLines,
  ].join("\n");

  const userMessage = [
    { type: "text", text: promptText },
    ...sheetBuffers.map((buf) => ({
      type: "image_url",
      imageUrl: {
        url: `data:image/jpeg;base64,${buf.toString("base64")}`,
        detail: "high",
      },
    })),
  ];

  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await callOpenRouterChat({
        apiKey,
        appTitle: "Dose.wiki Substance Playlist Curator (Filmstrip v2)",
        model,
        systemPrompt: SUBSTANCE_CURATOR_SYSTEM_PROMPT,
        userMessage,
        temperature: 0.05,
        maxTokens: 1500,
        excludeReasoning: true,
        reasoningEffort: "low",
        responseFormat: {
          type: "json_schema",
          jsonSchema: {
            name: "substance_playlist_filmstrip_curation",
            strict: true,
            schema: SUBSTANCE_CURATOR_JSON_SCHEMA,
          },
        },
      });

      const parsed = SubstanceCuratorResponseSchema.parse(extractJsonFromText(response.content));
      const outcome = applyEffectCuratorSelection(
        rankedCandidates,
        eligibleCount,
        pool,
        parsed.ranked_indices,
        parsed.downranked_indices,
      );

      return {
        applied: outcome.applied,
        candidates: outcome.candidates,
        editorialNote: parsed.editorial_note,
        downrankedSlugs: outcome.downrankedSlugs,
        usage: response.usage,
        reason: outcome.reason,
        sheetBuffers,
      };
    } catch (error) {
      lastError = error;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
  }

  throw lastError ?? new Error("Substance filmstrip curation failed");
}
