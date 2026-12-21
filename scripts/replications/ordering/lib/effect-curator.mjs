import crypto from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { z } from "zod";
import { callOpenRouterChat } from "../../../lib/openrouter-sdk.mjs";
import { fetchThumbnailBuffer, resolvePreviewVideoUrl } from "./media.mjs";
import { validateHardTierMonotonicity } from "./ranking.mjs";
import { extractJsonFromText } from "./scoring.mjs";

const execFileAsync = promisify(execFile);

export const EFFECT_CURATOR_VERSION = "effect-filmstrip-v2.3";
export const EFFECT_CURATOR_POOL_CAP = 32;
export const EFFECT_CURATOR_SHEET_ROWS = 8;
export const EFFECT_CURATOR_FRAME_COUNT = 4;
const MAX_PER_ARTIST_IN_POOL = 4;
const MAX_PER_ARTIST_IN_TOP12 = 3;
const MIN_QUOTA_QUALITY = 55;
const MIN_MIDDLE_QUALITY = 58;

const FRAME_W = 220;
const FRAME_H = 135;
const FRAME_GAP = 4;
const STRIP_W = EFFECT_CURATOR_FRAME_COUNT * FRAME_W + (EFFECT_CURATOR_FRAME_COUNT - 1) * FRAME_GAP; // 892
const LABEL_COL_W = 76;
const ROW_PAD = 6;
const SHEET_PAD = 10;
const SHEET_W = SHEET_PAD * 2 + LABEL_COL_W + STRIP_W; // 988
const ROW_STRIDE = FRAME_H + ROW_PAD;

const EffectCuratorResponseSchema = z.object({
  ranked_indices: z.array(z.number().int().min(1)).min(1),
  downranked_indices: z.array(z.number().int().min(1)).default([]),
  editorial_note: z.string().min(1).max(2000),
});

