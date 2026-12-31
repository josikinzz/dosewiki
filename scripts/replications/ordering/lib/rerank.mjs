import sharp from "sharp";
import { z } from "zod";
import { callOpenRouterChat } from "../../../lib/openrouter-sdk.mjs";
import { RERANK_POOL_SIZE, SHOWCASE_CAP, isCevNativePlaylist } from "./config.mjs";
import { fetchThumbnailBuffer } from "./media.mjs";
import { extractJsonFromText } from "./scoring.mjs";
import { validateHardTierMonotonicity } from "./ranking.mjs";

const RerankResponseSchema = z.object({
  ordered_indices: z.array(z.number().int().min(1)).min(1),
  editorial_note: z.string().min(1).max(1500),
});

const RERANK_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["ordered_indices", "editorial_note"],
  properties: {
    ordered_indices: {
      type: "array",
      items: { type: "integer", minimum: 1 },
      minItems: 1,
    },
    editorial_note: { type: "string" },
  },
};

const RERANK_SYSTEM_PROMPT = `You are the Chief Visual Editor of dose.wiki curating the opening showcase carousel (Top 12) for a single playlist.
You are shown a numbered visual contact sheet ([01], [02], ...) of the top pre-filtered candidates, plus each candidate's media type (VIDEO / GIF / STILL), viewing mode (open-eye / closed-eye / mixed), artist, and Stage 1 quality scores.

Your job is to return the BEST editorial ordering for the opening showcase:
1. Slot #1 must be an iconic, instantly legible, museum-grade flagship work that sets a refined, classy tone for the entire page.
2. Prefer strong open-eye videos at the front (unless the playlist is closed-eye native, as noted in the prompt).
3. Create visual rhythm and artist variety across the top 12 — avoid back-to-back near-identical thumbnails or repeated artists in consecutive slots.
4. Demote any candidate that looks tacky, cluttered, blurry, dark/unreadable, or off-topic compared to stronger peers on the contact sheet.
5. Never invent indices; return ONLY valid 1-based indices from the candidate list, each at most once, covering all candidates you want prioritized (up to 12).

Return ONLY strict JSON matching the schema.`;

async function buildContactSheetJpeg(candidates, mediaBaseUrl) {
  const cols = 4;
  const rows = Math.ceil(candidates.length / cols);
  const tileW = 240;
  const tileH = 170;
  const gutter = 8;
  const width = cols * tileW + (cols + 1) * gutter;
  const height = rows * tileH + (rows + 1) * gutter;

  const composites = [];
  await Promise.all(
    candidates.map(async (candidate, idx) => {
      const col = idx % cols;
      const rowIdx = Math.floor(idx / cols);
      const left = gutter + col * (tileW + gutter);
      const top = gutter + rowIdx * (tileH + gutter);
      const label = String(idx + 1).padStart(2, "0");

      let tileBuffer;
      try {
        const raw = await fetchThumbnailBuffer(candidate.row, mediaBaseUrl, 384);
        if (raw) {
          tileBuffer = await sharp(raw)
            .resize(tileW, tileH, { fit: "cover", position: "centre" })
            .jpeg({ quality: 82 })
            .toBuffer();
        }
      } catch {
        tileBuffer = null;
      }

      if (!tileBuffer) {
        tileBuffer = await sharp({
          create: {
            width: tileW,
            height: tileH,
            channels: 3,
            background: { r: 30, g: 32, b: 38 },
          },
        })
          .jpeg({ quality: 80 })
          .toBuffer();
      }

      const mediaTag = candidate.mediaKindLabel.toUpperCase();
      const modeTag = candidate.viewingMode === "open-eye" ? "OEV" : candidate.viewingMode === "closed-eye" ? "CEV" : "MIX";
      const badgeSvg = Buffer.from(
        `<svg width="${tileW}" height="${tileH}" xmlns="http://www.w3.org/2000/svg">
          <rect x="6" y="6" width="38" height="24" rx="4" fill="rgba(10,12,18,0.88)"/>
          <text x="25" y="22" font-family="sans-serif" font-size="14" font-weight="bold" fill="#ffffff" text-anchor="middle">${label}</text>
          <rect x="${tileW - 92}" y="6" width="86" height="22" rx="4" fill="rgba(10,12,18,0.80)"/>
          <text x="${tileW - 49}" y="21" font-family="sans-serif" font-size="11" font-weight="bold" fill="#e2e8f0" text-anchor="middle">${mediaTag} · ${modeTag}</text>
        </svg>`,
      );

      const badgedTile = await sharp(tileBuffer)
        .composite([{ input: badgeSvg, top: 0, left: 0 }])
        .jpeg({ quality: 82 })
        .toBuffer();

      composites.push({ input: badgedTile, left, top });
    }),
  );

  const sheetBuffer = await sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 15, g: 17, b: 22 },
    },
  })
    .composite(composites)
    .jpeg({ quality: 84 })
    .toBuffer();

  return sheetBuffer;
}

