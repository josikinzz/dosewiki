// Remote hosts whose images go through the Next image optimizer. Contributor
// avatars uploaded before the move to R2 still live in Convex storage at full
// camera size (one is 737 KB) and are drawn at 40 to 128 px. Each pattern also
// feeds `images.remotePatterns`, so an unlisted host never reaches the
// optimizer and keeps its plain <img>.
export const OPTIMIZED_REMOTE_IMAGE_PATTERNS = [
  { protocol: "https", hostname: "*.convex.cloud", pathname: "/api/storage/**", search: "" },
] as const;

const CONVEX_STORAGE = /^https:\/\/[a-z0-9-]+\.convex\.cloud\/api\/storage\/[A-Za-z0-9-]+$/;

export function isOptimizedRemoteImage(src: string): boolean {
  return CONVEX_STORAGE.test(src);
}