const EFFECT_CURATOR_JSON_SCHEMA = {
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

export const EFFECT_CURATOR_SYSTEM_PROMPT = `You are the Visual Curator for dose.wiki, an encyclopedic reference on psychoactive substances and subjective effects.

You are curating the replication gallery for a single subjective effect. You will receive the effect's name and its short Subjective Effect Index description, followed by numbered candidate replications rendered as 4-frame filmstrips (for videos and animated GIFs, sampled evenly across the clip from start to finish) or single panels (for still images), along with brief metadata.

Approach this curation from a clear, grounded editorial state of mind:
- Authentic lived experience first: A reader visiting this effect's page wants to immediately understand what this subjective effect genuinely looks and feels like in real life. Lead with the most faithful, classy, refined, and unmistakable depictions of THIS specific effect.
- Balance relevance with museum-grade craft: Real psychoactive experiences naturally blend multiple effects at once (for instance, drifting often co-occurs with geometry or colour shifting). Prefer works where THIS effect is clearly visible and central, and avoid placing blurry, amateur, or crude pieces at #1 just because their title matches the effect name.
- Downrank non-experiential or clearly off-topic works: Reserve downranked_indices for works you clearly would not experience in real life — multi-panel comparison grids, before/after split diagrams, collages, anime or cartoon clips, video-game footage, meme edits, generic "cool trippy GIFs", festival VJ / kaleidoscope screensavers, or purely decorative psychedelic art that looks flashy rather than phenomenologically real — as well as works that clearly have nothing to do with this effect.
- Let the effect's nature guide the format: Do not force one rigid template onto every effect. Read the Subjective Effect Index description and judge naturally:
  - When an effect is inherently internal or closed-eye (such as autonomous entities, internal hallucinations, visionary sceneries, or deep disconnection), let the strongest internal/closed-eye works lead rather than forcing open-eye clips.
  - When an effect happens in the external visual field (such as drifting, tracers, colour enhancement, environmental patterning, or shadow people), favor convincing open-eye works.
  - Do not reflexively prioritize videos over still images: motion is a nice bonus when movement is central to the effect (like drifting, tracers, or optical sliding), but extraordinary, museum-grade still images should freely lead and sit near the top — especially for hallucinatory, hyperspace, breakthrough, and closed-eye visionary effects where iconic artwork often captures the experience better than a short clip.
  - Respect the authentic tone of darker or unsettling effects while keeping ordinary effects classy and dignified.
- Cohesive showcase: Slot #1 should be an iconic, instantly legible flagship work for this effect. Create natural artist and visual variety across the opening dozen so the gallery feels thoughtfully curated rather than repetitive, and prefer focused single-substance replications over cluttered multi-drug blends.

Return ONLY strict JSON matching the schema:
- ranked_indices: ordered 1-based indices of the genuine, on-topic replications from best (#1 flagship) onward (include up to 24 strong picks — aim for at least 12 strong picks whenever the pool has enough genuine works).
- downranked_indices: 1-based indices of candidates in the pool that are NOT realistic lived-experience replications (anime, cartoons, generic trippy GIFs/VJ loops, stylized fan art, memes) OR clearly have nothing to do with this specific effect. Never place the same index in both lists.
- editorial_note: a concise note explaining your top picks for this effect and what you downranked (if anything).`;

function hardTierSignature(candidate) {
  const t = candidate.tiers;
  return `${t.safetyTier}:${t.provenanceTier}:${t.comboTier}`;
}

function qualityVideoScore(candidate) {
  const videoBonus = candidate.mediaKindLabel === "video" ? 0.5 : candidate.mediaKindLabel === "gif" ? 0.25 : 0;
  return candidate.compositeQuality + videoBonus;
}

/**
 * Builds a diverse, high-quality candidate pool from the leading hard tier so the
 * effect curator sees primary-tagged works, open-eye works, AND closed-eye/mixed
 * works without premature Stage-2 OEV/CEV lockout.
 */
export function selectEffectCuratorPool(
  rankedCandidates,
  playlist,
  poolCap = EFFECT_CURATOR_POOL_CAP,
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

  // 1. Top primary-tagged exemplars for this exact effect (quality-gated)
  const primary = byPureQuality.filter(
    (c) => c.row.effect_slug === playlist.slug && c.compositeQuality >= MIN_QUOTA_QUALITY,
  );
  addUpTo(primary, Math.min(8, Math.ceil(poolCap * 0.25)));

  // 2. Top open-eye candidates (quality-gated)
  const oev = byPureQuality.filter(
    (c) => c.viewingMode === "open-eye" && c.compositeQuality >= MIN_QUOTA_QUALITY,
  );
  addUpTo(oev, Math.min(7, Math.ceil(poolCap * 0.22)));

  // 3. Top closed-eye / mixed candidates (quality-gated)
  const cevOrMixed = byPureQuality.filter(
    (c) =>
      (c.viewingMode === "closed-eye" || c.viewingMode === "mixed") &&
      c.compositeQuality >= MIN_QUOTA_QUALITY,
  );
  addUpTo(cevOrMixed, Math.min(7, Math.ceil(poolCap * 0.22)));

  // 4. Top museum-grade still images so iconic visionary/hyperspace artwork always reaches the curator
  const stills = byPureQuality.filter(
    (c) => c.mediaKindLabel === "image" && c.compositeQuality >= MIN_QUOTA_QUALITY,
  );
  addUpTo(stills, Math.min(7, Math.ceil(poolCap * 0.22)));

  // 5. Fill remaining slots from Stage 2 leading order (guarantees current front-runners are inspected)
  addUpTo(eligible, poolCap);

  // 6. Fallback fill by pure quality (uncapped if artist variety exhausted)
  addUpTo(byPureQuality, poolCap, { enforceArtistCap: false });

  return { eligibleCount: eligible.length, pool: picked };
}

/**
 * Gently spaces repeated artists inside Gemini's promoted picks while keeping
 * slot #1 locked as Gemini's flagship choice and never introducing unpromoted items.
 */
export function spacePromotedArtists(promoted, { showcaseCap = 12, maxPerArtist = MAX_PER_ARTIST_IN_TOP12 } = {}) {
  if (promoted.length <= 2) return [...promoted];
  const remaining = [...promoted];
  const spaced = [];
  const counts = new Map();

  // Always honor Gemini's #1 flagship pick
  const first = remaining.shift();
  spaced.push(first);
  if (first.artistKey) counts.set(first.artistKey, 1);
  let prevArtist = first.artistKey;

  const limit = Math.min(showcaseCap, promoted.length);
  while (spaced.length < limit && remaining.length > 0) {
    // Prefer a fresh artist (non-adjacent and under cap), then non-adjacent, then under cap, else head
    let pickIdx = remaining.findIndex((c) => {
      if (!c.artistKey) return true;
      return c.artistKey !== prevArtist && (counts.get(c.artistKey) ?? 0) < maxPerArtist;
    });
    if (pickIdx === -1) {
      pickIdx = remaining.findIndex((c) => !c.artistKey || c.artistKey !== prevArtist);
    }
    if (pickIdx === -1) {
      pickIdx = remaining.findIndex((c) => !c.artistKey || (counts.get(c.artistKey) ?? 0) < maxPerArtist);
    }
    if (pickIdx === -1) pickIdx = 0;

    const [picked] = remaining.splice(pickIdx, 1);
    spaced.push(picked);
    prevArtist = picked.artistKey;
    if (picked.artistKey) {
      counts.set(picked.artistKey, (counts.get(picked.artistKey) ?? 0) + 1);
    }
  }

  return [...spaced, ...remaining];
}

/**
 * Merges Gemini's curated `ranked_indices` and `downranked_indices` back into the
 * full playlist while strictly preserving hard-tier monotonicity and 100% member
 * bijection. Downranked works are pushed to the back of the leading hard tier.
 */
export function applyEffectCuratorSelection(
  rankedCandidates,
  eligibleCount,
  pool,
  rankedIndices,
  downrankedIndices = [],
) {
  if (eligibleCount <= 0 || pool.length === 0) {
    return { applied: false, candidates: rankedCandidates, downrankedSlugs: [], reason: "empty-pool" };
  }

  const eligible = rankedCandidates.slice(0, eligibleCount);
  const rest = rankedCandidates.slice(eligibleCount);

  const promoted = [];
  const promotedSlugs = new Set();
  for (const oneBased of rankedIndices) {
    if (!Number.isInteger(oneBased) || oneBased < 1 || oneBased > pool.length) continue;
    const candidate = pool[oneBased - 1];
    if (promotedSlugs.has(candidate.slug)) continue;
    promotedSlugs.add(candidate.slug);
    promoted.push(candidate);
  }

  if (promoted.length === 0) {
    return {
      applied: false,
      candidates: rankedCandidates,
      downrankedSlugs: [],
      reason: "no-valid-indices",
    };
  }

  const downranked = [];
  const downrankedSlugs = new Set();
  for (const oneBased of downrankedIndices) {
    if (!Number.isInteger(oneBased) || oneBased < 1 || oneBased > pool.length) continue;
    const candidate = pool[oneBased - 1];
    if (promotedSlugs.has(candidate.slug) || downrankedSlugs.has(candidate.slug)) continue;
    downrankedSlugs.add(candidate.slug);
    downranked.push(candidate);
  }

  const spacedPromoted = spacePromotedArtists(promoted);
  const middleEligible = eligible.filter(
    (c) => !promotedSlugs.has(c.slug) && !downrankedSlugs.has(c.slug),
  );
  // Keep strong uninspected works ahead of downranked items, but NEVER let
  // low-craft/slop uninspected works (< MIN_MIDDLE_QUALITY) jump ahead of high-craft works.
  const strongMiddle = middleEligible.filter((c) => c.compositeQuality >= MIN_MIDDLE_QUALITY);
  const weakMiddle = middleEligible.filter((c) => c.compositeQuality < MIN_MIDDLE_QUALITY);

  const merged = [...spacedPromoted, ...strongMiddle, ...downranked, ...weakMiddle, ...rest];
  if (merged.length !== rankedCandidates.length) {
    return {
      applied: false,
      candidates: rankedCandidates,
      downrankedSlugs: [],
      reason: "length-mismatch",
    };
  }
  if (!validateHardTierMonotonicity(merged)) {
    return {
      applied: false,
      candidates: rankedCandidates,
      downrankedSlugs: [],
      reason: "hard-tier-violation",
    };
  }

  return {
    applied: true,
    candidates: merged,
    downrankedSlugs: [...downrankedSlugs],
    reason: "ok",
  };
}

async function fetchBinary(url, timeoutMs = 20_000) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const buf = Buffer.from(await response.arrayBuffer());
      if (buf.length > 0) return buf;
    } catch {
      if (attempt === 0) await new Promise((r) => setTimeout(r, 400));
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

async function probeDurationSeconds(videoPath) {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        videoPath,
      ],
      { timeout: 10_000 },
    );
    const parsed = Number.parseFloat(stdout.trim());
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

