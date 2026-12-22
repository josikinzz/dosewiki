#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createDataClient, resolvePostgresSource } from "../lib/data-client.ts";
import { getAllSubstanceDocuments } from "../lib/data-pagination.mjs";
import { loadEnvFiles } from "../lib/data-ops-run-context.mjs";
import { api } from "../../lib/postgres/runtime/api.ts";
import {
  includeDirectlyAssociatedRows,
  matchSubstanceGalleryReplications,
  mergeCuratedGallery,
  substanceGalleryTargetOf,
} from "../../src/data/substanceReplicationGallery.ts";
import {
  depictedEffects,
  isPublishableReplication,
  isVisualReplication,
} from "../../src/types/replications.ts";
import {
  DEFAULT_RERANK_MODEL,
  DEFAULT_SCORE_MODEL,
  RUBRIC_VERSION,
  SHOWCASE_CAP,
} from "./ordering/lib/config.mjs";
import { normalizeBaseUrl } from "./ordering/lib/media.mjs";
import {
  EFFECT_CURATOR_POOL_CAP,
  EFFECT_CURATOR_VERSION,
  curateEffectPlaylistWithFilmstrips,
  selectEffectCuratorPool,
} from "./ordering/lib/effect-curator.mjs";
import {
  SUBSTANCE_CURATOR_POOL_CAP,
  SUBSTANCE_CURATOR_VERSION,
  cleanSubstanceSummary,
  curateSubstancePlaylistWithFilmstrips,
  selectSubstanceCuratorPool,
} from "./ordering/lib/substance-curator.mjs";
import { rankPlaylistCandidates } from "./ordering/lib/ranking.mjs";
import { renderQaHtmlReport } from "./ordering/lib/report.mjs";
import { scoreCacheKey, scoreReplication } from "./ordering/lib/scoring.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const READ_CONCURRENCY = 12;

