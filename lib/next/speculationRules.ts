const EXCLUDED_PATH_PATTERNS = [
  "/api/*",
  "/dev",
  "/dev/*",
  "/review",
  "/review/*",
  "/sign-in*",
  "/unauthorized*",
  "/embed/*",
  "/search*",
  "/zh/search*",
  "/ru/search*",
  "/open-data/*",
  "/ingest/*",
  "/unsubscribe*",
  "/reset-password*",
  "/invite*",
];

// Document prefetch only: prerender would run analytics and client effects for
// pages the reader never opens. Browsers skip these rules under Save-Data.
export const PUBLIC_SPECULATION_RULES_SCRIPT = JSON.stringify({
  prefetch: [
    {
      source: "document",
      where: {
        and: [
          { href_matches: "/*" },
          { not: { href_matches: EXCLUDED_PATH_PATTERNS } },
          { not: { selector_matches: '[rel~=nofollow], [download], [target=_blank], a[href*="viewer="]' } },
        ],
      },
      eagerness: "conservative",
    },
  ],
});
