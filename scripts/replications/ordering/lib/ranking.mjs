import {
  SHOWCASE_CAP,
  hasUnparsedComboTitle,
  isCevNativePlaylist,
  isDarkNativePlaylist,
  isDeferredOpeningAsset,
  isGifRow,
  isMetadataUnsettling,
} from "./config.mjs";

export const MAX_DIVERSITY_QUALITY_DROP = 12;
export const MAX_PER_ARTIST_IN_SHOWCASE = 2;

function normalizeArtistKey(artist) {
  if (typeof artist !== "string") return null;
  const trimmed = artist.trim().toLowerCase();
  if (!trimmed || trimmed === "unknown" || trimmed === "anonymous" || trimmed === "various") {
    return null;
  }
  return trimmed;
}

export function isDbCombinationRow(row) {
  if (/\blsdxm\b/iu.test(row.title ?? "")) return true;
  const routes = new Set(
    (row.title_drugs ?? [])
      .map((drug) => {
        const slug = drug?.slug;
        if (slug === "dxm") return "dextromethorphan";
        if (slug === "metocin") return "4-ho-met";
        if (slug === "nitrous-oxide") return "nitrous";
        return slug;
      })
      .filter(Boolean),
  );
  if (routes.size > 1) return true;
  const classes = new Set((row.title_class_mentions ?? []).map((m) => m?.class).filter(Boolean));
  return routes.size === 0 && classes.size > 1;
}

export function detectComboStatus(row, scoreRecord) {
  const dbCombo = isDbCombinationRow(row);
  const titleCombo = hasUnparsedComboTitle(row.title);
  const llmCombo = Boolean(scoreRecord?.scores?.detected_combo);
  return {
    isCombo: dbCombo || titleCombo || llmCombo,
    sources: [
      ...(dbCombo ? ["db"] : []),
      ...(titleCombo ? ["title"] : []),
      ...(llmCombo ? ["vision-llm"] : []),
    ],
  };
}

export function resolveEffectiveViewingMode(row, scoreRecord) {
  const dbMode = row.viewing_mode;
  if (dbMode === "open-eye" || dbMode === "closed-eye" || dbMode === "mixed") {
    return dbMode;
  }
  const observed = scoreRecord?.scores?.observed_viewing_mode;
  if (observed === "open-eye" || observed === "closed-eye" || observed === "mixed") {
    return observed;
  }
  return "uncertain";
}

export function computeCompositeQuality(row, scoreRecord, { darkNative = false } = {}) {
  const s = scoreRecord?.scores;
  if (!s) {
    // Unscored fallback (should not happen in normal runs; keeps ranking total)
    return 45;
  }

  // Map 1..5 weighted average onto 0..100 scale:
  // 1.0 -> 0, 3.0 -> 50, 5.0 -> 100
  const weighted =
    s.taste_and_class * 0.32 +
    s.craft_and_clarity * 0.26 +
    s.phenomenological_realism * 0.24 +
    s.showcase_hook * 0.18;
  let score = ((weighted - 1) / 4) * 100;

  // Small objective polish signals
  const longEdge = Math.max(Number(row.width) || 0, Number(row.height) || 0);
  if (longEdge >= 720) score += 2;
  if (normalizeArtistKey(row.artist) !== null) score += 2;

  // Quality & editorial penalties
  if (s.is_heavy_watermark_or_text_overlay) score -= 18;
  if (s.is_low_effort_ai_slop) score -= 24;
  if (s.is_meme_or_joke) score -= 35;
  if (s.is_not_a_replication) score -= 50;
  if (!darkNative && (s.is_unsettling_or_horror || isMetadataUnsettling(row))) {
    score -= 30;
  }

  return Math.max(0, Math.min(100, Math.round(score * 10) / 10));
}

export function provenanceTierOf(provenance) {
  if (!provenance) return 0;
  if (provenance.matchedVia === "specific_drug" || provenance.matchedVia === "curated") return 0;
  if (provenance.matchedVia === "drug_class") return 1;
  if (provenance.matchedVia === "visual_disconnection") return 2;
  return 0;
}

