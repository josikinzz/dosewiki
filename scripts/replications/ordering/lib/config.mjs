export const RUBRIC_VERSION = "v1";
export const DEFAULT_SCORE_MODEL = "google/gemini-3-flash-preview";
export const DEFAULT_RERANK_MODEL = "google/gemini-3.1-pro-preview";
export const SHOWCASE_CAP = 12;
export const RERANK_POOL_SIZE = 24;

// Effects whose phenomenology is inherently closed-eye/internal, so closed-eye
// works should not be penalized below open-eye works.
export const CEV_NATIVE_EFFECTS = new Set([
  "internal-hallucination",
  "autonomous-entity",
  "settings-sceneries-and-landscapes",
  "scenarios-and-plots",
  "machinescapes",
  "unspeakable-horrors",
  "auditory-hallucination",
  "delirium",
]);

// Breakthrough substances where closed-eye visionary spaces are primary.
export const BREAKTHROUGH_SUBSTANCES = new Set([
  "dmt",
  "changa",
  "5-meo-dmt",
  "salvia",
]);

// Playlists where dark/unsettling imagery is the native phenomenology and
// should not incur the normal unsettling-content deferral penalty.
export const DARK_NATIVE_EFFECTS = new Set([
  "shadow-people",
  "unspeakable-horrors",
  "delirium",
]);

export const DARK_NATIVE_SUBSTANCES = new Set([
  "diphenhydramine",
  "dph",
  "datura",
  "scopolamine",
  "dimenhydrinate",
  "benzydamine",
  "nutmeg",
]);

// Mirrored from src/features/replications/components/showcaseModel.ts so
// curated orders never accidentally promote deferred assets into opening slots.
export const DEFERRED_OPENING_ASSETS = Object.freeze({
  "deliriant-dph-benadryl-datura-dramamine-oev-auditory-replication-simulation-hd":
    "media/sha256/62/6263d0735f6996d90a8cd5355f5c8a8eb51f626d70345635b1a50abfd5a76d63.mp4",
  "you-told-me-this-was-going-to-be-fun-delirant-replication-cevs-cognitive-delir":
    "media/sha256/fe/fe922cd86cac2e2d914c6e9a7cb6ab21ceae5bd1b549b4644877e6765d89f4ca.mp4",
  "the-hat-man":
    "media/sha256/7a/7a17ecfd7a24dbfa4a0e0e03beafd264a04c256ef1578bdda6f6a94bfa386432.webp",
  "bad-trip-symmetric-vision":
    "media/sha256/df/df875c834c774360e7ce1d814bc56829540c771f62008bf0dbefbe12cf75a805.mp4",
  "i-mean-illumination-s-minions-and-more-xs395k":
    "media/sha256/57/57a59f6e8d5ed86f4c9d52b3548921af66f5c3a621ede5468380cbd1d2e67c98.mp4",
  "deliriant-dph-datura-replication-visual-audio-the-700-club-stas-constantine-st":
    "media/sha256/55/55ce32a380fea10621c16b05a012aa78d4ef9e4d8e0f47aded552befecfed1cc.mp4",
  "spiders-delirium-replication-feetman100":
    "media/sha256/eb/eb0d239e1146832837f7ae061d0b4afa78960089fea8231a0177be1df10f5994.mp4",
});

export const UNSETTLING_CONTENT_TAGS = new Set([
  "horror-surrealism",
  "horror-fantasy",
  "fantasy-horror",
  "cosmic-horror",
  "biomechanical-horror",
  "body-horror",
  "grotesque",
  "grotesque-mandala",
]);

export const UNSETTLING_EFFECTS = new Set([
  "unspeakable-horrors",
  "shadow-people",
]);

// Deterministic fallback patterns catching unparsed combo titles where
// title_drugs only extracted 0 or 1 drug.
const DRUG_TOKEN =
  "(?:lsd|acid|shrooms?|mushrooms?|psilocybin|dmt|ayahuasca|changa|mescaline|2c-?[biectp]|mdma|molly|ecstasy|ketamine|ket|k-?hole|dxm|dph|benadryl|datura|salvia|nitrous|n2o|whipp?ets?|weed|cannabis|thc|edibles?|dabs?|bong|joint|blunt|hash|spice|k2|pcp|3-meo-pcp|mxe|alcohol|booze|beer|wine|coke|cocaine|adderall|amphetamines?|meth|xanax|benzos?|kratom|opioids?|heroin|4-ho-met|4-aco-dmt|al-lad|nbome|25i|doxylamine|dramamine)";

export const UNPARSED_COMBO_PATTERNS = [
  /\b(?:candy\s*flip|hippie\s*flip|jedi\s*flip|nexus\s*flip|kitty\s*flip|wizard\s*flip|god\s*flip|soul\s*bomb|lsdxm|counter\s*flip)\b/i,
  new RegExp(
    `\\b${DRUG_TOKEN}\\b[^\\n]{0,36}(?:\\+|\\band\\b|\\bwith\\b|\\bw\\/\\b|\\bmixed\\s+with\\b|\\bcombined\\s+with\\b|\\bcombo\\b|&)[^\\n]{0,36}\\b${DRUG_TOKEN}\\b`,
    "i",
  ),
  /\b(?:combo|combination|poly-?drug|mixed\s+with)\b/i,
];

export function hasUnparsedComboTitle(title) {
  if (typeof title !== "string" || !title.trim()) return false;
  return UNPARSED_COMBO_PATTERNS.some((pattern) => pattern.test(title));
}

export function isCevNativePlaylist({ kind, slug }) {
  if (kind === "effect") return CEV_NATIVE_EFFECTS.has(slug);
  if (kind === "substance") return BREAKTHROUGH_SUBSTANCES.has(slug);
  return false;
}

export function isDarkNativePlaylist({ kind, slug }) {
  if (kind === "effect") return DARK_NATIVE_EFFECTS.has(slug);
  if (kind === "substance") return DARK_NATIVE_SUBSTANCES.has(slug);
  return false;
}

export function isDeferredOpeningAsset(row) {
  const expectedKey = DEFERRED_OPENING_ASSETS[row.slug];
  return expectedKey !== undefined && row.r2_key === expectedKey;
}

export function isMetadataUnsettling(row) {
  if (row.content_family === "dark-surrealism") return true;
  if (UNSETTLING_EFFECTS.has(row.effect_slug ?? "")) return true;
  if (Array.isArray(row.effect_tags) && row.effect_tags.some((slug) => UNSETTLING_EFFECTS.has(slug))) {
    return true;
  }
  if (Array.isArray(row.content_tags) && row.content_tags.some((tag) => UNSETTLING_CONTENT_TAGS.has(tag))) {
    return true;
  }
  return false;
}

export function isGifRow(row) {
  return (
    row.type === "image" &&
    (String(row.format ?? "").toLowerCase() === "gif" || Boolean(row.motion_r2_key))
  );
}
