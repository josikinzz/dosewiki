// Must match r2-delivery-worker.js, which deploys alone and, as a Worker module,
// cannot export a plain string.
export const MEDIA_CACHE_CONTROL = "public, max-age=31536000, immutable";