function parseCsvFlag(argv, prefix) {
  const raw = argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
  if (!raw) return null;
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function parseIntFlag(argv, prefix, fallback) {
  const raw = argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
  if (raw === undefined) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid integer flag ${prefix}${raw}`);
  }
  return parsed;
}

function parseStringFlag(argv, prefix, fallback = null) {
  const raw = argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
  return raw !== undefined && raw.trim() ? raw.trim() : fallback;
}

function parseArgs(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(`
Dose.wiki Replication Playlist Ordering Pipeline (Read-Only)

Scores visual replications via OpenRouter Gemini multimodal vision/video,
ranks every target substance & subjective-effect playlist deterministically,
optionally runs Stage 3 contact-sheet Top-12 editorial reranking, and writes
a reviewable plan.json + visual before/after qa-review.html.

Usage:
  DATA_BACKEND=postgres bun run replications:order:run -- \\
    --allow-remote \\
    --substances=2c-b,4-ho-met \\
    --effects=after-images,scenarios-and-plots

Options:
  --all                           Process every active substance & effect playlist
  --substances=slug1,slug2        Comma-separated substance slugs (or "all" / "none")
  --effects=slug1,slug2           Comma-separated effect slugs (or "all" / "none")
  --skip-class-only-substances    Skip drug galleries with zero specific_drug/curated works
  --preserve-human-curated        Skip overwriting playlists last edited by a human email
  --model=<id>                    Stage 1 scoring model (default: ${DEFAULT_SCORE_MODEL})
  --rerank-model=<id>             Stage 3 contact-sheet model (default: ${DEFAULT_RERANK_MODEL})
  --no-rerank                     Disable Stage 3 Top-12 contact-sheet reranking
  --concurrency=<n>               Parallel OpenRouter scoring calls (default: 6)
  --cache=<path>                  Shared JSONL score cache (default: runs/replication-ordering-cache/scores.jsonl)
  --filmstrip-cache=<dir>         Shared 4-frame filmstrip cache dir (default: runs/replication-ordering-cache/filmstrips)
  --out-dir=<path>                Output directory (default: runs/replication-ordering/<timestamp>)
  --allow-remote                  Required for non-loopback Postgres reads
  --target=<url>                  Optional explicit Postgres URL
`);
    process.exit(0);
  }

  const all = argv.includes("--all");
  const substances = parseCsvFlag(argv, "--substances=");
  const effects = parseCsvFlag(argv, "--effects=");

  if (!all && !substances && !effects) {
    throw new Error("Specify --all, --substances=..., and/or --effects=... (see --help).");
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return {
    all,
    substances,
    effects,
    skipClassOnlySubstances: argv.includes("--skip-class-only-substances"),
    preserveHumanCurated: argv.includes("--preserve-human-curated"),
    scoreModel: parseStringFlag(argv, "--model=", DEFAULT_SCORE_MODEL),
    rerankModel: argv.includes("--no-rerank")
      ? null
      : parseStringFlag(argv, "--rerank-model=", DEFAULT_RERANK_MODEL),
    concurrency: parseIntFlag(argv, "--concurrency=", 6),
    cachePath: path.resolve(
      ROOT,
      parseStringFlag(argv, "--cache=", "runs/replication-ordering-cache/scores.jsonl"),
    ),
    filmstripCacheDir: path.resolve(
      ROOT,
      parseStringFlag(argv, "--filmstrip-cache=", "runs/replication-ordering-cache/filmstrips"),
    ),
    outDir: path.resolve(
      ROOT,
      parseStringFlag(argv, "--out-dir=", `runs/replication-ordering/${stamp}`),
    ),
    runId: stamp,
  };
}

function loadSimpleKeyFile(filePath, env) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (env[key]) continue;
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
}

function loadScoreCache(cachePath) {
  const byKey = new Map();
  if (!fs.existsSync(cachePath)) return byKey;
  const lines = fs.readFileSync(cachePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed?.cacheKey && parsed?.scores) {
        byKey.set(parsed.cacheKey, parsed);
      }
    } catch {
    }
  }
  return byKey;
}

function appendScoreCache(cachePath, record) {
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  fs.appendFileSync(cachePath, `${JSON.stringify(record)}\n`);
}

function stableObject(value) {
  if (Array.isArray(value)) return value.map(stableObject);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => [key, stableObject(entry)]),
  );
}

function sha256Digest(value) {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(stableObject(value)))
    .digest("hex");
}

function writeJsonAtomic(filename, value) {
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const temp = `${filename}.tmp-${process.pid}`;
  fs.writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`);
  fs.renameSync(temp, filename);
}

async function readGalleries(client, substanceSlugs) {
  const result = new Map();
  let next = 0;
  async function worker() {
    while (next < substanceSlugs.length) {
      const slug = substanceSlugs[next];
      next += 1;
      const row = await client.query(api.substanceGalleries.getBySubstance, {
        substance_slug: slug,
      });
      if (row) result.set(slug, row);
    }
  }
  await Promise.all(Array.from({ length: READ_CONCURRENCY }, () => worker()));
  return result;
}

function isHumanEditedSubstanceGallery(gallery) {
  const by = gallery?.updated_by;
  if (!by || typeof by !== "string") return false;
  if (!gallery.carousel_order?.length) return false;
  if (by.endsWith("@dosewiki.internal")) return false;
  if (by.startsWith("resolve-replication-")) return false;
  return by.includes("@");
}