async function extractVideoFilmstripBuffer(videoBuffer, frameCount = EFFECT_CURATOR_FRAME_COUNT) {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "dw-filmstrip-"));
  const videoPath = path.join(workDir, "clip.mp4");
  try {
    fs.writeFileSync(videoPath, videoBuffer);
    const duration = await probeDurationSeconds(videoPath);
    const vfScale = `scale=${FRAME_W}:${FRAME_H}:force_original_aspect_ratio=increase,crop=${FRAME_W}:${FRAME_H}`;
    const framePaths = [];

    if (duration && duration >= 0.6) {
      // Sample evenly at 12.5%, 37.5%, 62.5%, 87.5% using fps=N/duration
      const fpsExpr = `${frameCount}/${duration.toFixed(3)}`;
      await execFileAsync(
        "ffmpeg",
        [
          "-v",
          "error",
          "-i",
          videoPath,
          "-vf",
          `fps=${fpsExpr},${vfScale}`,
          "-frames:v",
          String(frameCount),
          "-q:v",
          "4",
          path.join(workDir, "frame-%d.jpg"),
        ],
        { timeout: 20_000 },
      );
      for (let i = 1; i <= frameCount; i += 1) {
        const p = path.join(workDir, `frame-${i}.jpg`);
        if (fs.existsSync(p)) framePaths.push(p);
      }
    }

    if (framePaths.length === 0) {
      // Fallback: grab first N frames directly
      await execFileAsync(
        "ffmpeg",
        [
          "-v",
          "error",
          "-i",
          videoPath,
          "-vf",
          vfScale,
          "-frames:v",
          String(frameCount),
          "-q:v",
          "4",
          path.join(workDir, "fb-%d.jpg"),
        ],
        { timeout: 20_000 },
      );
      for (let i = 1; i <= frameCount; i += 1) {
        const p = path.join(workDir, `fb-${i}.jpg`);
        if (fs.existsSync(p)) framePaths.push(p);
      }
    }

    if (framePaths.length === 0) return null;

    const composites = [];
    for (let slot = 0; slot < frameCount; slot += 1) {
      const srcPath = framePaths[Math.min(slot, framePaths.length - 1)];
      const tileBuf = fs.readFileSync(srcPath);
      composites.push({
        input: tileBuf,
        left: slot * (FRAME_W + FRAME_GAP),
        top: 0,
      });
    }

    return await sharp({
      create: {
        width: STRIP_W,
        height: FRAME_H,
        channels: 3,
        background: { r: 16, g: 18, b: 24 },
      },
    })
      .composite(composites)
      .jpeg({ quality: 82 })
      .toBuffer();
  } catch {
    return null;
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

async function buildStillPanelBuffer(imageBuffer) {
  const stillW = FRAME_W * 2 + FRAME_GAP; // 444px crisp wide panel
  const resized = await sharp(imageBuffer)
    .resize(stillW, FRAME_H, { fit: "contain", background: { r: 20, g: 22, b: 28, alpha: 1 } })
    .jpeg({ quality: 84 })
    .toBuffer();

  const labelSvg = Buffer.from(
    `<svg width="${STRIP_W}" height="${FRAME_H}" xmlns="http://www.w3.org/2000/svg">
      <rect x="${stillW + 14}" y="${Math.floor(FRAME_H / 2) - 14}" width="110" height="26" rx="4" fill="rgba(255,255,255,0.06)"/>
      <text x="${stillW + 69}" y="${Math.floor(FRAME_H / 2) + 3}" font-family="sans-serif" font-size="11" font-weight="bold" fill="#94a3b8" text-anchor="middle">STILL IMAGE</text>
    </svg>`,
  );

  return await sharp({
    create: {
      width: STRIP_W,
      height: FRAME_H,
      channels: 3,
      background: { r: 16, g: 18, b: 24 },
    },
  })
    .composite([
      { input: resized, left: 0, top: 0 },
      { input: labelSvg, left: 0, top: 0 },
    ])
    .jpeg({ quality: 82 })
    .toBuffer();
}

async function buildPlaceholderStripBuffer() {
  return await sharp({
    create: {
      width: STRIP_W,
      height: FRAME_H,
      channels: 3,
      background: { r: 28, g: 30, b: 36 },
    },
  })
    .jpeg({ quality: 75 })
    .toBuffer();
}

function filmstripCacheKey(row) {
  const raw = `${row.source_sha256 || row.r2_key || row.slug}:${row.preview_r2_key || row.motion_r2_key || row.thumbnail_r2_key || row.r2_key}:v2`;
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 24);
}

