import { isGifRow } from "./config.mjs";

const MAX_VIDEO_INLINE_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_INLINE_BYTES = 3 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 20_000;
const R2_VARIANT_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "avif"]);
const R2_VARIANT_WIDTHS = [64, 96, 128, 256, 384, 640, 750, 828, 1080, 1200, 1920, 2048, 3840];

function snapVariantWidth(requestedWidth) {
  for (const allowed of R2_VARIANT_WIDTHS) {
    if (allowed >= requestedWidth) return allowed;
  }
  return R2_VARIANT_WIDTHS[R2_VARIANT_WIDTHS.length - 1];
}

function keySupportsVariantWidth(key) {
  if (!key) return false;
  const dot = key.lastIndexOf(".");
  if (dot === -1) return false;
  return R2_VARIANT_EXTENSIONS.has(key.slice(dot + 1).toLowerCase());
}

export function normalizeBaseUrl(baseUrl) {
  if (typeof baseUrl !== "string" || !baseUrl.trim()) {
    throw new Error("REPLICATION_MEDIA_BASE_URL is required to fetch replication media.");
  }
  return baseUrl.trim().replace(/\/+$/, "");
}

export function mediaUrlForKey(baseUrl, key, query = "") {
  const normalizedBase = normalizeBaseUrl(baseUrl);
  const cleanKey = String(key ?? "").replace(/^\/+/, "");
  return `${normalizedBase}/${cleanKey}${query}`;
}

export function resolveScoringAssetCandidates(row, baseUrl) {
  const candidates = [];
  const add = (mediaKind, key, width = null, mimeHint = null) => {
    if (!key) return;
    const query =
      width && keySupportsVariantWidth(key) ? `?width=${snapVariantWidth(width)}` : "";
    const url = mediaUrlForKey(baseUrl, key, query);
    if (!candidates.some((entry) => entry.url === url)) {
      candidates.push({ mediaKind, key, url, mimeHint });
    }
    if (query) {
      const rawUrl = mediaUrlForKey(baseUrl, key, "");
      if (!candidates.some((entry) => entry.url === rawUrl)) {
        candidates.push({ mediaKind, key, url: rawUrl, mimeHint });
      }
    }
  };

  if (row.type === "video") {
    add("video", row.preview_r2_key, null, "video/mp4");
    add("image", row.thumbnail_r2_key, 640, "image/webp");
    add("image", row.motion_poster_r2_key, 640, "image/webp");
  } else if (isGifRow(row)) {
    add("video", row.motion_r2_key, null, "video/mp4");
    add("image", row.motion_poster_r2_key, 640, "image/webp");
    add("image", row.thumbnail_r2_key, 640, "image/webp");
    add("image", row.r2_key, 640, "image/webp");
  } else {
    add("image", row.r2_key, 640, "image/webp");
    add("image", row.thumbnail_r2_key, 640, "image/webp");
  }

  return candidates;
}

export function resolveThumbnailUrl(row, baseUrl, width = 384) {
  let key = null;
  if (row.type === "video") {
    key = row.thumbnail_r2_key || row.motion_poster_r2_key;
  } else if (isGifRow(row)) {
    key = row.motion_poster_r2_key || row.thumbnail_r2_key || row.r2_key;
  } else {
    key = row.thumbnail_r2_key || row.r2_key;
  }
  if (!key) return null;
  const query =
    width && keySupportsVariantWidth(key) ? `?width=${snapVariantWidth(width)}` : "";
  return mediaUrlForKey(baseUrl, key, query);
}

export function resolveRawThumbnailUrl(row, baseUrl) {
  let key = null;
  if (row.type === "video") {
    key = row.thumbnail_r2_key || row.motion_poster_r2_key;
  } else if (isGifRow(row)) {
    key = row.motion_poster_r2_key || row.thumbnail_r2_key || row.r2_key;
  } else {
    key = row.thumbnail_r2_key || row.r2_key;
  }
  return key ? mediaUrlForKey(baseUrl, key, "") : null;
}

export function resolvePreviewVideoUrl(row, baseUrl) {
  if (row.type === "video" && row.preview_r2_key) {
    return mediaUrlForKey(baseUrl, row.preview_r2_key);
  }
  if (isGifRow(row) && row.motion_r2_key) {
    return mediaUrlForKey(baseUrl, row.motion_r2_key);
  }
  return null;
}

async function fetchBinaryWithRetry(url, attempts = 3) {
  let lastError = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        method: "GET",
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} fetching ${url}`);
      }
      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const contentType = (response.headers.get("content-type") || "")
        .split(";")[0]
        .trim()
        .toLowerCase();
      return { buffer, contentType };
    } catch (error) {
      lastError = error;
      if (attempt < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError ?? new Error(`Failed to fetch ${url}`);
}

export async function fetchScoringMediaPart(row, baseUrl, { preferImageOnly = false } = {}) {
  const allCandidates = resolveScoringAssetCandidates(row, baseUrl);
  const candidates = preferImageOnly
    ? allCandidates.filter((entry) => entry.mediaKind === "image")
    : allCandidates;

  if (candidates.length === 0) {
    throw new Error(`No downloadable media asset candidates for ${row.slug}`);
  }

  let lastError = null;
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    try {
      const { buffer, contentType } = await fetchBinaryWithRetry(candidate.url);
      if (buffer.length === 0) {
        throw new Error(`Empty response body for ${candidate.url}`);
      }
      const maxBytes = candidate.mediaKind === "video" ? MAX_VIDEO_INLINE_BYTES : MAX_IMAGE_INLINE_BYTES;
      if (buffer.length > maxBytes) {
        lastError = new Error(
          `Asset ${candidate.url} (${buffer.length} bytes) exceeds ${maxBytes}-byte inline cap`,
        );
        continue;
      }

      const mimeType =
        contentType && contentType !== "application/octet-stream"
          ? contentType
          : candidate.mimeHint || (candidate.mediaKind === "video" ? "video/mp4" : "image/webp");
      const dataUrl = `data:${mimeType};base64,${buffer.toString("base64")}`;
      const part =
        candidate.mediaKind === "video"
          ? { type: "video_url", videoUrl: { url: dataUrl } }
          : { type: "image_url", imageUrl: { url: dataUrl, detail: "auto" } };

      return {
        part,
        mediaKind: candidate.mediaKind,
        assetUrl: candidate.url,
        mimeType,
        byteLength: buffer.length,
        fallbackUsed: index > 0 || preferImageOnly,
      };
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError ?? new Error(`Failed to load scoring media for ${row.slug}`);
}

export async function fetchThumbnailBuffer(row, baseUrl, width = 384) {
  const primary = resolveThumbnailUrl(row, baseUrl, width);
  const raw = resolveRawThumbnailUrl(row, baseUrl);
  const urls = [primary, raw].filter((url, idx, list) => url && list.indexOf(url) === idx);
  for (const url of urls) {
    try {
      const { buffer } = await fetchBinaryWithRetry(url, 2);
      if (buffer.length > 0) return buffer;
    } catch {
    }
  }
  return null;
}
