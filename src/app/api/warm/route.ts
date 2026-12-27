import { NextResponse } from "next/server";
import { getPublicSubstanceLookup } from "@server/data/publicData";
import { getPublicRoutePath, PUBLIC_SITE } from "@server/next/publicSite";
import { isEditorHost } from "@server/next/publicHostPolicy";
import { cronRoute } from "@server/http/cronAuthorization";
import {
  summarizeWarmResults,
  warmUrls,
} from "../../../../scripts/deploy/warm-public-routes.lib.mjs";
import {
  parseWarmSearchParams,
  planGlossaryWarmTargets,
  planWarmTargets,
  warmRotationForTick,
} from "./warmPolicy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CORE_INDEX_PATHS = [
  getPublicRoutePath({ family: "home" }),
  getPublicRoutePath({ family: "substances" }),
  getPublicRoutePath({ family: "effects" }),
  getPublicRoutePath({ family: "replications" }),
  getPublicRoutePath({ family: "reports" }),
  getPublicRoutePath({ family: "articles" }),
  getPublicRoutePath({ family: "about" }),
];

function planCoreIndexWarmTargets(siteUrl: string): string[] {
  if (isEditorHost(new URL(siteUrl).hostname)) return [];
  return CORE_INDEX_PATHS.map((path) => new URL(path, siteUrl).toString());
}

export const GET = cronRoute(async function GET(request: Request) {
  const startedAt = Date.now();
  const { concurrency, budgetMs, includeLow, rotate, maxUrls } = parseWarmSearchParams(
    new URL(request.url).searchParams,
  );
  const rotateBy = rotate ?? warmRotationForTick(startedAt);
  const lookup = await getPublicSubstanceLookup();
  const targets = [
    ...planGlossaryWarmTargets(PUBLIC_SITE.url, startedAt),
    ...planCoreIndexWarmTargets(PUBLIC_SITE.url),
    ...planWarmTargets(lookup, PUBLIC_SITE.url, {
      includeLow,
      rotateBy,
      highOnly: !includeLow,
      maxUrls,
    }),
  ];

  const { results, remaining } = await warmUrls(targets, {
    concurrency,
    timeoutMs: 20_000,
    retries: 1,
    deadlineAt: startedAt + budgetMs,
    headers: { "user-agent": "dosewiki-warm/1.0 (+/api/warm)" },
  });

  const summary = summarizeWarmResults(results, {
    slowest: 10,
    totalMs: Date.now() - startedAt,
    remaining,
  });

  return NextResponse.json(
    {
      site: PUBLIC_SITE.url,
      planned: targets.length,
      concurrency,
      budgetMs,
      includeLow,
      maxUrls,
      rotateBy,
      ...summary,
    },
    { headers: { "cache-control": "no-store" } },
  );
}, {
  rateLimit: "diagnosticRead",
});