async function getOrBuildCandidateStripBuffer(candidate, mediaBaseUrl, filmstripCacheDir) {
  const key = filmstripCacheKey(candidate.row);
  const cacheFile = filmstripCacheDir ? path.join(filmstripCacheDir, `${key}.jpg`) : null;
  if (cacheFile && fs.existsSync(cacheFile)) {
    try {
      const cached = fs.readFileSync(cacheFile);
      if (cached.length > 0) return cached;
    } catch {
    }
  }

  let stripBuffer = null;
  const previewVideoUrl = resolvePreviewVideoUrl(candidate.row, mediaBaseUrl);
  if (previewVideoUrl) {
    const videoBuf = await fetchBinary(previewVideoUrl, 20_000);
    if (videoBuf) {
      stripBuffer = await extractVideoFilmstripBuffer(videoBuf, EFFECT_CURATOR_FRAME_COUNT);
    }
  }

  if (!stripBuffer) {
    const thumbBuf = await fetchThumbnailBuffer(candidate.row, mediaBaseUrl, 640);
    if (thumbBuf) {
      stripBuffer = await buildStillPanelBuffer(thumbBuf);
    }
  }

  if (!stripBuffer) {
    stripBuffer = await buildPlaceholderStripBuffer();
  }

  if (cacheFile) {
    try {
      fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
      const tmp = `${cacheFile}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`;
      fs.writeFileSync(tmp, stripBuffer);
      fs.renameSync(tmp, cacheFile);
    } catch {
    }
  }

  return stripBuffer;
}

