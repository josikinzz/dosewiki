import { z } from "zod";
import { callOpenRouterChat } from "../../../lib/openrouter-sdk.mjs";
import { RUBRIC_VERSION } from "./config.mjs";
import { fetchScoringMediaPart } from "./media.mjs";

export const AESTHETIC_FAMILIES = [
  "photoreal-oev",
  "cinematic-oev",
  "sacred-geometry",
  "visionary-art",
  "abstract-cev",
  "surreal-illustration",
  "dark-horror",
  "meme-or-low-effort",
  "other",
];

export const ScorePayloadSchema = z.object({
  craft_and_clarity: z.number().int().min(1).max(5),
  taste_and_class: z.number().int().min(1).max(5),
  phenomenological_realism: z.number().int().min(1).max(5),
  showcase_hook: z.number().int().min(1).max(5),
  observed_viewing_mode: z.enum(["open-eye", "closed-eye", "mixed", "uncertain"]),
  detected_combo: z.boolean(),
  detected_substances: z.array(z.string().max(60)).max(8),
  is_meme_or_joke: z.boolean(),
  is_heavy_watermark_or_text_overlay: z.boolean(),
  is_unsettling_or_horror: z.boolean(),
  is_low_effort_ai_slop: z.boolean(),
  is_not_a_replication: z.boolean(),
  aesthetic_family: z.enum(AESTHETIC_FAMILIES),
  one_line_rationale: z.string().min(1).max(400),
});

const SCORE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "craft_and_clarity",
    "taste_and_class",
    "phenomenological_realism",
    "showcase_hook",
    "observed_viewing_mode",
    "detected_combo",
    "detected_substances",
    "is_meme_or_joke",
    "is_heavy_watermark_or_text_overlay",
    "is_unsettling_or_horror",
    "is_low_effort_ai_slop",
    "is_not_a_replication",
    "aesthetic_family",
    "one_line_rationale",
  ],
  properties: {
    craft_and_clarity: { type: "integer", minimum: 1, maximum: 5 },
    taste_and_class: { type: "integer", minimum: 1, maximum: 5 },
    phenomenological_realism: { type: "integer", minimum: 1, maximum: 5 },
    showcase_hook: { type: "integer", minimum: 1, maximum: 5 },
    observed_viewing_mode: {
      type: "string",
      enum: ["open-eye", "closed-eye", "mixed", "uncertain"],
    },
    detected_combo: { type: "boolean" },
    detected_substances: {
      type: "array",
      items: { type: "string" },
      maxItems: 8,
    },
    is_meme_or_joke: { type: "boolean" },
    is_heavy_watermark_or_text_overlay: { type: "boolean" },
    is_unsettling_or_horror: { type: "boolean" },
    is_low_effort_ai_slop: { type: "boolean" },
    is_not_a_replication: { type: "boolean" },
    aesthetic_family: {
      type: "string",
      enum: AESTHETIC_FAMILIES,
    },
    one_line_rationale: { type: "string" },
  },
};