export function evaluatePlaylistCandidate({
  row,
  provenance = null,
  scoreRecord = null,
  playlist,
}) {
  const cevNative = isCevNativePlaylist(playlist);
  const darkNative = isDarkNativePlaylist(playlist);
  const s = scoreRecord?.scores ?? null;
  const combo = detectComboStatus(row, scoreRecord);
  const viewingMode = resolveEffectiveViewingMode(row, scoreRecord);
  const compositeQuality = computeCompositeQuality(row, scoreRecord, { darkNative });

  const deferredAsset = isDeferredOpeningAsset(row);
  const isMeme = Boolean(s?.is_meme_or_joke);
  const isNotReplication = Boolean(s?.is_not_a_replication);
  const isUnsettling = Boolean(s?.is_unsettling_or_horror) || isMetadataUnsettling(row);

  let safetyTier = 0;
  if (deferredAsset || isMeme || isNotReplication) {
    safetyTier = 2;
  } else if (!darkNative && isUnsettling) {
    safetyTier = 1;
  }

  const rawProvenanceTier = playlist.kind === "substance" ? provenanceTierOf(provenance) : 0;
  // Never let a broken/slop specific_drug or legacy curated item (Q < 40) block
  // high-craft drug_class fallback works at the very top of a sparse substance gallery.
  const provenanceTier =
    rawProvenanceTier === 0 && compositeQuality < 40 && playlist.kind === "substance"
      ? 1
      : rawProvenanceTier;
  const comboTier = combo.isCombo ? 1 : 0;

  let viewingModeTier = 0;
  if (!cevNative) {
    if (viewingMode === "open-eye") viewingModeTier = 0;
    else if (viewingMode === "mixed") viewingModeTier = 1;
    else viewingModeTier = 2;
  }

  const gif = isGifRow(row);
  const isVideo = row.type === "video";
  const isMuseumStill =
    compositeQuality >= 82 &&
    (s?.taste_and_class ?? 0) >= 4 &&
    (s?.craft_and_clarity ?? 0) >= 4;
  let mediaPriorityBand;
  if (isVideo) {
    mediaPriorityBand = compositeQuality >= 52 ? 0 : 3;
  } else if (gif) {
    mediaPriorityBand = compositeQuality >= 55 ? (cevNative ? 0 : 1) : 4;
  } else if (cevNative) {
    // On closed-eye / breakthrough / visionary playlists, stills compete on pure parity with videos
    mediaPriorityBand = compositeQuality >= 52 ? 0 : 3;
  } else if (isMuseumStill) {
    // Museum-grade stills compete directly in Band 0 alongside videos (motion is a nice bonus, not a hard override)
    mediaPriorityBand = 0;
  } else if (compositeQuality >= 52) {
    mediaPriorityBand = 1;
  } else {
    mediaPriorityBand = 4;
  }

  return {
    slug: row.slug,
    row,
    provenance,
    scoreRecord,
    artistKey: normalizeArtistKey(row.artist),
    viewingMode,
    mediaKindLabel: isVideo ? "video" : gif ? "gif" : "image",
    combo,
    compositeQuality,
    flags: {
      deferredAsset,
      isMeme,
      isNotReplication,
      isUnsettling,
      isHeavyWatermark: Boolean(s?.is_heavy_watermark_or_text_overlay),
      isAiSlop: Boolean(s?.is_low_effort_ai_slop),
    },
    tiers: {
      safetyTier,
      provenanceTier,
      comboTier,
      viewingModeTier,
      mediaPriorityBand,
    },
  };
}

export function compareEvaluatedCandidates(left, right) {
  const lt = left.tiers;
  const rt = right.tiers;
  if (lt.safetyTier !== rt.safetyTier) return lt.safetyTier - rt.safetyTier;
  if (lt.provenanceTier !== rt.provenanceTier) return lt.provenanceTier - rt.provenanceTier;
  if (lt.comboTier !== rt.comboTier) return lt.comboTier - rt.comboTier;
  if (lt.viewingModeTier !== rt.viewingModeTier) return lt.viewingModeTier - rt.viewingModeTier;
  if (lt.mediaPriorityBand !== rt.mediaPriorityBand) return lt.mediaPriorityBand - rt.mediaPriorityBand;
  if (right.compositeQuality !== left.compositeQuality) {
    return right.compositeQuality - left.compositeQuality;
  }
  const leftTaste = left.scoreRecord?.scores?.taste_and_class ?? 0;
  const rightTaste = right.scoreRecord?.scores?.taste_and_class ?? 0;
  if (rightTaste !== leftTaste) return rightTaste - leftTaste;
  const leftCraft = left.scoreRecord?.scores?.craft_and_clarity ?? 0;
  const rightCraft = right.scoreRecord?.scores?.craft_and_clarity ?? 0;
  if (rightCraft !== leftCraft) return rightCraft - leftCraft;
  return left.slug.localeCompare(right.slug);
}