async function mapWithConcurrency(items, concurrency, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await fn(items[idx], idx);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, Math.max(1, items.length)) }, () => worker()),
  );
  return results;
}

export async function buildFilmstripSheets(pool, mediaBaseUrl, filmstripCacheDir) {
  const strips = await mapWithConcurrency(pool, 6, (candidate) =>
    getOrBuildCandidateStripBuffer(candidate, mediaBaseUrl, filmstripCacheDir),
  );

  const sheets = [];
  for (let start = 0; start < pool.length; start += EFFECT_CURATOR_SHEET_ROWS) {
    const slice = pool.slice(start, start + EFFECT_CURATOR_SHEET_ROWS);
    const sliceStrips = strips.slice(start, start + EFFECT_CURATOR_SHEET_ROWS);
    const sheetH = SHEET_PAD * 2 + slice.length * ROW_STRIDE - ROW_PAD;

    const composites = [];
    for (let rowIdx = 0; rowIdx < slice.length; rowIdx += 1) {
      const candidate = slice[rowIdx];
      const globalNum = String(start + rowIdx + 1).padStart(2, "0");
      const top = SHEET_PAD + rowIdx * ROW_STRIDE;

      const mediaTag = candidate.mediaKindLabel.toUpperCase();
      const modeTag =
        candidate.viewingMode === "open-eye"
          ? "OEV"
          : candidate.viewingMode === "closed-eye"
            ? "CEV"
            : candidate.viewingMode === "mixed"
              ? "MIX"
              : "?";

      const labelSvg = Buffer.from(
        `<svg width="${LABEL_COL_W - 6}" height="${FRAME_H}" xmlns="http://www.w3.org/2000/svg">
          <rect x="0" y="0" width="${LABEL_COL_W - 6}" height="${FRAME_H}" rx="6" fill="#181c26"/>
          <text x="${Math.floor((LABEL_COL_W - 6) / 2)}" y="54" font-family="sans-serif" font-size="22" font-weight="bold" fill="#f8fafc" text-anchor="middle">${globalNum}</text>
          <text x="${Math.floor((LABEL_COL_W - 6) / 2)}" y="80" font-family="sans-serif" font-size="11" font-weight="bold" fill="#94a3b8" text-anchor="middle">${mediaTag}</text>
          <text x="${Math.floor((LABEL_COL_W - 6) / 2)}" y="98" font-family="sans-serif" font-size="11" font-weight="bold" fill="#60a5fa" text-anchor="middle">${modeTag}</text>
        </svg>`,
      );

      composites.push({ input: labelSvg, left: SHEET_PAD, top });
      composites.push({
        input: sliceStrips[rowIdx],
        left: SHEET_PAD + LABEL_COL_W,
        top,
      });
    }

    const sheetBuffer = await sharp({
      create: {
        width: SHEET_W,
        height: sheetH,
        channels: 3,
        background: { r: 11, g: 13, b: 18 },
      },
    })
      .composite(composites)
      .jpeg({ quality: 84 })
      .toBuffer();

    sheets.push(sheetBuffer);
  }

  return sheets;
}