export const SCORING_SYSTEM_PROMPT = `You are the Lead Visual Curator for dose.wiki, an encyclopedic psychopharmacology and subjective-effects reference publication.
Your job is to objectively evaluate a single visual replication (video preview clip or image) so playlists lead with the finest, classiest, most realistic, museum-grade works.

Use the ENTIRE 1-5 scale honestly and strictly. Do NOT grade-inflate: a 5 must be genuinely extraordinary (~10-15% of works), 3 is average/decent, and 1-2 are weak or flawed.

RUBRIC (integers 1 to 5):
1. craft_and_clarity:
   - 5: Crisp, fluid, polished production; smooth motion (if video), clean compositing, high visual clarity.
   - 4: Strong craft with only minor imperfections.
   - 3: Competent/average; minor compression, stiffness, or amateur editing.
   - 2: Noticeably blurry, jerky, heavily compressed, sloppy masking, or crude filter-spam.
   - 1: Broken, severely pixelated, unreadable, or deeply amateur.

2. taste_and_class:
   - 5: Editorial, timeless, restrained, tasteful, atmospheric — worthy of the front page of an authoritative encyclopedia or museum monograph.
   - 4: Clean, dignified, visually appealing without tackiness.
   - 3: Neutral or mildly stylized; neither classy nor offensive.
   - 2: Tacky, gaudy, juvenile, cluttered, over-saturated "trippy poster" cliche, or distracting UI/memes.
   - 1: Crass, deep-fried, edgelord, meme/shitpost, or heavily watermarked/spammy.

3. phenomenological_realism:
   - 5: Remarkably faithful, believable depiction of genuine psychoactive perception (subtle organic drifting, realistic optical tracers, authentic geometry/disconnection, etc.).
   - 4: Convincing depiction clearly grounded in real subjective effects.
   - 3: Recognizable but somewhat exaggerated or stylized.
   - 2: Generic psychedelic wallpaper, cliché rainbow swirl, or tenuous link to real perception.
   - 1: Unrelated artwork, joke, or completely unconvincing.

4. showcase_hook:
   - 5: Instantly legible, arresting, and memorable in a carousel card; strong framing and immediate visual payoff.
   - 4: Very engaging and clear at a glance.
   - 3: Solid once watched/studied, moderate immediate appeal.
   - 2: Slow, dark/empty, visually confusing, or weak composition.
   - 1: Unappealing or unreadable as a showcase lead.

CLASSIFICATION FLAGS:
- observed_viewing_mode:
  - "open-eye": Depicts a real-world scene, room, nature, objects, or people perceived with open eyes (even if heavily distorted or overlaid with patterns).
  - "closed-eye": Depicts purely internal abstract geometry, tunnels, voids, entities, or visionary realms with no real-world external environment.
  - "mixed": Clearly transitions between open-eye and closed-eye or blends both equally.
  - "uncertain": Impossible to tell.
- detected_combo: true ONLY if the title OR visible text in the media indicates a multi-substance combination (e.g., "LSD + Weed", "DXM + DPH", "Candyflip", "Shrooms and Nitrous", "Ketamine + DMT"). Single substances with multiple aliases like "DPH (Benadryl)" or "Psilocybin Mushrooms" are NOT combos! General class labels like "Psychedelics" are NOT combos.
- detected_substances: list of distinct substances explicitly named in the title or on-screen text (empty array if none).
- is_meme_or_joke: true if it is a meme, reaction image, shitpost, TikTok joke, or comedic parody rather than a serious replication.
- is_heavy_watermark_or_text_overlay: true if large watermarks, TikTok/Reddit UI chrome, captions, or distracting text banners mar the artwork (tiny subtle artist signature in a corner = false).
- is_unsettling_or_horror: true if overtly frightening, grotesque, nightmarish, gore/body-horror, or jump-scare oriented (shadow people, spiders, demonic horror, etc.).
- is_low_effort_ai_slop: true if generic, garbled, obviously low-effort AI morphing/slop lacking authentic replication craft.
- is_not_a_replication: true if it is a diagram, chart, plain unedited photo/video with no visible effect, screenshot, or unrelated art.
- one_line_rationale: concise <= 18 words describing why it earned these scores.

Return ONLY valid JSON matching the schema.`;

export function scoreCacheKey(row, model, rubricVersion = RUBRIC_VERSION) {
  const fingerprint = row.source_sha256 || row.r2_key || row.slug;
  return `${fingerprint}::${model}::${rubricVersion}`;
}

export function extractJsonFromText(text) {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) throw new Error("Empty model response");
  try {
    return JSON.parse(trimmed);
  } catch {
  }
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    return JSON.parse(fenced[1].trim());
  }
  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  if (first !== -1 && last !== -1 && last > first) {
    return JSON.parse(trimmed.slice(first, last + 1));
  }
  throw new Error("Response did not contain parseable JSON");
}

