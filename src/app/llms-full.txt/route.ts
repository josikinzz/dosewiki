import { headers } from "next/headers";
import {
  getPublicEffects,
  getPublicReports,
  getPublicSubstances,
  getPublishedPublicationIndex,
} from "@server/data/publicData";
import { localeForHost } from "@server/next/localeHostPolicy";
import { PUBLIC_SITE } from "@server/next/publicSite";
import { buildLlmsFullTxt } from "@server/agent-markdown/llmsFull";
import { getLocalizedEffectList, getLocalizedReportList } from "@server/agent-markdown/load";
import { siteLicense } from "@server/agent-markdown/document";
import { contentLanguageFor, editionBase } from "@server/agent-markdown/http";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";

export const runtime = "nodejs";

// One file per host, built from four cached list reads (never per record).
export async function GET() {
  const host = (await headers()).get("host");
  const locale = localeForHost(host)?.code ?? "en";
  try {
    const [substances, effects, reports, articles] = await Promise.all([
      getPublicSubstances(),
      locale === "en" ? getPublicEffects() : getLocalizedEffectList(locale),
      locale === "en" ? getPublicReports() : getLocalizedReportList(locale),
      getPublishedPublicationIndex("article"),
    ]);
    const body = buildLlmsFullTxt({
      siteName: SITE_FLAVOR_CONFIG.name,
      description: SITE_FLAVOR_CONFIG.description,
      base: editionBase(locale, PUBLIC_SITE.url),
      locale,
      license: siteLicense(SITE_FLAVOR_CONFIG),
      sections: [
        {
          heading: "Substances",
          entries: substances
            .filter((item) => item.priority !== "low")
            .sort((a, b) => a.title.localeCompare(b.title))
            .map((item) => ({ name: item.title, path: `/${item.slug}`, summary: item.summary })),
        },
        {
          heading: "Subjective effects",
          entries: [...effects].sort((a, b) => a.name.localeCompare(b.name)).map((item) => ({ name: item.name, path: `/effects/${item.slug}`, summary: item.summary })),
        },
        {
          heading: "Articles",
          entries: articles.map((item) => ({ name: item.title, path: `/articles/${item.slug}`, summary: item.shortDescription ?? item.excerpt })),
        },
        {
          heading: "Experience reports",
          entries: reports.map((item) => ({ name: item.title, path: `/reports/${item.slug}`, detail: [item.author, item.substanceNames?.join(", ")].filter(Boolean).join("; ") })),
        },
      ],
    });
    return new Response(body, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Language": contentLanguageFor(locale),
        "Cache-Control": "public, max-age=3600",
        "CDN-Cache-Control": "s-maxage=86400, stale-while-revalidate",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Failed to build /llms-full.txt:", error);
    return new Response("Temporarily unavailable. Retry later.\n", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "CDN-Cache-Control": "no-store", "Retry-After": "300" },
    });
  }
}