export async function curateEffectPlaylistWithFilmstrips({
  playlist,
  rankedCandidates,
  apiKey,
  mediaBaseUrl,
  model,
  filmstripCacheDir = null,
  poolCap = EFFECT_CURATOR_POOL_CAP,
}) {
  const { eligibleCount, pool } = selectEffectCuratorPool(rankedCandidates, playlist, poolCap);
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
    const tagRole = c.row.effect_slug === playlist.slug ? "primary-tag" : "secondary-tag";
    const scoresText = s
      ? `Q=${c.compositeQuality} (taste=${s.taste_and_class}, craft=${s.craft_and_clarity}, real=${s.phenomenological_realism})`
      : `Q=${c.compositeQuality}`;
    return `[${num}] ${c.mediaKindLabel.toUpperCase()} | ${c.viewingMode} | ${tagRole} | ${scoresText} | "${c.row.title}" by ${c.row.artist || "Unknown"} — ${s?.one_line_rationale || ""}`;
  });

  const summaryText =
    typeof playlist.summary === "string" && playlist.summary.trim()
      ? playlist.summary.trim()
      : `${playlist.title} (subjective effect).`;

  const isAuditoryEffect = playlist.slug.startsWith("auditory-");
  const extraContext = isAuditoryEffect
    ? [
        "Note: This is an auditory subjective effect — video replications in this gallery include audio tracks that cannot be heard in silent filmstrips. Prioritize polished, authentic video replications (especially those noting audio/sound design or realistic perceptual scenes) rather than downranking videos simply because sound isn't visible in frames.",
      ]
    : [];

  const promptText = [
    `Subjective Effect: ${playlist.title} (${playlist.slug})`,
    `Subjective Effect Index Short Description: ${summaryText}`,
    ...extraContext,
    "",
    `Below are ${pool.length} candidate replications across ${sheetBuffers.length} filmstrip sheet(s). Each video/GIF row shows 4 evenly spaced frames from start to finish; still images show a single panel.`,
    `Rank the genuine, classy, lived-experience exemplars of "${playlist.title}" in ranked_indices, and put any non-experiential works (anime, cartoons, generic trippy GIFs/VJ loops, stylized fan art, memes) or off-topic works in downranked_indices:`,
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
        appTitle: "Dose.wiki Subjective Effect Curator (Filmstrip v2)",
        model,
        systemPrompt: EFFECT_CURATOR_SYSTEM_PROMPT,
        userMessage,
        temperature: 0.15,
        maxTokens: 1500,
        excludeReasoning: true,
        reasoningEffort: "low",
        responseFormat: {
          type: "json_schema",
          jsonSchema: {
            name: "effect_playlist_filmstrip_curation",
            strict: true,
            schema: EFFECT_CURATOR_JSON_SCHEMA,
          },
        },
      });

      const parsed = EffectCuratorResponseSchema.parse(extractJsonFromText(response.content));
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

  throw lastError ?? new Error("Effect filmstrip curation failed");
}