function hardTierSignature(candidate) {
  const t = candidate.tiers;
  return `${t.safetyTier}:${t.provenanceTier}:${t.comboTier}`;
}

export function selectEligibleRerankPool(rankedCandidates, poolCap = RERANK_POOL_SIZE) {
  if (rankedCandidates.length < 4) return [];
  const leadHardSig = hardTierSignature(rankedCandidates[0]);
  const pool = [];
  for (const candidate of rankedCandidates) {
    if (hardTierSignature(candidate) !== leadHardSig) break;
    pool.push(candidate);
    if (pool.length >= poolCap) break;
  }
  return pool.length >= 4 ? pool : [];
}

export function applyValidatedRerankSelection(rankedCandidates, poolLength, orderedIndices, showcaseCap = SHOWCASE_CAP) {
  const pool = rankedCandidates.slice(0, poolLength);
  const tail = rankedCandidates.slice(poolLength);

  const seen = new Set();
  const picked = [];
  for (const oneBased of orderedIndices) {
    if (!Number.isInteger(oneBased) || oneBased < 1 || oneBased > pool.length) continue;
    const idx = oneBased - 1;
    if (seen.has(idx)) continue;
    seen.add(idx);
    picked.push(pool[idx]);
    if (picked.length >= showcaseCap) break;
  }

  if (picked.length === 0) {
    return { applied: false, candidates: rankedCandidates, reason: "no-valid-indices" };
  }

  const remainingPool = pool.filter((_, idx) => !seen.has(idx));
  const merged = [...picked, ...remainingPool, ...tail];
  if (!validateHardTierMonotonicity(merged)) {
    return { applied: false, candidates: rankedCandidates, reason: "hard-tier-violation" };
  }
  return { applied: true, candidates: merged, reason: "ok" };
}

export async function rerankPlaylistTopShowcase({
  playlist,
  rankedCandidates,
  apiKey,
  mediaBaseUrl,
  model,
  poolCap = RERANK_POOL_SIZE,
  showcaseCap = SHOWCASE_CAP,
}) {
  const pool = selectEligibleRerankPool(rankedCandidates, poolCap);
  if (pool.length < 4) {
    return {
      applied: false,
      candidates: rankedCandidates,
      editorialNote: null,
      usage: null,
      reason: "pool-too-small",
    };
  }

  const sheetBuffer = await buildContactSheetJpeg(pool, mediaBaseUrl);
  const cevNative = isCevNativePlaylist(playlist);

  const manifestLines = pool.map((c, idx) => {
    const s = c.scoreRecord?.scores;
    const num = String(idx + 1).padStart(2, "0");
    const scoresText = s
      ? `Q=${c.compositeQuality} (taste=${s.taste_and_class}, craft=${s.craft_and_clarity}, real=${s.phenomenological_realism}, hook=${s.showcase_hook})`
      : `Q=${c.compositeQuality}`;
    return `[${num}] ${c.mediaKindLabel.toUpperCase()} | ${c.viewingMode} | ${scoresText} | "${c.row.title}" by ${c.row.artist || "Unknown"} — ${s?.one_line_rationale || ""}`;
  });

  const promptText = [
    `Playlist: ${playlist.title} (${playlist.kind}: ${playlist.slug})`,
    `Viewing mode policy: ${cevNative ? "Closed-eye / visionary native — closed-eye and open-eye are equally welcome." : "Open-eye preferred — prioritize classy open-eye videos first, then best open-eye GIFs/stills, before closed-eye works."}`,
    `Select and order the best Top ${Math.min(showcaseCap, pool.length)} works from the ${pool.length} candidates shown in the numbered contact sheet below:`,
    "",
    ...manifestLines,
  ].join("\n");

  const response = await callOpenRouterChat({
    apiKey,
    appTitle: "Dose.wiki Replication Playlist Curator (Stage 3 Rerank)",
    model,
    systemPrompt: RERANK_SYSTEM_PROMPT,
    userMessage: [
      { type: "text", text: promptText },
      {
        type: "image_url",
        imageUrl: {
          url: `data:image/jpeg;base64,${sheetBuffer.toString("base64")}`,
          detail: "high",
        },
      },
    ],
    temperature: 0.15,
    maxTokens: 1024,
    excludeReasoning: true,
    reasoningEffort: "low",
    responseFormat: {
      type: "json_schema",
      jsonSchema: {
        name: "playlist_showcase_rerank",
        strict: true,
        schema: RERANK_JSON_SCHEMA,
      },
    },
  });

  const parsed = RerankResponseSchema.parse(extractJsonFromText(response.content));
  const outcome = applyValidatedRerankSelection(
    rankedCandidates,
    pool.length,
    parsed.ordered_indices,
    showcaseCap,
  );

  return {
    applied: outcome.applied,
    candidates: outcome.candidates,
    editorialNote: parsed.editorial_note,
    usage: response.usage,
    reason: outcome.reason,
    sheetBuffer,
  };
}