function summarizeTop12(orderedSlugs, candidateBySlug) {
  const top = orderedSlugs
    .slice(0, SHOWCASE_CAP)
    .map((slug) => candidateBySlug.get(slug))
    .filter(Boolean);
  const oevVideos = top.filter(
    (c) => c.mediaKindLabel === "video" && c.viewingMode === "open-eye",
  ).length;
  const avgQuality =
    top.length > 0
      ? Math.round(
          (top.reduce((sum, c) => sum + c.compositeQuality, 0) / top.length) * 10,
        ) / 10
      : 0;
  const uniqueArtists = new Set(top.map((c) => c.artistKey).filter(Boolean)).size;
  return { oevVideos, avgQuality, uniqueArtists };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const env = { ...process.env };
  loadEnvFiles({ rootDir: ROOT, env });
  loadSimpleKeyFile(path.join(ROOT, ".env.openrouter"), env);

  const apiKey = env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error(
      "OPENROUTER_API_KEY is required (set in environment or gitignored .env.openrouter).",
    );
  }
  const mediaBaseUrl = normalizeBaseUrl(env.REPLICATION_MEDIA_BASE_URL);
  if (!env.DATA_BACKEND) env.DATA_BACKEND = "postgres";

  const source = resolvePostgresSource({ argv: process.argv.slice(2), env });
  if (!source.url) {
    throw new Error("Postgres read URL not found. Set POSTGRES_POOLED_URL or --target.");
  }

  console.log(`\n=== Dose.wiki Replication Playlist Ordering Pipeline ===`);
  console.log(`Run ID:        ${options.runId}`);
  console.log(`Score model:   ${options.scoreModel} (rubric ${RUBRIC_VERSION})`);
  console.log(`Rerank model:  ${options.rerankModel || "disabled"}`);
  console.log(`Cache file:    ${path.relative(ROOT, options.cachePath)}`);
  console.log(`Output dir:    ${path.relative(ROOT, options.outDir)}`);

  const created = createDataClient({
    argv: process.argv.slice(2),
    env,
    target: source.url,
  });
  const client = created.client;

  console.log(`\n[Stage 0] Reading live snapshot from ${created.fingerprint}...`);
  const [allReplications, allEffects, allSubstances] = await Promise.all([
    client.query(api.replications.getAll, {}),
    client.query(api.subjectiveEffects.getAll, {}),
    getAllSubstanceDocuments(client, api.substanceIndex.getFullDocumentPage),
  ]);

  const visualReplications = allReplications.filter(
    (row) => isPublishableReplication(row) && isVisualReplication(row),
  );
  console.log(
    `Loaded ${allReplications.length} replications (${visualReplications.length} publishable visual), ${allEffects.length} effects, ${allSubstances.length} substances.`,
  );

  // Build target playlists
  const targetPlaylists = [];

  const wantSubstances =
    options.all || (options.substances && !options.substances.includes("none"));
  const substanceFilter =
    !options.all && options.substances && !options.substances.includes("all")
      ? new Set(options.substances)
      : null;

  if (wantSubstances) {
    const candidateSubstances = allSubstances.filter(
      (s) => !substanceFilter || substanceFilter.has(s.slug),
    );
    if (substanceFilter) {
      for (const requested of substanceFilter) {
        if (!candidateSubstances.some((s) => s.slug === requested)) {
          console.warn(`Warning: requested substance "${requested}" not found in substanceIndex.`);
        }
      }
    }
    const galleriesBySubstance = await readGalleries(
      client,
      candidateSubstances.map((s) => s.slug),
    );

    for (const substance of candidateSubstances) {
      const target = substanceGalleryTargetOf(substance);
      if (!target) continue;
      const gallery = galleriesBySubstance.get(target.slug) ?? null;
      if (gallery?.disabled) continue;

      const matched = matchSubstanceGalleryReplications(allReplications, target).matches;
      const merged = mergeCuratedGallery(
        includeDirectlyAssociatedRows(allReplications, matched, gallery),
        gallery,
      );
      if (merged.length <= 1) continue;

      const hasDirect = merged.some(
        (m) =>
          m.provenance.matchedVia === "specific_drug" ||
          m.provenance.matchedVia === "curated",
      );
      if (options.skipClassOnlySubstances && !hasDirect) continue;
      if (options.preserveHumanCurated && isHumanEditedSubstanceGallery(gallery)) {
        console.log(`  Skipping human-curated substance gallery: ${target.slug} (updated by ${gallery.updated_by})`);
        continue;
      }

      const currentOrder = merged.map((m) => m.row.slug);
      targetPlaylists.push({
        kind: "substance",
        slug: target.slug,
        title: substance.title || target.slug,
        summary: cleanSubstanceSummary(substance.summary),
        members: merged,
        currentOrder,
        storedOrder: gallery?.carousel_order ?? [],
        updatedBy: gallery?.updated_by ?? null,
        updatedAt: gallery?.updated_at ?? null,
      });
    }
  }

  const wantEffects =
    options.all || (options.effects && !options.effects.includes("none"));
  const effectFilter =
    !options.all && options.effects && !options.effects.includes("all")
      ? new Set(options.effects)
      : null;

  if (wantEffects) {
    const byEffect = new Map();
    for (const row of visualReplications) {
      for (const slug of depictedEffects(row)) {
        if (!byEffect.has(slug)) byEffect.set(slug, []);
        byEffect.get(slug).push({ row, provenance: null });
      }
    }

    for (const effect of allEffects) {
      if (effectFilter && !effectFilter.has(effect.slug)) continue;
      const members = byEffect.get(effect.slug) ?? [];
      if (members.length <= 1) continue;

      // Reconstruct current effective order (stored gallery_order followed by remaining members)
      const memberBySlug = new Map(members.map((m) => [m.row.slug, m]));
      const storedOrder = Array.isArray(effect.gallery_order) ? effect.gallery_order : [];
      const currentOrder = [];
      const seen = new Set();
      for (const slug of storedOrder) {
        if (memberBySlug.has(slug) && !seen.has(slug)) {
          seen.add(slug);
          currentOrder.push(slug);
        }
      }
      for (const m of members) {
        if (!seen.has(m.row.slug)) {
          seen.add(m.row.slug);
          currentOrder.push(m.row.slug);
        }
      }

      targetPlaylists.push({
        kind: "effect",
        slug: effect.slug,
        title: effect.name || effect.slug,
        summary: typeof effect.summary === "string" ? effect.summary.trim() : "",
        members,
        currentOrder,
        storedOrder,
        updatedBy: null,
        updatedAt: null,
      });
    }
  }

  targetPlaylists.sort((a, b) =>
    a.kind === b.kind ? a.slug.localeCompare(b.slug) : a.kind.localeCompare(b.kind),
  );

  if (targetPlaylists.length === 0) {
    throw new Error("No eligible playlists matched the provided filters.");
  }

  // Deduplicate unique replications across all selected playlists
  const uniqueRowsBySlug = new Map();
  for (const playlist of targetPlaylists) {
    for (const member of playlist.members) {
      if (!uniqueRowsBySlug.has(member.row.slug)) {
        uniqueRowsBySlug.set(member.row.slug, member.row);
      }
    }
  }
  const uniqueRows = [...uniqueRowsBySlug.values()].sort((a, b) =>
    a.slug.localeCompare(b.slug),
  );

  console.log(
    `Selected ${targetPlaylists.length} playlists covering ${uniqueRows.length} unique visual replications.`,
  );
  for (const playlist of targetPlaylists) {
    console.log(`  - [${playlist.kind}] ${playlist.slug}: ${playlist.members.length} works`);
  }

  // Stage 1: Score every unique work once (with JSONL checkpoint cache)
  console.log(`\n[Stage 1] Scoring ${uniqueRows.length} unique works with ${options.scoreModel}...`);
  const scoreCache = loadScoreCache(options.cachePath);
  const scoresBySlug = new Map();
  const toScore = [];

  for (const row of uniqueRows) {
    const key = scoreCacheKey(row, options.scoreModel, RUBRIC_VERSION);
    const cached = scoreCache.get(key);
    if (cached) {
      scoresBySlug.set(row.slug, cached);
    } else {
      toScore.push(row);
    }
  }

  const cacheHits = scoresBySlug.size;
  console.log(`Cache hits: ${cacheHits}/${uniqueRows.length}; calling OpenRouter for ${toScore.length} works (concurrency=${options.concurrency}).`);

  let completed = 0;
  let failed = 0;
  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;
  let totalCostUsd = 0;
  const failures = [];
  const stage1StartedAt = Date.now();

  let cursor = 0;
  async function scoreWorker() {
    while (cursor < toScore.length) {
      const idx = cursor;
      cursor += 1;
      const row = toScore[idx];
      try {
        const record = await scoreReplication({
          row,
          apiKey,
          mediaBaseUrl,
          model: options.scoreModel,
        });
        appendScoreCache(options.cachePath, record);
        scoreCache.set(record.cacheKey, record);
        scoresBySlug.set(row.slug, record);
        completed += 1;
        totalPromptTokens += record.usage?.promptTokens || 0;
        totalCompletionTokens += record.usage?.completionTokens || 0;
        if (typeof record.usage?.cost === "number") totalCostUsd += record.usage.cost;
      } catch (error) {
        failed += 1;
        const message = error instanceof Error ? error.message : String(error);
        failures.push({ slug: row.slug, title: row.title, error: message });
        process.stderr.write(`  [FAIL] ${row.slug}: ${message}\n`);
      }
      const done = completed + failed;
      if (done === toScore.length || done % 50 === 0 || done <= 5) {
        const elapsedSec = Math.max(0.1, (Date.now() - stage1StartedAt) / 1000);
        const rate = done / elapsedSec;
        const remainingMin = ((toScore.length - done) / Math.max(0.05, rate)) / 60;
        console.log(
          `  [Stage 1] ${done}/${toScore.length} (${completed} ok, ${failed} failed, $${totalCostUsd.toFixed(4)}, ${rate.toFixed(2)}/s, ETA ${remainingMin.toFixed(1)}m)`,
        );
      }
    }
  }

  if (toScore.length > 0) {
    await Promise.all(
      Array.from({ length: Math.min(options.concurrency, toScore.length) }, () => scoreWorker()),
    );
  }

  // Stage 2 + Stage 3: Deterministic tiered ranking + optional Top-12 visual contact-sheet rerank
  console.log(`\n[Stage 2${options.rerankModel ? " + Stage 3" : ""}] Ranking ${targetPlaylists.length} playlists...`);
  const rerankCachePath = path.join(options.outDir, "rerank-cache.jsonl");
  const rerankCache = new Map();
  if (fs.existsSync(rerankCachePath)) {
    for (const line of fs.readFileSync(rerankCachePath, "utf8").split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        const entry = JSON.parse(line);
        if (entry?.key && Array.isArray(entry?.orderedSlugs)) {
          rerankCache.set(entry.key, entry);
        }
      } catch {
      }
    }
  }

  const playlistPlans = new Array(targetPlaylists.length);
  const playlistDetails = new Array(targetPlaylists.length);
  let rerankCursor = 0;
  const rerankConcurrency = options.rerankModel ? Math.min(4, targetPlaylists.length) : 1;

  async function rankWorker() {
    while (rerankCursor < targetPlaylists.length) {
      const pIdx = rerankCursor;
      rerankCursor += 1;
      const playlist = targetPlaylists[pIdx];
      const stage2Candidates = rankPlaylistCandidates({
        members: playlist.members,
        scoresBySlug,
        playlist,
        applyDiversity: true,
      });

      let finalCandidates = stage2Candidates;
      let editorialNote = null;
      let downrankedSlugs = [];
      let rerankStatus = "skipped";

      if (options.rerankModel && stage2Candidates.length >= 4) {
        const isEffect = playlist.kind === "effect";
        const curatorVersion = isEffect ? EFFECT_CURATOR_VERSION : SUBSTANCE_CURATOR_VERSION;
        const poolSlugs = isEffect
          ? selectEffectCuratorPool(stage2Candidates, playlist, EFFECT_CURATOR_POOL_CAP).pool.map(
              (c) => c.slug,
            )
          : selectSubstanceCuratorPool(stage2Candidates, SUBSTANCE_CURATOR_POOL_CAP).pool.map(
              (c) => c.slug,
            );
        const poolDigest = sha256Digest({
          version: curatorVersion,
          summary: playlist.summary || "",
          pool: poolSlugs,
        });
        const rerankKey = `${playlist.kind}:${playlist.slug}:${options.rerankModel}:${curatorVersion}:${poolDigest}`;
        const cachedRerank = rerankCache.get(rerankKey);

        if (cachedRerank) {
          const bySlug = new Map(stage2Candidates.map((c) => [c.slug, c]));
          const reordered = cachedRerank.orderedSlugs
            .map((slug) => bySlug.get(slug))
            .filter(Boolean);
          if (reordered.length === stage2Candidates.length) {
            finalCandidates = reordered;
            editorialNote = cachedRerank.editorialNote ?? null;
            downrankedSlugs = Array.isArray(cachedRerank.downrankedSlugs)
              ? cachedRerank.downrankedSlugs
              : [];
            rerankStatus = "cached";
          }
        }

        if (rerankStatus === "skipped") {
          try {
            const curated = isEffect
              ? await curateEffectPlaylistWithFilmstrips({
                  playlist,
                  rankedCandidates: stage2Candidates,
                  apiKey,
                  mediaBaseUrl,
                  model: options.rerankModel,
                  filmstripCacheDir: options.filmstripCacheDir,
                  poolCap: EFFECT_CURATOR_POOL_CAP,
                })
              : await curateSubstancePlaylistWithFilmstrips({
                  playlist,
                  rankedCandidates: stage2Candidates,
                  apiKey,
                  mediaBaseUrl,
                  model: options.rerankModel,
                  filmstripCacheDir: options.filmstripCacheDir,
                  poolCap: SUBSTANCE_CURATOR_POOL_CAP,
                });

            finalCandidates = curated.candidates;
            editorialNote = curated.editorialNote;
            downrankedSlugs = curated.downrankedSlugs ?? [];
            rerankStatus = curated.applied ? "applied" : curated.reason;
            totalPromptTokens += curated.usage?.promptTokens || 0;
            totalCompletionTokens += curated.usage?.completionTokens || 0;
            if (typeof curated.usage?.cost === "number") totalCostUsd += curated.usage.cost;

            if (curated.applied) {
              fs.mkdirSync(path.dirname(rerankCachePath), { recursive: true });
              fs.appendFileSync(
                rerankCachePath,
                `${JSON.stringify({
                  key: rerankKey,
                  orderedSlugs: finalCandidates.map((c) => c.slug),
                  editorialNote,
                  downrankedSlugs,
                })}\n`,
              );
            }

            if (Array.isArray(curated.sheetBuffers) && curated.sheetBuffers.length > 0) {
              const sheetsDir = path.join(options.outDir, "filmstrip-sheets");
              fs.mkdirSync(sheetsDir, { recursive: true });
              curated.sheetBuffers.forEach((buf, idx) => {
                fs.writeFileSync(
                  path.join(sheetsDir, `${playlist.kind}-${playlist.slug}-p${idx + 1}.jpg`),
                  buf,
                );
              });
            }
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            rerankStatus = `error:${message}`;
            console.warn(`  [rerank fallback] ${playlist.kind}:${playlist.slug}: ${message}`);
          }
        }
      }

      const candidateBySlug = new Map(finalCandidates.map((c) => [c.slug, c]));
      const proposedOrder = finalCandidates.map((c) => c.slug);

      const beforeStats = summarizeTop12(playlist.currentOrder, candidateBySlug);
      const afterStats = summarizeTop12(proposedOrder, candidateBySlug);
      const combosDetected = finalCandidates.filter((c) => c.combo.isCombo).length;
      const deferredOrFlagged = finalCandidates.filter(
        (c) => c.tiers.safetyTier > 0,
      ).length;

      const stats = {
        beforeTop12OevVideos: beforeStats.oevVideos,
        afterTop12OevVideos: afterStats.oevVideos,
        beforeTop12AvgQuality: beforeStats.avgQuality,
        afterTop12AvgQuality: afterStats.avgQuality,
        beforeTop12UniqueArtists: beforeStats.uniqueArtists,
        afterTop12UniqueArtists: afterStats.uniqueArtists,
        combosDetected,
        deferredOrFlagged,
      };

      const changed =
        playlist.storedOrder.length !== proposedOrder.length ||
        playlist.storedOrder.some((slug, idx) => slug !== proposedOrder[idx]);

      const downrankedTag = downrankedSlugs.length > 0 ? ` | downranked=${downrankedSlugs.length}` : "";
      console.log(
        `  ✓ [${playlist.kind}] ${playlist.slug.padEnd(28)} (${String(proposedOrder.length).padStart(4)} works) | Top12 Q: ${stats.beforeTop12AvgQuality} -> ${stats.afterTop12AvgQuality} | OEV vids: ${stats.beforeTop12OevVideos} -> ${stats.afterTop12OevVideos} | combos=${combosDetected}${downrankedTag} | rerank=${rerankStatus}`,
      );

      playlistPlans[pIdx] = {
        kind: playlist.kind,
        slug: playlist.slug,
        title: playlist.title,
        totalMembers: proposedOrder.length,
        changed,
        rerankStatus,
        editorialNote,
        downrankedSlugs,
        stats,
        previousStoredOrder: playlist.storedOrder,
        proposedOrder,
        top12Preview: finalCandidates.slice(0, SHOWCASE_CAP).map((c, idx) => ({
          rank: idx + 1,
          slug: c.slug,
          title: c.row.title,
          artist: c.row.artist,
          media: c.mediaKindLabel,
          viewingMode: c.viewingMode,
          provenance: c.provenance?.matchedVia ?? null,
          compositeQuality: c.compositeQuality,
          scores: c.scoreRecord?.scores ?? null,
          combo: c.combo,
        })),
      };

      playlistDetails[pIdx] = {
        kind: playlist.kind,
        slug: playlist.slug,
        title: playlist.title,
        totalMembers: proposedOrder.length,
        currentOrder: playlist.currentOrder,
        rankedCandidates: finalCandidates,
        editorialNote,
        stats,
      };
    }
  }

  await Promise.all(Array.from({ length: rerankConcurrency }, () => rankWorker()));

  // Stage 4: Write immutable plan.json + visual QA HTML report
  const payloadForDigest = playlistPlans.map((p) => ({
    kind: p.kind,
    slug: p.slug,
    proposedOrder: p.proposedOrder,
  }));
  const payloadDigest = sha256Digest(payloadForDigest);

  const plan = {
    schemaVersion: 1,
    runId: options.runId,
    generatedAt: new Date().toISOString(),
    sourceDeployment: created.fingerprint,
    rubricVersion: RUBRIC_VERSION,
    models: {
      score: options.scoreModel,
      rerank: options.rerankModel,
    },
    payloadDigest,
    summary: {
      playlistsTotal: playlistPlans.length,
      playlistsChanged: playlistPlans.filter((p) => p.changed).length,
      uniqueWorksTotal: uniqueRows.length,
      uniqueWorksScored: scoresBySlug.size,
      newlyScored: completed,
      cacheHits,
      scoringFailures: failed,
      promptTokens: totalPromptTokens,
      completionTokens: totalCompletionTokens,
      estimatedCostUsd: Math.round(totalCostUsd * 10000) / 10000,
    },
    failures,
    playlists: playlistPlans,
  };

  fs.mkdirSync(options.outDir, { recursive: true });
  const planPath = path.join(options.outDir, "plan.json");
  const htmlPath = path.join(options.outDir, "qa-review.html");
  writeJsonAtomic(planPath, plan);
  fs.writeFileSync(
    htmlPath,
    renderQaHtmlReport({ plan, playlistDetails, mediaBaseUrl }),
  );

  console.log(`\n=== Pipeline Complete (Read-Only) ===`);
  console.log(`Plan JSON:     ${planPath}`);
  console.log(`Visual QA:     ${htmlPath}`);
  console.log(`Plan Digest:   ${payloadDigest}`);
  console.log(`OpenRouter $:  $${plan.summary.estimatedCostUsd.toFixed(4)} (${plan.summary.promptTokens} prompt + ${plan.summary.completionTokens} completion tokens)`);
  if (failed > 0) {
    console.warn(`Warning: ${failed} works failed scoring and used unscored fallback (rerun with same --cache to retry only failed items).`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error("Fatal error:", error);
    process.exit(1);
  });
}