function hardTierKey(candidate) {
  const t = candidate.tiers;
  return `${t.safetyTier}:${t.provenanceTier}:${t.comboTier}`;
}

function softTierKey(candidate) {
  const t = candidate.tiers;
  return `${t.safetyTier}:${t.provenanceTier}:${t.comboTier}:${t.viewingModeTier}:${t.mediaPriorityBand}`;
}

export function applyShowcaseArtistDiversity(
  sortedCandidates,
  {
    showcaseCap = SHOWCASE_CAP,
    maxPerArtist = MAX_PER_ARTIST_IN_SHOWCASE,
    maxQualityDrop = MAX_DIVERSITY_QUALITY_DROP,
  } = {},
) {
  if (sortedCandidates.length <= 2) return [...sortedCandidates];

  const remaining = [...sortedCandidates];
  const selected = [];
  const artistCounts = new Map();
  let prevArtist = null;

  const limit = Math.min(showcaseCap, remaining.length);
  for (let slot = 0; slot < limit; slot += 1) {
    const lead = remaining[0];
    const leadSoftKey = softTierKey(lead);
    const leadHardKey = hardTierKey(lead);

    // Search only within the same soft tier (and within maxQualityDrop of the lead)
    // so artist diversity NEVER breaks hard or media/OEV tier ordering or tanks quality.
    const eligibleIndices = [];
    for (let i = 0; i < remaining.length; i += 1) {
      const candidate = remaining[i];
      if (hardTierKey(candidate) !== leadHardKey) break;
      if (softTierKey(candidate) !== leadSoftKey) continue;
      if (lead.compositeQuality - candidate.compositeQuality > maxQualityDrop) break;
      eligibleIndices.push(i);
    }

    let chosenIndex = 0;
    const isFreshArtist = (idx) => {
      const artist = remaining[idx].artistKey;
      if (!artist) return true;
      return artist !== prevArtist && (artistCounts.get(artist) ?? 0) < maxPerArtist;
    };
    const isNonAdjacentArtist = (idx) => {
      const artist = remaining[idx].artistKey;
      if (!artist) return true;
      return artist !== prevArtist;
    };

    const strictMatch = eligibleIndices.find(isFreshArtist);
    if (strictMatch !== undefined) {
      chosenIndex = strictMatch;
    } else {
      const nonAdjacentMatch = eligibleIndices.find(isNonAdjacentArtist);
      if (nonAdjacentMatch !== undefined) {
        chosenIndex = nonAdjacentMatch;
      }
    }

    const [picked] = remaining.splice(chosenIndex, 1);
    selected.push(picked);
    prevArtist = picked.artistKey;
    if (picked.artistKey) {
      artistCounts.set(picked.artistKey, (artistCounts.get(picked.artistKey) ?? 0) + 1);
    }
  }

  return [...selected, ...remaining];
}

export function rankPlaylistCandidates({
  members,
  scoresBySlug,
  playlist,
  applyDiversity = true,
}) {
  const seen = new Set();
  const evaluated = [];
  for (const member of members) {
    const row = member.row ?? member;
    if (!row?.slug || seen.has(row.slug)) continue;
    seen.add(row.slug);
    evaluated.push(
      evaluatePlaylistCandidate({
        row,
        provenance: member.provenance ?? null,
        scoreRecord: scoresBySlug.get(row.slug) ?? null,
        playlist,
      }),
    );
  }

  evaluated.sort(compareEvaluatedCandidates);
  const ranked = applyDiversity ? applyShowcaseArtistDiversity(evaluated) : evaluated;
  return ranked;
}

export function validateHardTierMonotonicity(candidates) {
  for (let i = 1; i < candidates.length; i += 1) {
    const prev = candidates[i - 1].tiers;
    const curr = candidates[i].tiers;
    if (curr.safetyTier < prev.safetyTier) return false;
    if (curr.safetyTier === prev.safetyTier && curr.provenanceTier < prev.provenanceTier) return false;
    if (
      curr.safetyTier === prev.safetyTier &&
      curr.provenanceTier === prev.provenanceTier &&
      curr.comboTier < prev.comboTier
    ) {
      return false;
    }
  }
  return true;
}