function buildMetadataPrompt(row, mediaMeta) {
  const drugs = Array.isArray(row.title_drugs)
    ? row.title_drugs.map((d) => d.name || d.slug).filter(Boolean)
    : [];
  const effects = [
    row.effect_slug,
    ...(Array.isArray(row.effect_tags) ? row.effect_tags : []),
  ].filter(Boolean);

  return [
    `Evaluate this replication for dose.wiki playlist ordering.`,
    `Title: ${row.title || "(untitled)"}`,
    `Artist: ${row.artist || "Unknown"}`,
    `Media type: ${row.type}${row.format ? ` (${row.format})` : ""}${row.duration ? `, full duration ${Math.round(row.duration)}s` : ""}${row.width && row.height ? `, ${row.width}x${row.height}` : ""}`,
    `Attached asset: ${mediaMeta.mediaKind === "video" ? "short preview video clip" : "still image"}${mediaMeta.fallbackUsed ? " (thumbnail fallback)" : ""}`,
    `DB viewing_mode: ${row.viewing_mode || "unknown"}`,
    `Tagged effects: ${effects.length > 0 ? [...new Set(effects)].join(", ") : "none"}`,
    `Parsed title drugs: ${drugs.length > 0 ? drugs.join(", ") : "none"}`,
    `Return strict JSON only.`,
  ].join("\n");
}

async function callWithRetry(fn, { retryAttempts = 4, retryDelayMs = 2000, label = "" } = {}) {
  let lastError;
  for (let attempt = 0; attempt < retryAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const status = error?.status ?? error?.statusCode ?? null;
      const retryable =
        error?.retryable === true ||
        status === 429 ||
        (typeof status === "number" && status >= 500) ||
        /timeout|network|econnreset|fetch failed|empty model response|parseable json/i.test(
          String(error?.message || ""),
        );
      if (!retryable || attempt === retryAttempts - 1) {
        throw error;
      }
      const delay = retryDelayMs * Math.pow(2, attempt) + Math.floor(Math.random() * 400);
      if (label) {
        process.stderr.write(`  [retry ${attempt + 1}/${retryAttempts}] ${label}: ${error.message} (waiting ${delay}ms)\n`);
      }
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

export async function scoreReplication({
  row,
  apiKey,
  mediaBaseUrl,
  model,
  retryAttempts = 4,
  retryDelayMs = 2000,
}) {
  const startedAt = Date.now();
  let media = await fetchScoringMediaPart(row, mediaBaseUrl, { preferImageOnly: false });

  const invokeModel = async (currentMedia) => {
    const userMessage = [
      { type: "text", text: buildMetadataPrompt(row, currentMedia) },
      currentMedia.part,
    ];
    const response = await callOpenRouterChat({
      apiKey,
      appTitle: "Dose.wiki Replication Playlist Curator",
      model,
      systemPrompt: SCORING_SYSTEM_PROMPT,
      userMessage,
      temperature: 0.1,
      maxTokens: 1024,
      excludeReasoning: true,
      reasoningEffort: "minimal",
      responseFormat: {
        type: "json_schema",
        jsonSchema: {
          name: "replication_curation_score",
          strict: true,
          schema: SCORE_JSON_SCHEMA,
        },
      },
    });
    const raw = extractJsonFromText(response.content);
    const parsed = ScorePayloadSchema.parse(raw);
    return { parsed, usage: response.usage, finishReason: response.finishReason };
  };

  let result;
  try {
    result = await callWithRetry(() => invokeModel(media), {
      retryAttempts,
      retryDelayMs,
      label: row.slug,
    });
  } catch (error) {
    // If a video payload is rejected (400/413/422 or unsupported video encoding),
    // cleanly fall back to the thumbnail image so a single bad container never blocks a run.
    const status = error?.status ?? error?.statusCode ?? null;
    if (media.mediaKind === "video" && (status === 400 || status === 413 || status === 422 || /video|media|decode|unsupported/i.test(String(error?.message || "")))) {
      media = await fetchScoringMediaPart(row, mediaBaseUrl, { preferImageOnly: true });
      result = await callWithRetry(() => invokeModel(media), {
        retryAttempts: Math.max(2, retryAttempts - 1),
        retryDelayMs,
        label: `${row.slug} (thumb-fallback)`,
      });
    } else {
      throw error;
    }
  }

  return {
    cacheKey: scoreCacheKey(row, model, RUBRIC_VERSION),
    slug: row.slug,
    source_sha256: row.source_sha256 ?? null,
    r2_key: row.r2_key ?? null,
    model,
    rubricVersion: RUBRIC_VERSION,
    mediaKind: media.mediaKind,
    mediaAssetUrl: media.assetUrl,
    mediaByteLength: media.byteLength,
    fallbackUsed: media.fallbackUsed,
    scoredAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    usage: result.usage,
    scores: result.parsed,
  };
}
